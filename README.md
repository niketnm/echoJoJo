# echoJoJo

Lichess chess trainer.

## Architecture

EchoJoJo currently uses a TypeScript modular monolith with Dockerized application
adapters. The application is intentionally designed so analysis, knowledge,
coaching, persistence, and external chess-data integrations can evolve
independently.

```text
Browser
  |
  | HTTP
  v
+-------------------+       Docker network       +----------------------+
| echojojo-host     | <------------------------> | echojojo-lichess-mcp |
| Web UI / HTTP     |                            | Lichess MCP adapter  |
+-------------------+                            +-----------+----------+
                                                              |
                                                              | HTTPS
                                                              v
                                                        Lichess public API

Both application containers use shared provider-neutral contracts and can access:

+--------------------------------+
| echojojo-postgres              |
| PostgreSQL 17 + pgvector       |
+--------------------------------+
```

### High-level design

- The browser UI is the only user-facing application entry point.
- [The host](apps/host/) serves static frontend assets and provides the HTTP
  application boundary.
- [The Lichess MCP service](services/lichess-mcp/) owns Lichess API access,
  username validation, request rate limiting, and MCP tool registration.
- [The core chess package](packages/core/) provides chess.js move replay and
  SAN/UCI/FEN position extraction.
- [The Stockfish service](services/stockfish/) provides bounded UCI position
  analysis over a separate container and HTTP API.
- [The core package](packages/core/) contains provider-neutral interfaces for
  future analysis, retrieval, coaching, and training integrations.
- [The database package](packages/database/) owns Drizzle and PostgreSQL access.
- PostgreSQL is deployed with the pgvector image for future embeddings and RAG
  data.
- Docker Compose provides the shared application network and local service
  discovery.

### Low-level design decisions

- **TypeScript/ESM:** Application modules use strict TypeScript and Node ESM.
- **Static MVP frontend:** The host currently serves plain HTML, CSS, and
  JavaScript, avoiding a framework dependency in the first vertical slice.
- **MCP transport:** The Lichess service exposes Streamable HTTP MCP at
  `/mcp/lichess` on port `8001`.
- **Provider interfaces:** Stockfish, RAG, and LLM implementations should
  satisfy interfaces in [packages/core/src/ports.ts](packages/core/src/ports.ts),
  rather than coupling domain code to provider-specific APIs.
- **Reserved integration boundaries:**
  - `AnalysisEngine` for Stockfish
  - `KnowledgeRetriever` for RAG
  - `CoachProvider` for Ollama or another LLM
  - `TrainingRepository` for exercise and attempt persistence
- **Database:** PostgreSQL 17 with pgvector is persistent through the
  `postgres_data` Docker volume.
- **Lichess username:** The UI currently lets the user enter a 2–30 character
  Lichess username. The name is validated locally and saved in browser storage;
  game synchronization is not yet wired to the MCP service.
- **Container networking:** Application containers listen on `0.0.0.0`;
  published host ports remain localhost-only where configured.

Detailed design records are maintained in [docs/](docs/):

- [ChessMentor HLD](docs/ChessMentor_HLD.md)
- [ChessMentor LLD](docs/ChessMentor_LLD.md)
- [FAQ](docs/FAQ.md)

## Run with Docker

From the repository root:

```bash
docker compose up --build
```

Open http://localhost:4173.

The PostgreSQL service is available on `127.0.0.1:5432`, and the Lichess MCP endpoint is available at `http://127.0.0.1:8001/mcp/lichess`.

To stop the stack:

```bash
docker compose down
```
