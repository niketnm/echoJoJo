import { createHash } from "node:crypto";
import { Pool } from "pg";

import { LichessClient } from "./clients/lichess.client.js";
import type { Game } from "./schemas/game.schemas.js";
import { extractPositions, PositionExtractionError } from "@echojojo/core";

export async function initializeDatabase(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS identity;
    CREATE SCHEMA IF NOT EXISTS games;

    CREATE TABLE IF NOT EXISTS identity.players (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      platform text NOT NULL,
      external_id text NOT NULL,
      username text NOT NULL,
      profile_data jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT NOW(),
      updated_at timestamptz NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS unique_platform_player
      ON identity.players (platform, external_id);

    CREATE TABLE IF NOT EXISTS games.games (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      platform text NOT NULL,
      external_id text NOT NULL,
      rated boolean NOT NULL,
      variant text NOT NULL,
      speed text NOT NULL,
      status text NOT NULL,
      result text NOT NULL,
      started_at timestamptz NOT NULL,
      last_move_at timestamptz NOT NULL,
      ended_at timestamptz,
      initial_fen text NOT NULL,
      raw_moves text NOT NULL,
      source_hash text NOT NULL,
      source_data jsonb NOT NULL,
      imported_at timestamptz NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    DO $$ BEGIN
      ALTER TABLE games.games ADD CONSTRAINT games_result_check
        CHECK (result IN ('white_win', 'black_win', 'draw'));
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS unique_platform_game
      ON games.games (platform, external_id);
    CREATE INDEX IF NOT EXISTS game_speed_started_idx
      ON games.games (speed, started_at);

    CREATE TABLE IF NOT EXISTS games.player_games (
      player_id uuid NOT NULL REFERENCES identity.players(id),
      game_id uuid NOT NULL REFERENCES games.games(id),
      color text NOT NULL CHECK (color IN ('white', 'black')),
      PRIMARY KEY (player_id, game_id)
    );

    CREATE TABLE IF NOT EXISTS games.positions (
      game_id uuid NOT NULL REFERENCES games.games(id) ON DELETE CASCADE,
      ply integer NOT NULL,
      move_number integer NOT NULL,
      side_to_move text NOT NULL CHECK (side_to_move IN ('w', 'b')),
      uci text NOT NULL,
      san text NOT NULL,
      fen_before text NOT NULL,
      fen_after text NOT NULL,
      is_check boolean NOT NULL,
      is_checkmate boolean NOT NULL,
      is_draw boolean NOT NULL,
      is_game_over boolean NOT NULL,
      PRIMARY KEY (game_id, ply)
    );

    CREATE TABLE IF NOT EXISTS games.position_analysis (
      game_id uuid NOT NULL REFERENCES games.games(id) ON DELETE CASCADE,
      ply integer NOT NULL,
      provider text NOT NULL,
      depth integer NOT NULL,
      score_type text NOT NULL CHECK (score_type IN ('cp', 'mate')),
      score_value integer NOT NULL,
      best_move text,
      principal_variation jsonb NOT NULL DEFAULT '[]'::jsonb,
      analyzed_at timestamptz NOT NULL DEFAULT NOW(),
      PRIMARY KEY (game_id, ply, provider, depth)
    );

    CREATE TABLE IF NOT EXISTS games.move_classifications (
      game_id uuid NOT NULL REFERENCES games.games(id) ON DELETE CASCADE,
      ply integer NOT NULL,
      move_uci text NOT NULL,
      move_san text,
      side_to_move text NOT NULL CHECK (side_to_move IN ('w', 'b')),
      provider text NOT NULL,
      depth integer NOT NULL,
      best_move text,
      played_score_type text,
      played_score_value integer,
      best_score_cp integer,
      played_score_cp integer,
      cp_loss integer,
      classification text CHECK (classification IN (
        'best', 'good', 'inaccuracy', 'mistake', 'blunder', 'mate'
      )),
      analyzed_at timestamptz NOT NULL DEFAULT NOW(),
      PRIMARY KEY (game_id, ply, provider, depth)
    );

    CREATE TABLE IF NOT EXISTS games.analysis_jobs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      game_id uuid NOT NULL REFERENCES games.games(id) ON DELETE CASCADE,
      provider text NOT NULL DEFAULT 'stockfish',
      depth integer NOT NULL,
      status text NOT NULL CHECK (status IN (
        'pending', 'running', 'completed', 'failed'
      )),
      total_positions integer NOT NULL DEFAULT 0,
      processed_positions integer NOT NULL DEFAULT 0,
      error text,
      created_at timestamptz NOT NULL DEFAULT NOW(),
      started_at timestamptz,
      completed_at timestamptz
    );

    CREATE TABLE IF NOT EXISTS identity.player_weaknesses (
      player_id uuid NOT NULL REFERENCES identity.players(id) ON DELETE CASCADE,
      dimension text NOT NULL,
      opportunities integer NOT NULL,
      missed integer NOT NULL,
      miss_rate integer NOT NULL,
      avg_cp_loss integer NOT NULL,
      recomputed_at timestamptz NOT NULL DEFAULT NOW(),
      PRIMARY KEY (player_id, dimension)
    );

    CREATE TABLE IF NOT EXISTS games.training_exercises (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      player_id uuid NOT NULL REFERENCES identity.players(id) ON DELETE CASCADE,
      source_game_id uuid NOT NULL REFERENCES games.games(id) ON DELETE CASCADE,
      source_ply integer NOT NULL,
      dimension text NOT NULL,
      fen text NOT NULL,
      solution_uci text NOT NULL,
      solution_san text,
      cp_loss integer,
      created_at timestamptz NOT NULL DEFAULT NOW(),
      UNIQUE (source_game_id, source_ply)
    );

    CREATE TABLE IF NOT EXISTS games.training_attempts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      exercise_id uuid NOT NULL REFERENCES games.training_exercises(id) ON DELETE CASCADE,
      player_id uuid NOT NULL REFERENCES identity.players(id) ON DELETE CASCADE,
      attempted_move text NOT NULL,
      correct boolean NOT NULL,
      elapsed_ms integer,
      attempted_at timestamptz NOT NULL DEFAULT NOW()
    );
  `);
}

function gameResult(game: Game): "white_win" | "black_win" | "draw" {
  if (!game.winner) return "draw";
  return game.winner === "white" ? "white_win" : "black_win";
}

export async function ingestLichess(
  pool: Pool,
  client: LichessClient,
  username: string,
  limit: number,
  format: "rapid" | "blitz" | "bullet" | "classical" | "ultraBullet" | "correspondence" | "all",
): Promise<{ importedGames: number; skippedGames: number; playerId: string }> {
  const player = await client.getPlayer(username);
  const playerResult = await pool.query(
    `
      INSERT INTO identity.players (platform, external_id, username, profile_data, updated_at)
      VALUES ('lichess', $1, $2, $3::jsonb, NOW())
      ON CONFLICT (platform, external_id)
      DO UPDATE SET username = EXCLUDED.username,
                    profile_data = EXCLUDED.profile_data,
                    updated_at = NOW()
      RETURNING id
    `,
    [player.id, player.username, JSON.stringify(player)],
  );
  const playerId = playerResult.rows[0].id as string;

  const games = await client.getCompletedGames(username, limit, format);
  let importedGames = 0;
  let skippedGames = 0;

  for (const game of games) {
    const sourceHash = createHash("sha256")
      .update(JSON.stringify(game))
      .digest("hex");

    const gameResultValue = gameResult(game);
    const startedAt = new Date(game.createdAt);
    const lastMoveAt = new Date(game.lastMoveAt);
    const endedAt = Number.isFinite(lastMoveAt.getTime()) ? lastMoveAt : null;
    const initialFen = game.initialFen || "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    const result = await pool.query(
      `
        INSERT INTO games.games (
          platform, external_id, rated, variant, speed, status, result,
          started_at, last_move_at, ended_at, initial_fen, raw_moves,
          source_hash, source_data
        )
        VALUES (
          'lichess', $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12, $13::jsonb
        )
        ON CONFLICT (platform, external_id) DO NOTHING
        RETURNING id
      `,
      [
        game.id,
        game.rated,
        game.variant,
        game.speed,
        game.status,
        gameResultValue,
        startedAt,
        lastMoveAt,
        endedAt,
        initialFen,
        game.moves,
        sourceHash,
        JSON.stringify(game),
      ],
    );

    let gameId: string;
    if (result.rowCount && result.rows[0]) {
      gameId = result.rows[0].id as string;
      importedGames += 1;
    } else {
      const existing = await pool.query(
        "SELECT id FROM games.games WHERE platform = 'lichess' AND external_id = $1",
        [game.id],
      );
      if (!existing.rows[0]) {
        throw new Error(`Failed to resolve persisted game ${game.id}`);
      }
      gameId = existing.rows[0].id as string;
      skippedGames += 1;
    }

    let extracted;
    try {
      extracted = extractPositions(initialFen, game.moves);
    } catch (error) {
      if (error instanceof PositionExtractionError) {
        throw new Error(
          `Position extraction failed for game ${game.id}: ${error.message}`,
        );
      }
      throw error;
    }

    for (const position of extracted.positions) {
      await pool.query(
        `
          INSERT INTO games.positions (
            game_id, ply, move_number, side_to_move, uci, san,
            fen_before, fen_after, is_check, is_checkmate,
            is_draw, is_game_over
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          ON CONFLICT (game_id, ply) DO UPDATE SET
            move_number = EXCLUDED.move_number,
            side_to_move = EXCLUDED.side_to_move,
            uci = EXCLUDED.uci,
            san = EXCLUDED.san,
            fen_before = EXCLUDED.fen_before,
            fen_after = EXCLUDED.fen_after,
            is_check = EXCLUDED.is_check,
            is_checkmate = EXCLUDED.is_checkmate,
            is_draw = EXCLUDED.is_draw,
            is_game_over = EXCLUDED.is_game_over
        `,
        [
          gameId,
          position.ply,
          position.moveNumber,
          position.sideToMove,
          position.uci,
          position.san,
          position.fenBefore,
          position.fenAfter,
          position.isCheck,
          position.isCheckmate,
          position.isDraw,
          position.isGameOver,
        ],
      );
    }

    const whiteId = game.players.white.user?.id?.toLowerCase();
    const color = whiteId === username.toLowerCase() ? "white" : "black";

    await pool.query(
      `
        INSERT INTO games.player_games (player_id, game_id, color)
        VALUES ($1, $2, $3)
        ON CONFLICT (player_id, game_id) DO UPDATE SET color = EXCLUDED.color
      `,
      [playerId, gameId, color],
    );
  }

  return { importedGames, skippedGames, playerId };
}

export async function backfillExtractedPositions(pool: Pool): Promise<number> {
  const games = await pool.query(
    "SELECT id, external_id, initial_fen, raw_moves FROM games.games",
  );
  let extractedGames = 0;

  for (const game of games.rows as Array<{
    id: string;
    external_id: string;
    initial_fen: string;
    raw_moves: string;
  }>) {
    const extracted = extractPositions(game.initial_fen, game.raw_moves);

    for (const position of extracted.positions) {
      await pool.query(
        `
          INSERT INTO games.positions (
            game_id, ply, move_number, side_to_move, uci, san,
            fen_before, fen_after, is_check, is_checkmate,
            is_draw, is_game_over
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          ON CONFLICT (game_id, ply) DO UPDATE SET
            move_number = EXCLUDED.move_number,
            side_to_move = EXCLUDED.side_to_move,
            uci = EXCLUDED.uci,
            san = EXCLUDED.san,
            fen_before = EXCLUDED.fen_before,
            fen_after = EXCLUDED.fen_after,
            is_check = EXCLUDED.is_check,
            is_checkmate = EXCLUDED.is_checkmate,
            is_draw = EXCLUDED.is_draw,
            is_game_over = EXCLUDED.is_game_over
        `,
        [
          game.id,
          position.ply,
          position.moveNumber,
          position.sideToMove,
          position.uci,
          position.san,
          position.fenBefore,
          position.fenAfter,
          position.isCheck,
          position.isCheckmate,
          position.isDraw,
          position.isGameOver,
        ],
      );
    }

    extractedGames += 1;
  }

  return extractedGames;
}
