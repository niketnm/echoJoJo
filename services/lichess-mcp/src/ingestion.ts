import { createHash } from "node:crypto";
import { Pool } from "pg";

import { LichessClient } from "./clients/lichess.client.js";
import type { Game } from "./schemas/game.schemas.js";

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

    if (result.rowCount === 0) {
      skippedGames += 1;
      continue;
    }

    const gameId = result.rows[0].id as string;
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

    importedGames += 1;
  }

  return { importedGames, skippedGames, playerId };
}
