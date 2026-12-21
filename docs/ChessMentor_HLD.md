# ChessMentor — High-Level Design (HLD)

**Version:** 2.0 — TypeScript-first  
**Author:** Niket Malihalli  
**Status:** Revised / In progress
**Reference:** [ChessMentor PR/FAQ & PRD](ChessMentor_PRFAQ_PRD.md)  
**Companion:** [Low-Level Design](ChessMentor_LLD.md)

## 1. Introduction

### Current implementation status

The repository currently contains the first deployable vertical slice:

| Area | Status | Implementation |
|---|---|---|
| Docker Compose | Implemented | Host, Lichess MCP service, PostgreSQL, and a shared Docker network |
| Web UI | Implemented | Static HTML/CSS/JavaScript training dashboard served by the host |
| Lichess MCP | Implemented | Player and completed-game tools; public API client and validation |
| Username selection | Implemented | Browser-side username field with validation and local persistence |
| PostgreSQL | Implemented | PostgreSQL 17 with pgvector via Docker |
| Provider contracts | Implemented | Core interfaces reserved for analysis, RAG, coaching, and training |
| Game synchronization UI | Implemented | The username field calls the host proxy and ingestion endpoint |
| Persistence integration | Implemented | Lichess players and completed games persist idempotently in PostgreSQL |
| Chess.js replay | Implemented | Stored SAN or UCI moves are replayed with chess.js |
| Position extraction | Implemented | Ply, normalized UCI, SAN, and before/after FEN values persist per game |
| Stockfish | Implemented | Dockerized UCI service accepts FEN and bounded depth |
| Game-level analysis | Implemented | One stored game can be analyzed for the first 20 plies and results persist |
| Move classification | Implemented | Centipawn loss classifies best/good/inaccuracy/mistake/blunder/mate |
| Analysis jobs | Implemented | Durable pending/running/completed/failed jobs process up to 100 bounded plies |
| Player weakness summary | Implemented | Opening/middlegame/endgame move-accuracy evidence with sample thresholds |
| Personalized training | Implemented | Generated exercises and persisted attempt validation |
| RAG | Planned | No ingestion, embedding, or retrieval pipeline is deployed |
| LLM / Ollama | Planned | No model runtime or coach orchestration is deployed |

The sections below describe the target architecture and remain the roadmap for the
later phases. "Implemented" statements in this revision refer only to code present
in the current repository.

ChessMentor ingests completed games from Lichess, performs deterministic Stockfish analysis, identifies recurring weaknesses and creates adaptive training. It combines a data pipeline, chess engine, player intelligence, retrieval-augmented generation (RAG), and a custom Model Context Protocol (MCP) host. The purpose is to teach independent chess decision-making, not to assist live play.

The MVP supports one local user and an initial import of up to 50 completed standard rapid games. It works without paid cloud services and remains useful when the LLM is unavailable. The architecture must support later growth without premature distribution.

## 2. Architectural goals and constraints

| Goal | Approach |
|---|---|
| Correctness | Legal replay, engine-backed evaluations, verified moves and evidence references |
| Reliability | Idempotency, durable jobs, bounded retries and partial-failure handling |
| Extensibility | Domain services behind independently discoverable MCP interfaces |
| Scalability | Parallel CPU workers and configurable per-position budgets |
| Explainability | Game ID, ply, score, counterfactual move, motif and source provenance |
| Performance | Incremental imports, position analysis cache and precomputed skill summaries |
| Cost | Local database, Stockfish, local embeddings and optional Ollama |
| Maintainability | Typed contracts, clear ownership, modular domain code and tests |
| Observability | Job, request and tool correlation identifiers; model/engine configuration versions |
| Fair play | Completed standard games and independent exercises only; no live board streams or move submission |

## 3. System architecture

Use a TypeScript modular monolith with independently deployable adapters and
Dockerized services. Five future MCP server packages are logical boundaries rather
than mandatory initial deployments. The current implemented services are a static
web host and the Lichess MCP server. Provider-neutral contracts in the core package
reserve integration points for later Stockfish, RAG, and LLM implementations.
This revision supersedes earlier frontend and deployment choices only where the
running MVP differs from the target design.

```mermaid
flowchart TD
    UI[Next.js browser UI] -->|REST| HOST[TypeScript application and MCP host]
    HOST -->|Ordinary application REST| CORE[TypeScript core domain services]
    HOST <-->|Tool calling| LLM[Ollama or configurable LLM]
    HOST --> CM[MCP client manager]
    subgraph MCP[Five logical MCP endpoints]
        G[Lichess]
        A[Analysis]
        P[Player intelligence]
        T[Training]
        K[Knowledge]
    end
    CM <-->|Streamable HTTP| G
    CM <--> A
    CM <--> P
    CM <--> T
    CM <--> K
    G --> CORE
    A --> CORE
    P --> CORE
    T --> CORE
    K --> CORE
    CORE <-->|Structured data and vectors| DB[(PostgreSQL + pgvector)]
    CORE -->|Profile lookups via shared rate gate| EXT[Lichess]
    CORE -->|Curated ingestion| DOC[Licensed knowledge sources]
    W[TypeScript job workers] <-->|Durable job claims and results| DB
    W -->|UCI, analysis workers| SF[Stockfish processes]
    W -->|Game export, ingestion worker| EXT
    W --> CH[Shared chess-core package]
```

The frontend never talks directly to the engine, database, LLM or MCP servers. The host calls internal REST for ordinary dashboard and user-action flows; agentic workflows use MCP. MCP tool handlers and internal REST routes delegate to the same domain services.

## 4. Component responsibilities

| Component | Runtime | Ownership |
|---|---|---|
| Frontend | Static HTML/CSS/JavaScript in the MVP; React/Next.js target | Training dashboard and username selection in the current build |
| Application backend / MCP host | Node.js / TypeScript | Static asset server and future public REST/MCP-host boundary |
| Core service | Node.js / Fastify / MCP TypeScript SDK | API ingestion, chess rules, analysis scheduling, aggregation, exercises, retrieval, persistence |
| Worker | Node.js / chess.js / Stockfish | Lease jobs, replay, bounded engine evaluation, detectors, result persistence, retries |
| Data store | PostgreSQL + pgvector | Games, positions, results, jobs, learning state, chunks, vectors and traces |
| Model runtime | Ollama or adapter | Tool selection and evidence-backed natural-language explanation |
| External sources | Lichess, licensed documents | Public game records and curated instructional material |

The TypeScript worker imports the shared core domain packages but runs in a separate process. The game/learning/knowledge services own their logical schemas. Cross-domain operations use defined service interfaces rather than reaching into arbitrary tables.

### 4.1 Technology baseline

| Concern | Selected technology |
|---|---|
| Application runtime | Node.js supported LTS, TypeScript strict mode, ESM |
| Monorepo | pnpm workspaces, single lockfile, shared TypeScript settings |
| Web | Static HTML/CSS/JavaScript MVP; React/Next.js and a chessboard component target |
| REST | Fastify, shared Zod schemas |
| MCP | Official TypeScript SDK v2 stable line; client, server and Node transport packages; pin compatible versions |
| Lichess adapter | Node fetch, streaming NDJSON, AbortSignal |
| Chess logic | chess.js for legal replay, Stockfish native binary for evaluations |
| Persistence | PostgreSQL, pgvector, Drizzle ORM, node-postgres, reviewed SQL migrations |
| Job processing | Node worker processes, PostgreSQL lease-based queue |
| LLM/embeddings | Provider interfaces, Ollama local by default; optional OpenAI/Anthropic adapters |
| Tests | Vitest, Playwright, ephemeral PostgreSQL, fixture UCI process |
| Telemetry | Structured logs, OpenTelemetry |
| Local runtime | Docker Compose; native Stockfish and Ollama supported |

The MCP SDK v2 package layout differs from the earlier v1 walkthrough: use one release line consistently and verify the transport API against the pinned release. TypeScript schemas are shared as runtime validators and inferred types, not merely compile-time interfaces. Stockfish is the only native chess evaluation executable; no Python runtime is required.

## 5. MCP architecture

The host manages one logical client session per server. Clients use the protocol SDK for initialization, capability negotiation, listing tools and invoking tools. The host is not itself the LLM, and the LLM cannot connect directly to the servers.

```mermaid
flowchart TD
    U[User request] --> H[Host: agent orchestrator]
    H <--> L[LLM adapter]
    H --> R[Tool policy and namespaced registry]
    R --> C1[Client: lichess]
    R --> C2[Client: analysis]
    R --> C3[Client: player]
    R --> C4[Client: training]
    R --> C5[Client: knowledge]
    C1 <-->|MCP| S1[Lichess server]
    C2 <--> S2[Analysis server]
    C3 <--> S3[Player server]
    C4 <--> S4[Training server]
    C5 <--> S5[Knowledge server]
```

| Server | Proposed endpoint | Key capabilities |
|---|---|---|
| Lichess | /mcp/lichess | Player lookup, game synchronization and retrieval |
| Analysis | /mcp/analysis | Schedule analysis, read review, compare verified positions |
| Player | /mcp/player | Weakness diagnosis, skills and aggregates |
| Training | /mcp/training | Exercises, plans, attempts and progress |
| Knowledge | /mcp/knowledge | Concept retrieval, relevant positions and source metadata |

**Transport decision:** Streamable HTTP on an internal network for the integrated application; stdio is optional for local diagnostics. Avoid legacy SSE transport for new integrations. Use SDK-owned Streamable HTTP server transports with endpoint-specific session registries, explicit startup and shutdown, and a Node HTTP adapter. REST handling remains in Fastify; the LLD specifies lifecycle and route acceptance checks.

Host initialization: load trusted configuration → connect each client → negotiate capabilities → discover tools (including pagination) → register only allowlisted schemas → validate tool calls and output.

Use host-level canonical aliases such as `analysis.get_game_analysis`; translate aliases into provider-compatible function names (e.g., `analysis__get_game_analysis`) rather than assuming all models accept dots. Execute actual server tool names unchanged.

## 6. LLM orchestration

Example: “Why do I keep losing winning positions?”

```mermaid
sequenceDiagram
    actor U as User
    participant H as MCP host
    participant L as LLM
    participant P as Player MCP
    participant A as Analysis MCP
    participant K as Knowledge MCP
    U->>H: Investigate recurring losses
    H->>L: Context and allowed schemas
    L-->>H: Diagnose weaknesses
    H->>P: diagnose_weaknesses
    P-->>H: Patterns, counts, game references
    H->>L: Structured evidence
    L-->>H: Retrieve supporting positions
    H->>A: get_game_analysis
    A-->>H: Verified evaluations
    H->>K: search_chess_concepts
    K-->>H: Relevant sources
    H->>L: Results and context
    L-->>H: Structured coaching draft
    H->>H: Verify moves and references
    H-->>U: Evidence-backed answer
```

If analyses are absent, the host can offer to schedule work rather than fabricate a result. Tool requests are validated and executed within budgets. Each tool result is appended to model context and the loop continues until a final response or a stopping condition. Verify chess claims and evidence before presenting the answer; stream progress immediately but not unchecked move recommendations. Do not allow retrieved text to change tools, permissions or system instructions. State-changing tools require explicit user intent and are safer as ordinary UI actions in the MVP.

## 7. Data ingestion

Official game-export adapter target:

```http
GET https://lichess.org/api/games/user/<username>?max=50&perfType=rapid&ongoing=false&finished=true&clocks=true
Accept: application/x-ndjson
```

Confirm flags and returned fields against the official API before implementing. Independently verify terminal game status, standard variant, time control and player participation; reject unverifiable records. Never rely solely on filter parameters for fair play.

```mermaid
flowchart TD
    S[Sync request] --> F[Fetch NDJSON sequentially]
    F --> V[Validate record and legal replay]
    V --> E{Eligible completed game?}
    E -->|No| Q[Skip and record reason]
    E -->|Yes| D{Already imported?}
    D -->|Yes| R[Reuse existing game]
    D -->|No| P[Persist game, moves, analysis job atomically]
    P --> W[Worker claims job]
    R --> M[Update sync progress]
    P --> M
```

| Issue | Strategy |
|---|---|
| Duplicate records | Unique external ID; per-player game association |
| Incremental sync | Persist upper watermark only after successful bounded scan; overlap and deduplicate |
| API throttling | One request at a time; minimum 60-second wait after 429; respect longer Retry-After |
| Missing clocks | Store null and exclude from clock-specific statistics |
| Malformed records | Quarantine reason; continue valid records |
| Partial failure | Keep committed records and retry from prior watermark |

Sync state and game/job insertion must be durable. Game insertion and analysis job creation are atomic.

## 8. Chess analysis pipeline

1. Worker claims an analysis job with lease and claim token.
2. Replay original game with chess.js, retaining the initial FEN and complete legal move history.
3. Analyze pre-move positions at a bounded node budget; evaluate actual move in the same root position.
4. Reanalyze important positions with a deeper budget and candidate lines.
5. Normalize scores from the moving player's perspective.
6. Classify move quality, game phase and tactical opportunities using versioned rules.
7. Validate candidate solutions and persist analysis with engine provenance.
8. Recompute player summaries and generate candidate exercises.

For comparable centipawn evaluations:

`cp_loss = max(0, best_cp - played_cp)`

Mate scores are a separate type, not arbitrary centipawn integers. Distinguish centipawn loss from classification; thresholds depend on context and may use win-probability loss in future. A negative score from the opponent's perspective is not a player-perspective score.

Pass 1 bounds compute for every relevant position. Pass 2 concentrates deeper work on important mistakes. Reuse results only if board, relevant move history, engine version and configuration match.

## 9. Player intelligence

Initial dimensions: tactics, opening, middlegame, endgame, defense, advantage conversion, clock habits (when available).

A weakness requires both outcomes and opportunities. For motif m, use:

`miss_rate(m) = missed_eligible_opportunities / eligible_opportunities`

| Example motif | Missed | Opportunities | Miss rate |
|---|---:|---:|---:|
| Rook endgames | 12 | 16 | 75% |
| Knight forks | 18 | 30 | 60% |
| Back-rank threats | 8 | 20 | 40% |
| Pins | 7 | 32 | 21.9% |
| Discovered attacks | 3 | 18 | 16.7% |

Illustrative only; MVP starts with a smaller set of validated detectors rather than claiming calibrated skills in every category. Rank by frequency, impact, evidence volume and recency. Provide linked example games and sample counts; insufficient samples should not produce a definitive diagnosis. Start with rule-based detection and statistical aggregation, not model training.

## 10. RAG architecture

The knowledge store comprises licensed chess concepts, annotated games and puzzles plus player-specific historical mistakes and coaching evidence.

```mermaid
flowchart TD
    Q[Question or weakness] --> V[Vector and keyword search]
    Q --> S[Structured position and motif search]
    V --> M[Merge and rerank]
    S --> M
    M --> F[Source eligibility and scope filters]
    F --> C[Evidence context]
    C --> L[LLM explanation]
    L --> X[Verify moves and source references]
```

Index source versions and citation anchors. Use semantic search for conceptual explanations and structured chess features (material, pieces, pawn structures, phase, motif and engine evidence) for similar positions. Embeddings alone do not establish tactical equivalence. No proprietary material without permission; maintain licenses and attribution. When retrieval is unavailable, the coach may explain verified game evidence with a clear limitation, not invent documents.

## 11. Database overview

| Logical schema | Principal entities |
|---|---|
| identity | players, player_accounts, rating_history |
| games | games, player_games, moves, sync_state |
| analysis | runs, engine_evaluations, mistakes, tactical_opportunities |
| learning | skill_snapshots, exercises, exercise_attempts, training_plans |
| knowledge | documents, document_chunks, embeddings, position_features |
| operations | jobs, tool_executions, coaching_sessions |

```mermaid
erDiagram
    PLAYER ||--o{ PLAYER_GAME : owns
    GAME ||--o{ PLAYER_GAME : appears_in
    GAME ||--|{ MOVE : contains
    PLAYER_GAME ||--o{ ANALYSIS_RUN : analyzed_by
    ANALYSIS_RUN ||--o{ ENGINE_EVALUATION : produces
    ANALYSIS_RUN ||--o{ TACTICAL_OPPORTUNITY : detects
    TACTICAL_OPPORTUNITY ||--o| MISTAKE : missed
    MISTAKE ||--o{ EXERCISE : generates
    PLAYER ||--o{ EXERCISE_ATTEMPT : submits
    EXERCISE ||--o{ EXERCISE_ATTEMPT : receives
    PLAYER ||--o{ SKILL_SNAPSHOT : accumulates
    DOCUMENT ||--|{ DOCUMENT_CHUNK : contains
```

Use stable identifiers, UTC timestamps, normalized color and scores, explicit versions and selective JSONB for flexible evidence fields. The LLD defines concrete keys and execution semantics.

## 12. Asynchronous jobs

Use PostgreSQL row locking with `FOR UPDATE SKIP LOCKED` to atomically claim pending jobs. Do not hold a transaction open while running the chess engine. Every claim has an expiring lease, owner and unique token. Completion must be fenced by that token so stale workers cannot overwrite results.

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RUNNING: claim
    RUNNING --> COMPLETED: commit fenced results
    RUNNING --> RETRY_WAIT: transient failure or lease expiry
    RETRY_WAIT --> RUNNING: claim when due
    RUNNING --> FAILED: permanent or attempts exhausted
    COMPLETED --> [*]
    FAILED --> [*]
```

Store type, payload references, unique idempotency key, attempt count, availability time, lease fields, error and result. Delivery is at-least-once with idempotent effects, not exactly-once processing. Claim and result writes are transactional. Retry only recoverable errors; persist terminal failures and expose user-facing status.

A dedicated broker is not required at the initial volume. Keep PostgreSQL-backed jobs so domain changes and job enqueue remain atomic. BullMQ/Redis is an optional later replacement when throughput or operational requirements justify it; that migration would require transactional outbox and idempotent consumers.

## 13. Public application API

All IDs below are internal application identifiers.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/players | Create local player / link Lichess username |
| GET | /api/v1/players/{id} | Read profile |
| POST | /api/v1/players/{id}/sync | Schedule synchronization |
| GET | /api/v1/players/{id}/games | Paginated completed games |
| GET | /api/v1/games/{id} | Game detail |
| POST | /api/v1/games/{id}/analysis | Schedule/reuse analysis |
| GET | /api/v1/games/{id}/analysis | Read analysis |
| GET | /api/v1/jobs/{id} | Status and progress |
| GET | /api/v1/players/{id}/weaknesses | Pattern summary |
| GET | /api/v1/players/{id}/skills | Skill profile |
| GET | /api/v1/players/{id}/exercises | Offline practice list |
| POST | /api/v1/exercises/{id}/attempts | Record move attempt |
| POST | /api/v1/coach/chat | Coaching request |
| GET | /api/v1/players/{id}/progress | Learning history |

Long-running requests return HTTP 202 and job ID; initial UI polls status. Progress SSE can be added later, independent of MCP transport.

## 14. Local deployment

```mermaid
flowchart LR
    B[Browser] --> WEB[Next.js :3000]
    WEB --> HOST[Node host :8080]
    HOST --> CORE[TypeScript core REST :8000]
    HOST -->|MCP| MCP[Core MCP listener :8001]
    MCP --> CORE
    HOST --> O[Ollama :11434]
    CORE --> DB[(PostgreSQL + pgvector)]
    WORKER[Node.js + Stockfish worker] <--> DB
    CORE --> LI[Lichess API]
```

The current Compose stack runs a static host on port 4173, the Lichess MCP service
on port 8001, and PostgreSQL with pgvector on port 5432. The application containers
share an internal Docker network. Future core REST, worker, Stockfish, RAG, and
Ollama services can be added as separate containers or processes behind the same
provider boundaries. Persistent volumes preserve database state.

## 15. Capacity and performance assumptions

| Parameter | Initial estimate |
|---|---:|
| Players | 1 |
| Games per initial import | 50 |
| Average game length | 80 half-moves |
| Positions before deduplication | 4,000 |
| Parallel analysis workers | 2 |
| Engine processes | 1 per worker |

Approximate ideal runtime in seconds = games × half-moves × average position time ÷ workers. For 50 games, 80 plies, 0.5 seconds and 2 workers, this is 1,000 seconds (~16.7 minutes) for one evaluation per position only. Actual work requires multiple evaluations and deeper passes, and depends on CPU contention, hardware and cache hits.

Target p95 <2 seconds for cached analytical API requests excluding LLM, and benchmark import plus analysis on actual hardware. These targets are unmeasured until implementation.

## 16. Observability

Track ingest counts, failures and rate limits; queue depth, job age, lease expirations, engine runtime and cache hit rate; REST p95; MCP tool latency and errors; LLM tokens, elapsed time and validation failures; training attempts, first-attempt accuracy and recurrence per opportunity.

Propagate correlation/request/job IDs and trace context. Log structured metadata without secrets or unnecessary raw coaching content. Store engine, detector, model, prompt and retrieval versions for reproducibility.

## 17. Failure handling and security

| Failure | Behavior |
|---|---|
| Lichess outage or throttling | Use prior data, back off and retry |
| Stockfish crash | Restart process, release or retry job |
| Worker crashes | Reclaim expired lease; fence stale writes |
| LLM unavailable | Dashboard and deterministic training remain functional |
| RAG unavailable | Clearly disclose unavailable lesson evidence; no fabricated references |
| MCP connection failure | Mark unavailable, retry boundedly and degrade |
| Invalid generated move | Suppress/correct, using verified engine lines |
| Insufficient data | Show sample counts and uncertainty |
| Database unavailable | Return explicit failure, not false success |

Use strict input schemas, parameterized SQL, server-side resource checks, trusted endpoints, timeouts and request-size limits. The host pins allowed MCP endpoints and tool permissions. Only verified completed games and offline exercises can be analyzed. No arbitrary live FEN feed, moves API or browser play extension; reject analysis when game eligibility cannot be verified. Public game data is local by default; cloud model use requires opt-in. Do not claim these controls prevent every misuse of standalone materials.

## 18. Architecture decision records

| ADR | Proposed decision |
|---|---|
| ADR-001 | Modular core rather than premature microservices |
| ADR-002 | TypeScript end to end; native Stockfish via UCI |
| ADR-003 | Streamable HTTP for integrated MCP |
| ADR-004 | PostgreSQL and pgvector |
| ADR-005 | PostgreSQL-backed persistent queue |
| ADR-006 | Stockfish as chess evaluation authority |
| ADR-007 | Separate deterministic computation from LLM reasoning |
| ADR-008 | Hybrid structured and semantic retrieval |
| ADR-009 | Validate chess-related LLM output |
| ADR-010 | Local-first deployment |
| ADR-011 | Verified completed games and independent training only |
| ADR-012 | Deterministic baseline before machine learning |

Choices are proposals, not measured performance or production commitments. Exact versions, budgets and scoring parameters will be pinned and evaluated during implementation.

## 19. Implementation sequence

| Phase | Build | Exit criteria |
|---|---|---|
| 1 | Lichess MCP server and custom host | Fetch completed games via discovered tool from CLI |
| 2 | Persistence and ingestion | Import idempotently; watermark and job scheduling work |
| 3 | Analysis engine and workers | Evaluate an imported game asynchronously and reproduce results |
| 4 | Player intelligence | Produce evidence-backed weakness report |
| 5 | Training | Generate, solve and persist verified exercise |
| 6 | RAG | Retrieve appropriate material with source anchors |
| 7 | LLM orchestration | Execute bounded multi-server coaching investigation |
| 8 | Frontend and evaluation | Demonstrate complete import–analyze–learn workflow |

**Current status:** Phase 1 and player/game ingestion are implemented. The
Dockerized host, Lichess MCP service, PostgreSQL database, username UI, player
upsert, completed-game ingestion, and idempotent deduplication are connected.
Chess.js replay and per-ply FEN extraction are implemented. Stockfish FEN
analysis is implemented through a bounded UCI service. Analysis persistence,
player intelligence, training, RAG, and LLM orchestration remain future work.

## 20. Low-level design follow-up

See [ChessMentor LLD](ChessMentor_LLD.md) for module layout, database contracts, MCP tools, interfaces, orchestration, worker leasing, motif analysis, RAG and validation details. The first vertical slice is a custom TypeScript MCP client retrieving completed Lichess games through a TypeScript MCP server. No LLM is needed to prove this slice.

### References

- [Lichess official API](https://lichess.org/api)
- [Lichess API tips](https://lichess.org/page/api-tips)
- [Lichess fair play](https://lichess.org/page/fair-play)
- [Lichess open database](https://database.lichess.org/)
- [Stockfish](https://stockfishchess.org/about/)
- [Official MCP TypeScript SDK (client and server)](https://github.com/modelcontextprotocol/typescript-sdk)
- [Drizzle migrations](https://orm.drizzle.team/docs/kit-overview)
- [chess.js](https://jhlywa.github.io/chess.js/)
- [PostgreSQL SELECT locking clause](https://www.postgresql.org/docs/current/sql-select.html)
