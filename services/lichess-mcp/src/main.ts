import { createServer as createHttpServer } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";

import {
    toNodeHandler,
    localhostHostValidation,
    localhostOriginValidation
} from "@modelcontextprotocol/node";

import { createServer } from "./server.js";

const PORT = 8001;
const HOST = "127.0.0.1";
const MCP_PATH = "/mcp/lichess";

const handler = createMcpHandler(createServer);
const nodeHandler = toNodeHandler(handler);

const validateHost = localhostHostValidation();
const validateOrigin = localhostOriginValidation();

const httpServer = createHttpServer((req, res) => {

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

httpServer.listen(PORT, HOST, () => {
    console.log("Lichess MCP server started");
    console.log(`Endpoint: http://${HOST}:${PORT}${MCP_PATH}`);
});

httpServer.on("error", (error) => {
    console.error("HTTP server error:", error);
    process.exitCode = 1;
});

async function shutdown(): Promise<void> {

    console.log("Shutting down MCP server...");

    httpServer.close();
    await handler.close();

    console.log("MCP server stopped");
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());