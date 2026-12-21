import { spawn } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const port = Number(process.env.PORT ?? 8002);
const stockfishPath = process.env.STOCKFISH_PATH ?? "/usr/games/stockfish";

interface AnalysisRequest {
  fen: string;
  gameId?: string;
  depth?: number;
}

function readJson(request: IncomingMessage): Promise<AnalysisRequest> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    request.on("error", reject);
  });
}

function analyzePosition(fen: string, requestedDepth: number): Promise<{
  depth: number;
  score: { type: "cp" | "mate"; value: number };
  bestMove?: string;
  principalVariation: string[];
}> {
  return new Promise((resolve, reject) => {
    const engine = spawn(stockfishPath);
    let stdoutBuffer = "";
    let settled = false;
    let latestDepth = 0;
    let latestScore: { type: "cp" | "mate"; value: number } = { type: "cp", value: 0 };
    let latestPv: string[] = [];
    let bestMove: string | undefined;

    const finish = () => {
      if (settled) return;
      settled = true;
      engine.kill("SIGTERM");
      resolve({
        depth: latestDepth,
        score: latestScore,
        bestMove,
        principalVariation: latestPv,
      });
    };

    engine.on("error", reject);
    engine.stdout.setEncoding("utf8");
    engine.stdout.on("data", (chunk: string) => {
      stdoutBuffer += chunk;
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? "";

      for (const line of lines) {
        if (line.startsWith("info ")) {
          const depthMatch = line.match(/\bdepth (\d+)/);
          const pvMatch = line.match(/\b pv (.+)$/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);
          const cpMatch = line.match(/\bscore cp (-?\d+)/);

          if (depthMatch) latestDepth = Number(depthMatch[1]);
          if (mateMatch) latestScore = { type: "mate", value: Number(mateMatch[1]) };
          else if (cpMatch) latestScore = { type: "cp", value: Number(cpMatch[1]) };
          if (pvMatch) latestPv = pvMatch[1].trim().split(/\s+/).slice(0, 12);
        }

        if (line.startsWith("bestmove ")) {
          bestMove = line.split(/\s+/)[1];
          finish();
        }
      }
    });

    engine.stdin.write("uci\n");
    engine.stdin.write("setoption name Threads value 1\n");
    engine.stdin.write("setoption name Hash value 128\n");
    engine.stdin.write("isready\n");
    engine.stdin.write(`position fen ${fen}\n`);
    engine.stdin.write(`go depth ${requestedDepth}\n`);

    setTimeout(() => {
      if (!settled) finish();
    }, 30_000);
  });
}

const server = createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/api/analyze") {
    try {
      const body = await readJson(request);
      if (!body.fen || typeof body.fen !== "string") {
        response.writeHead(400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "fen is required" }));
        return;
      }

      const depth = Math.min(20, Math.max(1, Math.floor(body.depth ?? 10)));
      const result = await analyzePosition(body.fen, depth);
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        gameId: body.gameId ?? null,
        provider: "stockfish",
        completed: true,
        fen: body.fen,
        ...result,
      }));
    } catch (error) {
      response.writeHead(500, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        error: "Stockfish analysis failed",
        detail: error instanceof Error ? error.message : "Unknown error",
      }));
    }
    return;
  }

  response.writeHead(404, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ error: "Not found" }));
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Stockfish analysis service running on port ${port}`);
});
