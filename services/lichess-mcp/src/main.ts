import { createServer as createHttpServer } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";

import {
    toNodeHandler,
    localhostHostValidation,
    localhostOriginValidation
} from "@modelcontextprotocol/node";

import { createServer } from "./server.js";
import { Pool } from "pg";
import { LichessClient } from "./clients/lichess.client.js";
import { backfillExtractedPositions, initializeDatabase, ingestLichess } from "./ingestion.js";

const PORT = 8001;
const HOST = "0.0.0.0";
const MCP_PATH = "/mcp/lichess";
const databaseUrl = process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({ connectionString: databaseUrl }) : null;
const lichessClient = new LichessClient();
const stockfishUrl = process.env.STOCKFISH_URL ?? "http://127.0.0.1:8002";

const handler = createMcpHandler(createServer);
const nodeHandler = toNodeHandler(handler);

const validateHost = localhostHostValidation();
const validateOrigin = localhostOriginValidation();

const httpServer = createHttpServer((req, res) => {

    if (req.url === "/api/sync" && req.method === "POST") {
        void handleSync(req, res);
        return;
    }

    if (req.method === "GET" && /^\/api\/players\/[^/]+\/weaknesses$/.test(req.url ?? "")) {
        void handlePlayerWeaknesses(req, res);
        return;
    }

    if (/^\/api\/players\/[^/]+\/exercises(?:\/[^/]+)?$/.test(req.url ?? "")) {
        if (req.method === "GET" || req.method === "POST") {
            void handleTraining(req, res);
            return;
        }
    }

    if (req.method === "POST" && /^\/api\/games\/[^/]+\/analyze$/.test(req.url ?? "")) {
        void handleGameAnalysis(req, res);
        return;
    }

    if (req.method === "POST" && /^\/api\/games\/[^/]+\/classify$/.test(req.url ?? "")) {
        void handleMoveClassification(req, res);
        return;
    }

    if (req.url?.match(/^\/api\/games\/[^/]+\/analysis-jobs(?:\/[^/]+)?$/)) {
        if (req.method === "POST" || req.method === "GET") {
            void handleAnalysisJobs(req, res);
            return;
        }
    }

    if (req.method === "GET" && req.url?.startsWith("/api/games/")) {
        void handleGamePositions(req, res);
        return;
    }

    if (!validateHost(req, res) || !validateOrigin(req, res)) {
        return;
    }

    if (req.url !== MCP_PATH) {
        res.writeHead(404);
        res.end("Not found");
        return;
    }

    void nodeHandler(req, res);
});

async function handleTraining(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const listMatch = req.url?.match(/^\/api\/players\/([^/]+)\/exercises$/);
    const attemptMatch = req.url?.match(/^\/api\/players\/([^/]+)\/exercises\/([^/]+)$/);

    try {
        if (req.method === "GET" && listMatch?.[1]) {
            const username = decodeURIComponent(listMatch[1]);
            const player = await pool.query(
                "SELECT id, username FROM identity.players WHERE platform = 'lichess' AND LOWER(username) = LOWER($1)",
                [username],
            );
            if (!player.rows[0]) {
                res.writeHead(404, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Player not found" }));
                return;
            }

            const existing = await pool.query(
                `
                  SELECT te.id, te.dimension, te.fen, te.solution_uci,
                         te.solution_san, te.cp_loss, g.external_id AS game_id,
                         te.source_ply,
                         COUNT(ta.id)::int AS attempts,
                         COUNT(ta.id) FILTER (WHERE ta.correct) ::int AS correct_attempts
                  FROM games.training_exercises te
                  JOIN identity.players p ON p.id = te.player_id
                  JOIN games.games g ON g.id = te.source_game_id
                  LEFT JOIN games.training_attempts ta ON ta.exercise_id = te.id
                  WHERE te.player_id = $1
                  GROUP BY te.id, g.external_id
                  ORDER BY te.created_at DESC
                  LIMIT 20
                `,
                [player.rows[0].id],
            );

            if (existing.rows.length === 0) {
                await pool.query(
                    `
                      INSERT INTO games.training_exercises (
                        player_id, source_game_id, source_ply, dimension,
                        fen, solution_uci, solution_san, cp_loss
                      )
                      SELECT
                        p.id,
                        mc.game_id,
                        mc.ply,
                        CASE
                          WHEN pos.move_number <= 10 THEN 'Opening'
                          WHEN pos.move_number <= 40 THEN 'Middlegame'
                          ELSE 'Endgame'
                        END,
                        pos.fen_before,
                        mc.best_move,
                        pos.san,
                        mc.cp_loss
                      FROM identity.players p
                      JOIN games.player_games pg ON pg.player_id = p.id
                      JOIN games.move_classifications mc
                        ON mc.game_id = pg.game_id
                       AND mc.provider = 'stockfish'
                       AND mc.depth = 8
                      JOIN games.positions pos
                        ON pos.game_id = mc.game_id
                       AND pos.ply = mc.ply
                      WHERE p.id = $1
                        AND mc.best_move IS NOT NULL
                        AND mc.cp_loss IS NOT NULL
                        AND mc.cp_loss >= 50
                      ON CONFLICT (source_game_id, source_ply) DO NOTHING
                    `,
                    [player.rows[0].id],
                );
            }

            const refreshed = await pool.query(
                `
                  SELECT te.id, te.dimension, te.fen, te.solution_uci,
                         te.solution_san, te.cp_loss, g.external_id AS game_id,
                         te.source_ply,
                         COUNT(ta.id)::int AS attempts,
                         COUNT(ta.id) FILTER (WHERE ta.correct) ::int AS correct_attempts
                  FROM games.training_exercises te
                  JOIN games.games g ON g.id = te.source_game_id
                  LEFT JOIN games.training_attempts ta ON ta.exercise_id = te.id
                  WHERE te.player_id = $1
                  GROUP BY te.id, g.external_id
                  ORDER BY te.created_at DESC
                  LIMIT 20
                `,
                [player.rows[0].id],
            );

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                username: player.rows[0].username,
                exercises: refreshed.rows,
            }));
            return;
        }

        if (req.method === "POST" && attemptMatch?.[1] && attemptMatch[2]) {
            const username = decodeURIComponent(attemptMatch[1]);
            const exerciseId = attemptMatch[2];
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(Buffer.from(chunk));
            const body = chunks.length
                ? JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
                    move?: string;
                    elapsedMs?: number;
                }
                : {};

            const player = await pool.query(
                "SELECT id FROM identity.players WHERE platform = 'lichess' AND LOWER(username) = LOWER($1)",
                [username],
            );
            const exercise = await pool.query(
                "SELECT id, solution_uci FROM games.training_exercises WHERE id = $1 AND player_id = $2",
                [exerciseId, player.rows[0]?.id],
            );
            if (!player.rows[0] || !exercise.rows[0]) {
                res.writeHead(404, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Exercise not found" }));
                return;
            }

            const attemptedMove = (body.move ?? "").trim().toLowerCase();
            const solutionUci = exercise.rows[0].solution_uci.toLowerCase();
            const correct = attemptedMove === solutionUci;

            await pool.query(
                `
                  INSERT INTO games.training_attempts (
                    exercise_id, player_id, attempted_move, correct, elapsed_ms
                  )
                  VALUES ($1, $2, $3, $4, $5)
                `,
                [
                    exerciseId,
                    player.rows[0].id,
                    attemptedMove,
                    correct,
                    Number.isInteger(body.elapsedMs) ? body.elapsedMs : null,
                ],
            );

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                correct,
                solution: correct ? null : exercise.rows[0].solution_uci,
            }));
            return;
        }

        res.writeHead(405, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Method not allowed" }));
    } catch (error) {
        console.error("Training request failed", error);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Training request failed",
            detail: error instanceof Error ? error.message : "Unknown error",
        }));
    }
}

async function handlePlayerWeaknesses(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const match = req.url?.match(/^\/api\/players\/([^/]+)\/weaknesses$/);
    if (!match?.[1]) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid player weaknesses URL" }));
        return;
    }

    try {
        const username = decodeURIComponent(match[1]);
        const player = await pool.query(
            "SELECT id, username FROM identity.players WHERE platform = 'lichess' AND LOWER(username) = LOWER($1)",
            [username],
        );
        if (!player.rows[0]) {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Player not found" }));
            return;
        }

        const aggregates = await pool.query(
            `
              WITH evidence AS (
                SELECT
                  CASE
                    WHEN pos.move_number <= 10 THEN 'Opening'
                    WHEN pos.move_number <= 40 THEN 'Middlegame'
                    ELSE 'Endgame'
                  END AS dimension,
                  mc.classification,
                  mc.cp_loss,
                  mc.ply
                FROM identity.players p
                JOIN games.player_games pg ON pg.player_id = p.id
                JOIN games.move_classifications mc
                  ON mc.game_id = pg.game_id
                 AND mc.provider = 'stockfish'
                 AND mc.depth = 8
                JOIN games.positions pos
                  ON pos.game_id = mc.game_id
                 AND pos.ply = mc.ply
                WHERE p.id = $1
              )
              SELECT
                dimension,
                COUNT(*)::int AS opportunities,
                COUNT(*) FILTER (
                  WHERE classification IN ('inaccuracy', 'mistake', 'blunder', 'mate')
                )::int AS missed,
                ROUND(
                  100.0 * COUNT(*) FILTER (
                    WHERE classification IN ('inaccuracy', 'mistake', 'blunder', 'mate')
                  ) / NULLIF(COUNT(*), 0)
                )::int AS miss_rate,
                COALESCE(ROUND(AVG(NULLIF(cp_loss, 0)))::int, 0) AS avg_cp_loss
              FROM evidence
              GROUP BY dimension
              ORDER BY miss_rate DESC, avg_cp_loss DESC
            `,
            [player.rows[0].id],
        );

        await pool.query(
            "DELETE FROM identity.player_weaknesses WHERE player_id = $1",
            [player.rows[0].id],
        );
        for (const row of aggregates.rows) {
            await pool.query(
                `
                  INSERT INTO identity.player_weaknesses (
                    player_id, dimension, opportunities, missed, miss_rate,
                    avg_cp_loss, recomputed_at
                  )
                  VALUES ($1, $2, $3, $4, $5, $6, NOW())
                `,
                [
                    player.rows[0].id,
                    row.dimension,
                    row.opportunities,
                    row.missed,
                    row.miss_rate,
                    row.avg_cp_loss,
                ],
            );
        }

        const weaknesses = aggregates.rows.map((row) => ({
            dimension: row.dimension,
            opportunities: row.opportunities,
            missed: row.missed,
            missRate: row.miss_rate,
            avgCpLoss: row.avg_cp_loss,
            sufficientEvidence: row.opportunities >= 5,
        }));

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            username: player.rows[0].username,
            weaknesses,
        }));
    } catch (error) {
        console.error("Player weakness aggregation failed", error);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Player weakness aggregation failed",
            detail: error instanceof Error ? error.message : "Unknown error",
        }));
    }
}

async function handleSync(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const chunks: Buffer[] = [];
    try {
        for await (const chunk of req) {
            chunks.push(Buffer.from(chunk));
        }

        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
            username?: string;
            limit?: number;
            format?: "rapid" | "blitz" | "bullet" | "classical" | "ultraBullet" | "correspondence" | "all";
        };

        if (!body.username || !/^[a-zA-Z0-9_-]{2,30}$/.test(body.username)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Invalid Lichess username" }));
            return;
        }

        const result = await ingestLichess(
            pool,
            lichessClient,
            body.username,
            body.limit ?? 50,
            body.format ?? "rapid"
        );

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ username: body.username, ...result }));
    } catch (error) {
        console.error("Lichess ingestion failed", error);
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Lichess ingestion failed",
            detail: error instanceof Error ? error.message : "Unknown error"
        }));
    }
}

async function handleAnalysisJobs(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const createMatch = req.url?.match(/^\/api\/games\/([^/]+)\/analysis-jobs$/);
    const statusMatch = req.url?.match(/^\/api\/games\/([^/]+)\/analysis-jobs\/([^/]+)$/);

    try {
        if (req.method === "POST" && createMatch?.[1]) {
            const externalId = decodeURIComponent(createMatch[1]);
            const game = await pool.query(
                "SELECT id FROM games.games WHERE platform = 'lichess' AND external_id = $1",
                [externalId],
            );
            if (!game.rows[0]) {
                res.writeHead(404, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Game not found" }));
                return;
            }

            let body: { depth?: number; maxPositions?: number } = {};
            if (req.method === "POST") {
                const chunks: Buffer[] = [];
                for await (const chunk of req) chunks.push(Buffer.from(chunk));
                if (chunks.length) body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            }
            const depth = Math.min(12, Math.max(6, Math.floor(body.depth ?? 8)));
            const maxPositions = Math.min(100, Math.max(1, Math.floor(body.maxPositions ?? 100)));
            const positionCount = await pool.query(
                "SELECT COUNT(*)::int AS count FROM games.positions WHERE game_id = $1",
                [game.rows[0].id],
            );
            const totalPositions = Math.min(positionCount.rows[0].count as number, maxPositions);

            const created = await pool.query(
                `
                  INSERT INTO games.analysis_jobs (
                    game_id, provider, depth, status, total_positions, processed_positions
                  )
                  VALUES ($1, 'stockfish', $2, 'pending', $3, 0)
                  RETURNING id, status, total_positions, processed_positions, created_at
                `,
                [game.rows[0].id, depth, totalPositions],
            );

            const job = created.rows[0];
            setImmediate(() => void runAnalysisJob(
                pool!,
                job.id,
                game.rows[0].id,
                depth,
                totalPositions,
            ));

            res.writeHead(202, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                externalId,
                job,
            }));
            return;
        }

        if (req.method === "GET" && statusMatch?.[2]) {
            const jobId = decodeURIComponent(statusMatch[2]);
            const status = await pool.query(
                `
                  SELECT j.id, j.status, j.depth, j.total_positions,
                         j.processed_positions, j.error, j.created_at,
                         j.started_at, j.completed_at, g.external_id
                  FROM games.analysis_jobs j
                  JOIN games.games g ON g.id = j.game_id
                  WHERE j.id = $1
                `,
                [jobId],
            );
            if (!status.rows[0]) {
                res.writeHead(404, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Job not found" }));
                return;
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(status.rows[0]));
        }
    } catch (error) {
        console.error("Analysis job request failed", error);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Analysis job request failed",
            detail: error instanceof Error ? error.message : "Unknown error",
        }));
    }
}

async function runAnalysisJob(
    database: import("pg").Pool,
    jobId: string,
    gameId: string,
    depth: number,
    maxPositions: number,
): Promise<void> {
    await database.query(
        "UPDATE games.analysis_jobs SET status = 'running', started_at = NOW() WHERE id = $1",
        [jobId],
    );

    try {
        const positions = await database.query(
            `
              SELECT ply, fen_before
              FROM games.positions
              WHERE game_id = $1
              ORDER BY ply
              LIMIT $2
            `,
            [gameId, maxPositions],
        );

        for (let index = 0; index < positions.rows.length; index += 1) {
            const position = positions.rows[index];
            const upstream = await fetch(`${stockfishUrl}/api/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fen: position.fen_before, depth }),
            });
            if (!upstream.ok) throw new Error(`Stockfish returned ${upstream.status}`);
            const result = await upstream.json() as {
                depth: number;
                score: { type: "cp" | "mate"; value: number };
                bestMove?: string;
                principalVariation: string[];
            };

            await database.query(
                `
                  INSERT INTO games.position_analysis (
                    game_id, ply, provider, depth, score_type, score_value,
                    best_move, principal_variation
                  )
                  VALUES ($1, $2, 'stockfish', $3, $4, $5, $6, $7::jsonb)
                  ON CONFLICT (game_id, ply, provider, depth)
                  DO UPDATE SET
                    score_type = EXCLUDED.score_type,
                    score_value = EXCLUDED.score_value,
                    best_move = EXCLUDED.best_move,
                    principal_variation = EXCLUDED.principal_variation,
                    analyzed_at = NOW()
                `,
                [
                    gameId,
                    position.ply,
                    result.depth,
                    result.score.type,
                    result.score.value,
                    result.bestMove ?? null,
                    JSON.stringify(result.principalVariation),
                ],
            );
            await database.query(
                "UPDATE games.analysis_jobs SET processed_positions = $1 WHERE id = $2",
                [index + 1, jobId],
            );
        }

        await database.query(
            `
              UPDATE games.analysis_jobs
              SET status = 'completed', completed_at = NOW()
              WHERE id = $1
            `,
            [jobId],
        );
    } catch (error) {
        await database.query(
            `
              UPDATE games.analysis_jobs
              SET status = 'failed', error = $1, completed_at = NOW()
              WHERE id = $2
            `,
            [error instanceof Error ? error.message : "Unknown error", jobId],
        );
    }
}

async function handleMoveClassification(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const match = req.url?.match(/^\/api\/games\/([^/]+)\/classify$/);
    if (!match?.[1]) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid move classification URL" }));
        return;
    }

    try {
        const externalId = decodeURIComponent(match[1]);
        const game = await pool.query(
            "SELECT id FROM games.games WHERE platform = 'lichess' AND external_id = $1",
            [externalId],
        );
        if (!game.rows[0]) {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Game not found" }));
            return;
        }

        const positions = await pool.query(
            `
              SELECT ply, fen_before, fen_after, uci, san, side_to_move
              FROM games.positions
              WHERE game_id = $1
              ORDER BY ply
              LIMIT 20
            `,
            [game.rows[0].id],
        );

        let classified = 0;
        for (const position of positions.rows) {
            const beforeRequest = fetch(`${stockfishUrl}/api/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fen: position.fen_before, depth: 8 }),
            });
            const afterRequest = fetch(`${stockfishUrl}/api/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fen: position.fen_after, depth: 8 }),
            });
            const [beforeResponse, afterResponse] = await Promise.all([
                beforeRequest,
                afterRequest,
            ]);
            if (!beforeResponse.ok || !afterResponse.ok) {
                throw new Error("Stockfish returned an analysis error");
            }

            const before = await beforeResponse.json() as {
                depth: number;
                score: { type: "cp" | "mate"; value: number };
                bestMove?: string;
            };
            const after = await afterResponse.json() as {
                score: { type: "cp" | "mate"; value: number };
            };

            let cpLoss: number | null = null;
            let bestScoreCp: number | null = null;
            let playedScoreCp: number | null = null;
            let classification: "best" | "good" | "inaccuracy" | "mistake" | "blunder" | "mate" | null = null;

            if (before.score.type === "cp" && after.score.type === "cp") {
                const moverPerspective = position.side_to_move === "w" ? 1 : -1;
                bestScoreCp = before.score.value * moverPerspective;

                const afterEnginePerspective = after.score.value;
                playedScoreCp = -afterEnginePerspective * moverPerspective;
                cpLoss = Math.max(0, bestScoreCp - playedScoreCp);

                if (cpLoss >= 300) classification = "blunder";
                else if (cpLoss >= 100) classification = "mistake";
                else if (cpLoss >= 50) classification = "inaccuracy";
                else classification = cpLoss <= 10 ? "best" : "good";
            } else if (before.score.type === "mate" || after.score.type === "mate") {
                classification = "mate";
            }

            await pool.query(
                `
                  INSERT INTO games.move_classifications (
                    game_id, ply, move_uci, move_san, side_to_move, provider, depth,
                    best_move, played_score_type, played_score_value,
                    best_score_cp, played_score_cp, cp_loss, classification
                  )
                  VALUES ($1, $2, $3, $4, $5, 'stockfish', $6, $7, $8, $9,
                          $10, $11, $12, $13)
                  ON CONFLICT (game_id, ply, provider, depth)
                  DO UPDATE SET
                    move_uci = EXCLUDED.move_uci,
                    move_san = EXCLUDED.move_san,
                    side_to_move = EXCLUDED.side_to_move,
                    best_move = EXCLUDED.best_move,
                    played_score_type = EXCLUDED.played_score_type,
                    played_score_value = EXCLUDED.played_score_value,
                    best_score_cp = EXCLUDED.best_score_cp,
                    played_score_cp = EXCLUDED.played_score_cp,
                    cp_loss = EXCLUDED.cp_loss,
                    classification = EXCLUDED.classification,
                    analyzed_at = NOW()
                `,
                [
                    game.rows[0].id,
                    position.ply,
                    position.uci,
                    position.san,
                    position.side_to_move,
                    before.depth,
                    before.bestMove ?? null,
                    after.score.type,
                    after.score.value,
                    bestScoreCp,
                    playedScoreCp,
                    cpLoss,
                    classification,
                ],
            );
            classified += 1;
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        const summary = await pool.query(
            `
              SELECT classification, COUNT(*)::int AS count
              FROM games.move_classifications
              WHERE game_id = $1 AND provider = 'stockfish' AND depth = 8
              GROUP BY classification
              ORDER BY classification
            `,
            [game.rows[0].id],
        );
        const worst = await pool.query(
            `
              SELECT ply, move_san, best_move, cp_loss, classification
              FROM games.move_classifications
              WHERE game_id = $1 AND provider = 'stockfish' AND depth = 8
                AND cp_loss IS NOT NULL
              ORDER BY cp_loss DESC
              LIMIT 1
            `,
            [game.rows[0].id],
        );
        res.end(JSON.stringify({
            externalId,
            provider: "stockfish",
            depth: 8,
            classifiedMoves: classified,
            summary: summary.rows,
            worstMove: worst.rows[0] ?? null,
        }));
    } catch (error) {
        console.error("Move classification failed", error);
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Move classification failed",
            detail: error instanceof Error ? error.message : "Unknown error",
        }));
    }
}

async function handleGameAnalysis(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const match = req.url?.match(/^\/api\/games\/([^/]+)\/analyze$/);
    if (!match?.[1]) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid game analysis URL" }));
        return;
    }

    try {
        const externalId = decodeURIComponent(match[1]);
        const game = await pool.query(
            "SELECT id FROM games.games WHERE platform = 'lichess' AND external_id = $1",
            [externalId],
        );
        if (!game.rows[0]) {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Game not found" }));
            return;
        }

        const positions = await pool.query(
            `
              SELECT ply, fen_before, uci
              FROM games.positions
              WHERE game_id = $1
              ORDER BY ply
              LIMIT 20
            `,
            [game.rows[0].id],
        );

        let analyzed = 0;
        for (const position of positions.rows) {
            const upstream = await fetch(`${stockfishUrl}/api/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    fen: position.fen_before,
                    gameId: externalId,
                    depth: 8,
                }),
            });
            if (!upstream.ok) {
                throw new Error(`Stockfish returned ${upstream.status}`);
            }
            const result = await upstream.json() as {
                depth: number;
                score: { type: "cp" | "mate"; value: number };
                bestMove?: string;
                principalVariation: string[];
            };

            await pool.query(
                `
                  INSERT INTO games.position_analysis (
                    game_id, ply, provider, depth, score_type, score_value,
                    best_move, principal_variation
                  )
                  VALUES ($1, $2, 'stockfish', $3, $4, $5, $6, $7::jsonb)
                  ON CONFLICT (game_id, ply, provider, depth)
                  DO UPDATE SET
                    score_type = EXCLUDED.score_type,
                    score_value = EXCLUDED.score_value,
                    best_move = EXCLUDED.best_move,
                    principal_variation = EXCLUDED.principal_variation,
                    analyzed_at = NOW()
                `,
                [
                    game.rows[0].id,
                    position.ply,
                    result.depth,
                    result.score.type,
                    result.score.value,
                    result.bestMove ?? null,
                    JSON.stringify(result.principalVariation),
                ],
            );
            analyzed += 1;
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            externalId,
            provider: "stockfish",
            depth: 8,
            analyzedPositions: analyzed,
        }));
    } catch (error) {
        console.error("Game analysis failed", error);
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Game analysis failed",
            detail: error instanceof Error ? error.message : "Unknown error",
        }));
    }
}

async function handleGamePositions(
    req: import("node:http").IncomingMessage,
    res: import("node:http").ServerResponse
): Promise<void> {
    if (!pool) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "DATABASE_URL is not configured" }));
        return;
    }

    const match = req.url?.match(/^\/api\/games\/([^/]+)\/positions$/);
    if (!match?.[1]) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid game positions URL" }));
        return;
    }

    try {
        const externalId = decodeURIComponent(match[1]);
        const result = await pool.query(
            `
              SELECT g.external_id, g.initial_fen, g.raw_moves,
                     p.ply, p.move_number, p.side_to_move, p.uci, p.san,
                     p.fen_before, p.fen_after, p.is_check, p.is_checkmate,
                     p.is_draw, p.is_game_over
              FROM games.games g
              JOIN games.positions p ON p.game_id = g.id
              WHERE g.platform = 'lichess' AND g.external_id = $1
              ORDER BY p.ply
            `,
            [externalId],
        );

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            externalId,
            positionCount: result.rows.length,
            positions: result.rows,
        }));
    } catch (error) {
        console.error("Position lookup failed", error);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            error: "Position lookup failed",
            detail: error instanceof Error ? error.message : "Unknown error",
        }));
    }
}

async function start(): Promise<void> {
    if (pool) {
        await initializeDatabase(pool);
        console.log("PostgreSQL ingestion tables initialized");
        const backfilledGames = await backfillExtractedPositions(pool);
        console.log(`Chess positions backfilled: ${backfilledGames} games`);
    }

    httpServer.listen(PORT, HOST, () => {
        console.log("Lichess MCP server started");
        console.log(`Endpoint: http://${HOST}:${PORT}${MCP_PATH}`);
        console.log(`Ingestion: http://${HOST}:${PORT}/api/sync`);
    });
}

void start();

httpServer.on("error", (error) => {
    console.error("HTTP server error:", error);
    process.exitCode = 1;
});

async function shutdown(): Promise<void> {

    console.log("Shutting down MCP server...");

    httpServer.close();
    await handler.close();
    await pool?.end();

    console.log("MCP server stopped");
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());