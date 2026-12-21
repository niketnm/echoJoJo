import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(here, "..", "public");
const port = Number(process.env.PORT ?? 4173);
const lichessMcpUrl = process.env.LICHESS_MCP_URL ?? "http://127.0.0.1:8001";
const stockfishUrl = process.env.STOCKFISH_URL ?? "http://127.0.0.1:8002";

const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

createServer(async (request, response) => {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  if (/^\/api\/players\/[^/]+\/exercises(?:\/[^/]+)?$/.test(pathname)) {
    try {
      const chunks: Buffer[] = [];
      if (request.method === "POST") {
        for await (const chunk of request) chunks.push(Buffer.from(chunk));
      }
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`, {
        method: request.method,
        headers: request.method === "POST"
          ? { "Content-Type": "application/json" }
          : undefined,
        body: request.method === "POST" ? Buffer.concat(chunks) : undefined,
      });
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the training service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "GET" && /^\/api\/players\/[^/]+\/exercises(?:\/[^/]+)?$/.test(pathname)) {
    try {
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`);
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the training service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "GET" && /^\/api\/players\/[^/]+\/weaknesses$/.test(pathname)) {
    try {
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`);
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the player intelligence service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (/^\/api\/games\/[^/]+\/analysis-jobs(?:\/[^/]+)?$/.test(pathname)) {
    try {
      const chunks: Buffer[] = [];
      if (request.method === "POST") {
        for await (const chunk of request) chunks.push(Buffer.from(chunk));
      }
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`, {
        method: request.method,
        headers: request.method === "POST"
          ? { "Content-Type": "application/json" }
          : undefined,
        body: request.method === "POST" ? Buffer.concat(chunks) : undefined,
      });
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the analysis job service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "POST" && /^\/api\/games\/[^/]+\/classify$/.test(pathname)) {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: Buffer.concat(chunks),
      });
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the move classification service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "POST" && /^\/api\/games\/[^/]+\/analyze$/.test(pathname)) {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: Buffer.concat(chunks),
      });
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the game analysis service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "POST" && pathname === "/api/analyze") {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const upstream = await fetch(`${stockfishUrl}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: Buffer.concat(chunks),
      });
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the Stockfish service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "GET" && /^\/api\/games\/[^/]+\/positions$/.test(pathname)) {
    try {
      const upstream = await fetch(`${lichessMcpUrl}${pathname}`);
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the Lichess position service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  if (request.method === "POST" && pathname === "/api/sync") {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const upstream = await fetch(`${lichessMcpUrl}/api/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: Buffer.concat(chunks),
      });
      const body = await upstream.text();
      response.writeHead(upstream.status, { "Content-Type": "application/json" });
      response.end(body);
    } catch (error) {
      response.writeHead(502, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Unable to reach the Lichess ingestion service",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }
  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const safePath = normalize(relativePath).replace(/^(\.\.[/\\])+/, "");

  try {
    const content = await readFile(join(publicDir, safePath));
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(safePath)] ?? "application/octet-stream",
    });
    response.end(content);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`EchoJoJo is running on port ${port}`);
});
