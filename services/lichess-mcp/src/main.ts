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
import { initializeDatabase, ingestLichess } from "./ingestion.js";

const PORT = 8001;
const HOST = "0.0.0.0";
const MCP_PATH = "/mcp/lichess";
const databaseUrl = process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({ connectionString: databaseUrl }) : null;
const lichessClient = new LichessClient();

const handler = createMcpHandler(createServer);
const nodeHandler = toNodeHandler(handler);

const validateHost = localhostHostValidation();
const validateOrigin = localhostOriginValidation();

const httpServer = createHttpServer((req, res) => {

    if (req.url === "/api/sync" && req.method === "POST") {
        void handleSync(req, res);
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

async function start(): Promise<void> {
    if (pool) {
        await initializeDatabase(pool);
        console.log("PostgreSQL ingestion tables initialized");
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