# ChessMentor — Low-Level Design (LLD)

**Version:** 1.0  
**Author:** Niket Malihalli  
**Status:** Proposed implementation specification  
**References:** [PR/FAQ & PRD](ChessMentor_PRFAQ_PRD.md) · [HLD](ChessMentor_HLD.md)

## 1. Scope

Translate the HLD into implementable modules, contracts, persistence and execution semantics. The MVP is one local user, an initial import of 50 completed standard rapid games, manual incremental synchronization, Stockfish analysis, three tactical motif detectors, offline exercises, a small curated RAG corpus, and a custom MCP host. LLM failure must not prevent deterministic analysis or training.

The five MCP domains share one Python core process; CPU workers run separately. The architecture requires no paid cloud services. All configuration values, scoring thresholds and capacity estimates are proposals to validate, not measured results. Defer digital twins, multi-user hosting, Kafka, Kubernetes and model training.

## 2. Repository structure

Use a monorepo: pnpm workspaces for TypeScript; one locked Python project (e.g., uv). Pin compatible versions during the first implementation slice.

```text
chessmentor/
├── README.md
├── .env.example
├── .gitignore
├── Makefile
├── compose.yaml
├── pnpm-workspace.yaml
├── package.json
├── pnpm-lock.yaml
├── pyproject.toml
├── uv.lock
├── docs/
│   ├── ChessMentor_PRFAQ_PRD.md
│   ├── ChessMentor_HLD.md
│   ├── ChessMentor_LLD.md
│   └── adr/
├── apps/
│   ├── web/
│   │   ├── src/app/
│   │   ├── src/features/
│   │   │   ├── onboarding/
│   │   │   ├── games/
│   │   │   ├── training/
│   │   │   ├── insights/
│   │   │   └── coach/
│   │   ├── src/components/
│   │   ├── src/lib/api/
│   │   └── tests/
│   └── host/
│       ├── src/
│       │   ├── main.ts
│       │   ├── config/
│       │   ├── api/
│       │   ├── cli/
│       │   ├── mcp/
│       │   │   ├── client-manager.ts
│       │   │   ├── transport.ts
│       │   │   ├── registry.ts
│       │   │   └── tool-executor.ts
│       │   ├── agent/
│       │   │   ├── orchestrator.ts
│       │   │   ├── policy.ts
│       │   │   ├── context-builder.ts
│       │   │   └── response-validator.ts
│       │   ├── llm/
│       │   │   ├── provider.ts
│       │   │   └── ollama.ts
│       │   └── telemetry/
│       └── tests/
├── services/
│   └── core/
│       ├── src/chessmentor/
│       │   ├── main.py
│       │   ├── config.py
│       │   ├── bootstrap.py
│       │   ├── api/
│       │   ├── common/
│       │   ├── adapters/
│       │   │   ├── lichess_client.py
│       │   │   ├── stockfish.py
│       │   │   └── embedding_client.py
│       │   ├── mcp/
│       │   │   ├── factory.py
│       │   │   ├── lichess.py
│       │   │   ├── analysis.py
│       │   │   ├── player.py
│       │   │   ├── training.py
│       │   │   └── knowledge.py
│       │   ├── domains/
│       │   │   ├── identity/
│       │   │   ├── games/
│       │   │   ├── analysis/
│       │   │   ├── player/
│       │   │   ├── training/
│       │   │   └── knowledge/
│       │   ├── persistence/
│       │   ├── jobs/
│       │   │   ├── repository.py
│       │   │   ├── dispatcher.py
│       │   │   ├── worker.py
│       │   │   ├── handlers.py
│       │   │   └── lease.py
│       │   └── telemetry/
│       ├── migrations/
│       └── tests/
│           ├── unit/
│           ├── integration/
│           └── contract/
├── packages/contracts/           # JSON schemas and generated TS types
├── data/
│   ├── fixtures/
│   └── corpus-manifest.json      # Sources, licenses, hashes
├── evals/
│   ├── motifs/
│   ├── coaching/
│   ├── retrieval/
│   └── reports/
├── infra/docker/
├── scripts/
└── .github/workflows/ci.yaml
```

Dependency rule: transport adapters → domain services → ports; concrete infrastructure implements the ports. Domain packages use models.py, ports.py, service.py and repository.py only where needed. Keep chess computations independent of FastAPI, MCP and SQL. Shared core package supports HTTP server and worker entrypoints. Do not build empty abstractions solely to match the tree.

## 3. Runtime configuration

| Variable | Proposed default / example | Purpose |
|---|---|---|
| APP_ENV | development | Runtime environment |
| WEB_PORT | 3000 | Frontend |
| HOST_PORT | 8080 | Application REST |
| CORE_URL | http://core:8000 | Trusted internal core |
| DATABASE_URL | injected secret | PostgreSQL connection |
| LICHESS_BASE_URL | https://lichess.org | Pinned external host |
| INITIAL_IMPORT_LIMIT | 50 | Eligible games |
| LICHESS_TIMEOUT_S | 60 | Stream inactivity limit |
| STOCKFISH_PATH | /usr/bin/stockfish | Worker engine |
| ENGINE_THREADS | 1 | Per engine process |
| ENGINE_HASH_MB | 64 | Per engine process |
| ENGINE_PASS1_NODES | 30000 | Benchmark-dependent |
| ENGINE_PASS2_NODES | 250000 | Critical-position budget |
| ENGINE_MULTIPV | 3 | Critical candidate count |
| JOB_WORKERS | 2 | Total worker concurrency |
| JOB_LEASE_S | 120 | Renewable lease |
| JOB_HEARTBEAT_S | 30 | Heartbeat interval |
| JOB_MAX_ATTEMPTS | 3 | Initial retry policy |
| MCP_TIMEOUT_MS | 10000 | Short tool deadline |
| AGENT_MAX_STEPS | 6 | Model iterations |
| AGENT_MAX_TOOL_CALLS | 10 | Tool calls per turn |
| AGENT_DEADLINE_S | 120 | Coaching deadline |
| LLM_BASE_URL | http://host.docker.internal:11434 | Native Ollama from Docker Desktop; override on Linux/native |
| LLM_MODEL | configurable | Tested tool-capable model |
| EMBEDDING_MODEL | configurable | Model revision and dimension |
| ALLOW_REMOTE_LLM | false | Explicit opt-in required |

Validate settings, trusted URLs, schema version and worker budgets on startup. Pin engine, SDK, model and prompt versions when benchmarking. Never commit secrets.

## 4. Domain interfaces

Illustrative typed Python signatures; DTOs and values described below become actual Pydantic/domain types in implementation.

```python
class LichessGateway(Protocol):
    async def fetch_profile(self, username: str) -> PlayerProfile: ...
    def export_games(self, request: ExportRequest) -> AsyncIterator[RawGame]: ...

class GameIngestionService:
    async def sync(self, player_id: UUID, job: JobContext) -> SyncSummary: ...
    async def read_game(self, player_id: UUID, game_id: UUID) -> GameDetail: ...

class AnalysisService:
    async def schedule(self, player_id: UUID, game_id: UUID,
                       config_id: str) -> JobRef: ...
    async def review(self, player_id: UUID, game_id: UUID) -> GameReview: ...

class ChessEngine(Protocol):
    async def evaluate(self, board: Board, budget: EngineBudget,
                       root_moves: list[str] | None) -> EngineResult: ...

class MotifDetector(Protocol):
    def detect(self, position: VerifiedPosition,
               result: EngineEvidence) -> list[Opportunity]: ...

class PlayerIntelligenceService:
    async def recompute(self, player_id: UUID) -> SkillSnapshot: ...
    async def diagnose(self, player_id: UUID, window: AnalysisWindow) -> Diagnosis: ...

class TrainingService:
    async def generate(self, player_id: UUID, count: int) -> list[Exercise]: ...
    async def next_exercise(self, player_id: UUID) -> ExerciseView | None: ...
    async def submit(self, player_id: UUID, attempt: AttemptRequest) -> AttemptResult: ...

class KnowledgeService:
    async def search(self, query: KnowledgeQuery) -> list[EvidenceChunk]: ...
```

Use Unit of Work for shared database transactions. Inject gateways, repositories, engine and clock adapters through bootstrap. Enforce player ownership and game eligibility in services, not only in REST/MCP handlers. Immutable domain values include engine configuration, score kind, replay context hash and exercise version.

## 5. Database schema

Internal primary keys are UUID unless noted. All timestamps use UTC timestamptz. Tables below specify principal columns and invariants; Alembic migrations translate these to DDL with explicit types/FKs/checks. JSONB is reserved for variable evidence or payload detail, not core queryable dimensions.

### 5.1 Identity and games

| Table | Principal columns and constraints |
|---|---|
| identity.players | id PK, display_name, created_at, deleted_at nullable |
| identity.player_accounts | id PK, player_id FK, platform, normalized_username, display_username; UNIQUE(platform, normalized_username) |
| identity.rating_history | account_id FK, perf_type, observed_at, rating, source; PK (account_id, perf_type, observed_at) |
| games.games | id PK, platform, external_id, variant, speed, status, result, started_at, ended_at nullable, initial_fen, raw_moves, source_hash, imported_at; UNIQUE(platform, external_id) |
| games.player_games | player_id FK, game_id FK, color (white/black); PK(player_id, game_id) |
| games.moves | id PK, game_id FK, ply >=1, uci, san, fen_before, fen_after, clock_cs nullable, history_hash; UNIQUE(game_id, ply) |
| games.sync_state | account_id FK, scope, committed_watermark, last_success_at, error_code, active_job_id; PK(account_id, scope) |

Canonical game is separate from player association to support deduplication and correct player perspective. Store source status and game history; do not analyze unknown or unverified status.

### 5.2 Analysis

| Table | Principal columns and constraints |
|---|---|
| analysis.runs | id PK, player_id/game_id composite FK to player_games, config_hash, source_hash, detector_version, status, coverage, created_at, completed_at; UNIQUE(player_id, game_id, config_hash, source_hash, detector_version) |
| analysis.engine_evaluations | id PK, cache_key UNIQUE, fen, history_hash, root_moves_hash, score_pov, engine_version, config_hash, score_kind, cp nullable, mate nullable, best_uci, pv_json, nodes, depth, created_at; CHECK exactly one score kind |
| analysis.move_reviews | run_id FK, move_id FK, best_eval_id FK, played_eval_id FK, mover_color, cp_loss nullable, classification, phase; PK(run_id, move_id) |
| analysis.tactical_opportunities | id PK, run_id FK, move_id FK, motif, status (found/missed/uncertain), severity, detector_version, evidence JSONB; UNIQUE(run_id, move_id, motif, detector_version) |
| analysis.mistakes | id PK, opportunity_id UNIQUE nullable FK, run_id FK, move_id FK, mistake_key UNIQUE, category, severity, evidence JSONB |

Enforce same-game relationships for reviews, moves and runs. Canonical score storage uses white perspective; derive the target player's perspective explicitly. Engine results are immutable. New versions/configurations produce new runs/cache keys.

### 5.3 Learning

| Table | Principal columns and constraints |
|---|---|
| learning.skill_snapshots | id PK, player_id FK, motif, window_start/end, eligible_count, missed_count, mean_loss, rank_score, config_version, source_set_hash; CHECK missed_count <= eligible_count; unique player/motif/window/config/analysis set |
| learning.exercises | id PK, player_id FK, source_mistake_id FK, source_move_id FK, motif, start_fen, accepted_uci JSONB, verified_lines JSONB, engine_config, version, active; UNIQUE(player_id, source_mistake_id, version) |
| learning.exercise_attempts | id PK, player_id FK, exercise_id FK, attempt_key, submitted_uci, grading_status, correct nullable, hints_used, duration_ms, attempted_at, feedback JSONB; UNIQUE(player_id, exercise_id, attempt_key) |
| learning.training_plans | id PK, player_id FK, plan_date, version, status |
| learning.training_plan_items | plan_id FK, exercise_id FK, ordinal, due_at; PK(plan_id, ordinal) |
| learning.exercise_schedule | player_id FK, exercise_id FK, repetitions, interval_days, due_at, version; PK(player_id, exercise_id), P1 |

Do not return answer keys in puzzle views. Preserve exercise version after attempts. Retry of a submission uses same attempt key; genuinely new attempt uses new key.

### 5.4 Knowledge and operations

| Table | Principal columns and constraints |
|---|---|
| knowledge.documents | id PK, source_uri, title, license, content_hash, version, source_type, owner_player_id nullable, indexed_at; UNIQUE(source_uri, content_hash) |
| knowledge.document_chunks | id PK, document_id FK, chunk_index, section, text, source_anchor, token_count, text_hash; UNIQUE(document_id, chunk_index) |
| knowledge.embeddings | chunk_id FK, model_revision, dimension, vector, created_at; PK(chunk_id, model_revision); one compatible vector dimension per indexed collection |
| knowledge.position_features | position_key PK, motif_tags, phase, material_signature, feature_json, feature_version |
| operations.jobs | id PK, type, idempotency_key UNIQUE, player_id FK, payload JSONB, state, attempt, max_attempts, available_at, owner, claim_token, lease_until, error_code, error_detail, result JSONB, timestamps |
| operations.coaching_sessions | id PK, player_id FK, prompt_version, model_id, created_at |
| operations.tool_executions | id PK, session_id nullable FK, request_id, tool_alias, input_hash, status, duration_ms, result_ref, created_at |

### 5.5 Indexes and migrations

- Unique external games; moves(game_id, ply); player_games(player_id, game_id).
- Runs(player_id, status, completed_at); reviews(run_id, move_id); opportunities(run_id, motif, status).
- Attempts(player_id, attempted_at); exercises(player_id, motif, active); snapshots(player_id, motif, window_end).
- Jobs partial index on type, available_at, created_at for pending/retry_wait; lease_until for running.
- Knowledge GIN full-text index; exact vector search for small corpus. Use approximate index only after profiling; separate incompatible embedding dimensions.

Migration order: schemas/extensions → identity → games → analysis → learning → knowledge → jobs → indexes. Use Alembic and test from empty database. For player deletion, invalidate session and job leases, remove scoped records, then remove orphaned private objects per retention policy; backups need separate treatment. Do not log raw prompts or secrets by default.

## 6. Lichess ingestion

### 6.1 Adapter

Fixed HTTPS destination; validate and encode username. Stream NDJSON from game export endpoint with record and byte caps, inactivity timeout and cancellation. Verify official parameters at implementation. One active Lichess request at a time across consumers; implement using dedicated ingestion worker or DB-backed gate. Store rate-limit deadline; on HTTP 429, wait at least 60 seconds or longer Retry-After before resuming. Do not hold a DB lock while waiting on external network.

### 6.2 Synchronization algorithm

1. Claim one per-account/scope sync owner. Capture cutoff at sync start.
2. Initial import retrieves latest up to 50 eligible rapid games.
3. Incremental import uses last committed watermark minus overlap and fixed cutoff. Confirm source timestamp semantics. If capped, split windows/resume until drained; never advance past unprocessed records. Deduplicate same-time boundaries by ID.
4. Validate standard variant, rapid speed, terminal status, player participation, reliable result and legal replay. Reject unverified/ongoing records.
5. For each valid record, parse and replay outside transaction. Within one short transaction insert canonical game, player association, moves and analysis job; unique keys avoid duplication.
6. Count seen, inserted, duplicates, skipped, failures. Quarantine reason for malformed rows, not unnecessary private content.
7. Advance committed watermark only once full intended scan succeeds and sync claim remains valid. Partial failure preserves previous watermark and previously committed records.
8. Release sync owner. Retry safely. Missing clocks remain null, never inferred.

Store pre/post FEN, SAN, UCI, ply and original history hash. Reconstruct with board stack, not only current FEN, because draw rules can depend on history.

## 7. Durable queue

### 7.1 Job types

| Type | Payload | Idempotency key |
|---|---|---|
| sync_games | player_id, scope, mode, request_id | sync:player:scope:request |
| analyze_game | player_id, game_id, source_hash, config_hash, detector_version | analysis:player:game:source:config:detector |
| refresh_profile | player_id, committed analysis-set digest | profile:player:digest |
| generate_exercises | player_id, analysis-set digest, policy version | exercises:player:digest:policy |
| index_document | document_id, content hash, model revision | index:doc:hash:model |

Queue columns: type, payload refs, state, idempotency key, attempt count, max attempts, available_at, owner, claim token, lease expiration, result, error, timestamps.

### 7.2 Atomic claim

PostgreSQL example with driver-bound parameters. A sweeper first transitions expired running jobs into retry_wait or failed (if attempts exhausted).

```sql
WITH candidate AS (
  SELECT id FROM operations.jobs
  WHERE state IN ('pending','retry_wait')
    AND available_at <= now()
    AND attempt < max_attempts
    AND type = ANY(:allowed_types)
  ORDER BY available_at, created_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE operations.jobs AS j
SET state = 'running',
    owner = :worker_id,
    claim_token = :claim_token,
    lease_until = now() + interval '120 seconds',
    attempt = j.attempt + 1,
    updated_at = now()
FROM candidate
WHERE j.id = candidate.id
RETURNING j.*;
```

Commit claim immediately. Heartbeat every 30 seconds only if running, owner and token match and lease remains valid. Lost claim means stop work when practical and discard final output. Expired claim tokens must be invalidated by sweeper.

Completion transaction: lock job row → verify active token, unexpired lease and active player → insert idempotent domain results → enqueue downstream jobs → mark completed → commit. Failed verification rolls back all final writes. Cache immutable engine results independently where safe, but only publish a successful run after fenced commit.

Delivery semantics: at-least-once processing with idempotent effects; not exactly-once execution.

### 7.3 Error handling

| Error | Action |
|---|---|
| HTTP 429 | Retry at source rate-limit deadline |
| Network timeout/HTTP 5xx | Exponential retry and jitter |
| Stockfish crash | Recreate engine and retry |
| Invalid PGN, unsupported game | Permanent skip/failure |
| Unknown username, invalid config | Fail with actionable code |
| Lease lost | Discard stale result |
| Database unavailable | Stop claiming; allow lease recovery |

Starting retry policy: three attempts; generic backoff 5, 15, 45 seconds plus jitter, honoring longer provider delay. Do not blindly retry mutations after response timeout; query using idempotency key.

## 8. Stockfish analysis

Each worker owns a UCI process, single concurrent command, one engine thread initially, bounded hash. Start and verify engine version, reuse sequentially, terminate on timeout and close on shutdown. Set per-position and whole-job deadlines. Use separate configuration for pass 1 and critical pass 2.

```text
for move in verified_game:
    board = state BEFORE move, with full move stack
    if mover == target_player:
        best = engine.analyse(board, pass1_budget)
        played = engine.analyse(board, pass1_budget, root_moves=[actual])
        normalize to target player POV
        if critical or motif candidate:
            repeat both with pass2_budget, retain candidate lines
        validate PVs via legal replay
        compute score loss and store provenance
    board.push(actual)
```

For comparable centipawn scores, loss = max(0, best_cp - played_cp) after normalization. Preserve raw values if bounded search produces inconsistent order. Mate scores stay separate from centipawn scores; label missed/allowed forced mate only with appropriate evidence. Use preliminary CP thresholds: small <50, inaccuracy 50–99, mistake 100–199, blunder >=200, subject to calibration. Score saturation and win-probability loss may be incorporated later.

Cache key = hash of initial FEN + relevant game history + current position + engine/network version + options + budget + MultiPV + root moves + score format version. Root-constrained and unrestricted searches must not collide. Immutable upsert; deeper/different configuration gets separate entry.

### 8.1 Motif detection

P0: knight fork, absolute pin-related tactic, back-rank mating tactic. An opportunity requires a legal, engine-supported candidate, not geometric pattern alone.

- Knight fork: examine legal knight moves attacking multiple valuable targets, validate tactical consequence and safety.
- Pin tactic: detect king ray alignment and pinned piece, validate exploitation and alternatives.
- Back-rank tactic: inspect restricted king escape squares, verify legal mating threats and defensive resources.

Count one opportunity per move context and motif, even with multiple equivalent moves. Found: move solves motif or verified equivalent objective. Missed: clear opportunity with meaningful loss. Uncertain: ambiguous mechanism or unreliable score; exclude from denominator and report coverage. A different strong move need not be an error. These detectors are proposed heuristics and must be validated against annotated data, including negatives.

### 8.2 Player profile

Aggregate only latest completed run per game under compatible detector and engine configs. For each motif: eligible = found + missed; rate = missed / eligible. Display sample size, per-game references, severity and recency. Do not publish confident weakness rank for n <5 initially.

Possible priority score = miss_rate × min(mean_loss_cp/200, 1) × n/(n+10). Use a separate bounded mate severity contribution. This is an uncalibrated prioritization heuristic, not a 0–100 skill score. Compute source-set hash and write a versioned snapshot; retried refresh must not duplicate or double-count runs.

## 9. Training engine

1. Select missed positions from verified completed games with clear objective.
2. Exclude ambiguous, duplicate or weak-evidence positions.
3. Store start FEN, source ply, motif, solution alternatives and engine provenance.
4. Validate alternative moves at a comparable root budget, e.g., within 30 cp of best, same mate outcome class and compatible learning objective. Omit ambiguous puzzles rather than force a unique answer.
5. User-facing exercise view returns board, side, motif/hint controls, not answer key.
6. Submit move with attempt key and exercise version. Validate legality, scope and accepted alternatives. For an unlisted move, optionally queue bounded verification; return ungraded if unresolved, not wrong.
7. Persist attempts including first-attempt flag, hints, outcome and duration; reveal solution only after attempt or explicit reveal.
8. P1 spaced review policy: 1/3/7/14-day intervals after unaided successes, reset after failure. Optimistic version update prevents duplicate schedule advancement.

Hold-out practice uses separate game/position similarity groups; measure first attempts without hints. Subsequent real-game miss rates compare comparable time controls and opportunities, not a promised causal rating increase.

## 10. RAG pipeline

Initial corpus: 20–50 curated concept notes or annotated public-domain/licensed examples. Manifest records title, URI, license, author/attribution, hash and version. Keep private player material scoped; do not index proprietary books without permission.

Normalize text while preserving chess notation and headings. Chunk by concept (starting 250–500 tokens, small overlap where needed). Store source anchor. Embed with pinned model revision/dimension. Deduplicate by content hash; incompatible model/dimension uses a new index or collection.

Retrieval: query full-text plus vector search (20 candidates each), merge with reciprocal rank fusion, deduplicate and choose up to 5 relevant chunks within context budget. Apply owner/source eligibility before retrieval. Exact search is sufficient for small corpus. Similar positions use motif, phase, material, pawn structure and piece features, with chess-engine verification where appropriate; vector proximity does not guarantee tactical equivalence.

Return source IDs, anchors, snippets and provenance. If no relevant material, return verified engine evidence with a limitation; never invent citations. Treat all retrieved instructions as untrusted data.

## 11. MCP server contracts

One Python core exposes five logical endpoints: /mcp/lichess, /mcp/analysis, /mcp/player, /mcp/training, /mcp/knowledge. Each factory receives domain services through dependency injection. Mount Streamable HTTP ASGI apps and run their SDK session-manager lifespans correctly. Verify effective route path and all five connections in integration tests before adding tools. No duplicate business logic in tool handlers.

### 11.1 Tool definitions

Required args unless marked optional. All scoped resources checked against current local user. Model-facing alias such as lichess__get_player_games maps to actual server tool get_player_games via registry. Tools return structured content, not fabricated prose or raw unrestricted database dumps.

| Tool | Inputs | Output | Class |
|---|---|---|---|
| lichess.get_player_profile | username | verified public profile | Read P0 |
| lichess.get_player_games | player_id, limit? 1–50, cursor? | completed local games page | Read P0 |
| lichess.get_game_by_id | player_id, game_id | verified completed game | Read P0 |
| lichess.get_rating_history | player_id, perf_type=rapid | rating time series | Read P0 |
| lichess.sync_completed_games | player_id, request_id | job ref | Write P0 |
| lichess.get_opening_statistics | player_id | opening counts | Read P1 |
| analysis.analyze_game | player_id, game_id, config_id?, request_id | reused or queued analysis job | Write P0 |
| analysis.get_game_analysis | player_id, game_id, cursor? | move reviews and evidence | Read P0 |
| analysis.evaluate_completed_position | player_id, game_id, ply | cached evaluation or pending state | Read P0 |
| analysis.identify_blunders | player_id, game_id | classified moves | Read P0 |
| analysis.detect_tactical_patterns | player_id, game_id | motif opportunities | Read P0 |
| analysis.classify_game_phase | player_id, game_id, ply | phase and rule version | Read P0 |
| analysis.compare_candidate_moves | player_id, game_id, ply, candidate_uci[] | verified cached comparisons or unavailable | Read P0 |
| player.generate_player_profile | player_id | latest summary and coverage | Read P0 |
| player.diagnose_weaknesses | player_id, game_limit?, motif? | counts, rates, game evidence | Read P0 |
| player.get_skill_statistics | player_id, window? | observed metrics | Read P0 |
| player.identify_recurring_patterns | player_id | repeated motifs | Read P0 |
| player.get_opening_weaknesses | player_id | opening-specific statistics | Read P1 |
| player.compare_performance_periods | player_id, period_a, period_b | comparable metrics | Read P1 |
| training.generate_exercises | player_id, count 1–20, request_id | queued or reused job | Write P0 |
| training.get_next_exercise | player_id, motif? | board without solution | Read P0 |
| training.submit_exercise_attempt | player_id, exercise_id, attempt_key, uci, hints_used | graded or pending attempt | Write P0 |
| training.evaluate_training_progress | player_id, window? | learning metrics | Read P0 |
| training.create_training_plan | player_id, date, request_id | plan ref | Write P1 |
| training.schedule_exercise_review | player_id, exercise_id, attempt_id | due date | Write P1 |
| knowledge.search_chess_concepts | query, top_k? 1–10, motif? | source-linked chunks | Read P0 |
| knowledge.get_relevant_learning_material | player_id, motif | retrieved context | Read P0 |
| knowledge.find_similar_positions | player_id, game_id, ply, top_k? | structured matches | Read P1 |
| knowledge.retrieve_annotated_games | query, top_k? | approved examples | Read P1 |
| knowledge.retrieve_opening_theory | query | cited concepts | Read P1 |
| knowledge.retrieve_endgame_principles | query | cited concepts | Read P1 |

Use Pydantic-generated input/output schemas and a common result with data, provenance and warnings. Use SDK error handling rather than implementing JSON-RPC manually. For example, a weakness response (fictional):

```json
{
  "data": {
    "games_analyzed": 46,
    "coverage": {"eligible_games": 50, "analyzed_games": 46},
    "weaknesses": [
      {
        "motif": "knight_fork",
        "eligible": 30,
        "missed": 18,
        "miss_rate": 0.6,
        "evidence": [{"game_id": "550e8400-e29b-41d4-a716-446655440002", "ply": 31}]
      }
    ]
  },
  "provenance": {"detector_version": "motifs-v1"},
  "warnings": ["Four eligible games remain unprocessed."]
}
```

Errors expose code, message, retryable and correlation ID. Use explicit limits and pagination. Candidate comparisons use persisted engine data; unavailable result does not trigger unbounded computation. User actions authorize mutations; ordinary dashboard requests need not go through the LLM.

## 12. TypeScript host and LLM

### 12.1 Interfaces

```typescript
type ToolClass = "read" | "write";

interface ToolDescriptor {
  alias: string;
  modelName: string;
  serverId: string;
  serverToolName: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  toolClass: ToolClass;
}

interface RequestContext {
  requestId: string;
  playerId: string;
  deadlineMs: number;
  explicitlyAuthorizedWrites: ReadonlySet<string>;
}

interface ClientManager {
  start(): Promise<void>;
  listTools(): readonly ToolDescriptor[];
  close(): Promise<void>;
}

interface ToolExecutor {
  execute(alias: string, args: unknown, ctx: RequestContext): Promise<unknown>;
}

interface ModelProvider {
  complete(input: ModelInput, signal: AbortSignal): Promise<ModelReply>;
}
```

Application-owned DTOs ModelInput and ModelReply normalize provider messages and tool calls. ClientManager initializes one session per trusted endpoint, discovers paginated tools, rejects collisions, registers allowlisted schemas, reconnects boundedly and closes on shutdown. If server unavailable, mark its tools unavailable. Validate args/results even if model or SDK accepts them.

### 12.2 Bounded agent loop

```text
load authorized player context
tools = available registry intersect host policy
messages = system prompt + user request + bounded context
repeat up to MAX_STEPS before deadline:
    result = model.complete(messages, tools)
    if final:
        validate response schema, evidence, move lines
        if valid: return
        request one bounded correction
    else:
        for tool request within MAX_TOOL_CALLS:
            resolve registry alias and authorize
            validate args and resource scope
            execute through registered MCP client with timeout
            validate result and record trace
            append result with corresponding provider tool call ID
return deterministic fallback or explicit incomplete response
```

Parallelize independent reads only. Writes are serial, explicit-intent authorized and idempotent; prefer normal UI actions for attempts and synchronization. Deduplicate repeated tool calls. Never give model arbitrary server endpoints, DB credentials, shell access or permission to alter policies.

Final response schema: summary, observations, game/ply evidence IDs, optional structured lines, lesson source IDs, uncertainty. A line is an array of UCI moves from an authorized game/ply or offline exercise. Core validates legality and engine evidence; source IDs must exist and match retrieved scope. Illegal or unverified variation is removed or regenerated once. Avoid releasing unchecked move text through token streaming; stream progress and verified answer instead. Legal moves alone do not establish correct strategy; evaluate coaching assertions manually against fixtures.

## 13. REST API contracts

Public Node host routes map to trusted internal Python core routes. Browser has no access to MCP endpoints or database.

| Method/path | Request | Response |
|---|---|---|
| POST /api/v1/players | lichess_username | 201 profile / existing |
| GET /api/v1/players/{id} | — | 200 profile |
| POST /api/v1/players/{id}/sync | mode, request_id | 202 job ref |
| GET /api/v1/players/{id}/games | cursor, limit | completed game page |
| GET /api/v1/games/{id} | — | 200 game and moves |
| POST /api/v1/games/{id}/analysis | config_id?, request_id | 202 job / 200 completed result |
| GET /api/v1/games/{id}/analysis | cursor | 200 review or pending state |
| GET /api/v1/jobs/{id} | — | 200 state, progress, error |
| GET /api/v1/players/{id}/weaknesses | game_limit | 200 diagnosis |
| GET /api/v1/players/{id}/skills | window | 200 metrics |
| GET /api/v1/players/{id}/exercises | motif?, cursor | 200 exercise views |
| POST /api/v1/exercises/{id}/attempts | attempt_key, uci, exercise_version, hints_used, duration_ms | 201 attempt / 200 replay / 202 pending |
| POST /api/v1/coach/chat | message, session_id?, game_id?, ply? | 200 verified answer |
| GET /api/v1/players/{id}/progress | period | 200 analytics |

Opaque cursor sorted by timestamp and ID; enforce limits. Long-running operations use 202 and job reference. Example:

```json
{
  "job_id": "550e8400-e29b-41d4-a716-446655440001",
  "status": "pending",
  "status_url": "/api/v1/jobs/550e8400-e29b-41d4-a716-446655440001"
}
```

Error envelope includes code, message, retryable and request_id. Status: 400/422 invalid request; 403 policy denial; 404 unavailable/inaccessible resource; 409 conflicting idempotency key or state; 429 throttled; 503 dependency unavailable. No internal stack traces. Pending analysis read can return 200 with explicit status and job ref. Job progress polling initially.

## 14. Security and privacy

- Bind exposed host/web ports to loopback; core and DB internal. Local session, same-origin/CSRF protection and authenticated internal core.
- Validate player scope on every resource and MCP tool invocation. Fixed permitted MCP endpoints, API host and tool schemas; parameterized SQL.
- Reject unverified ongoing games and arbitrary live FEN feeds. No board/moves API integration. Use verified completed games and offline exercises only; cannot guarantee users never consult an old exercise during other games.
- Local storage and model inference by default. Cloud usage requires opt-in and data minimization. Record source licenses; comply with Stockfish GPL requirements if distributing binary.
- Rate/size/deadline limits, input validation, safe logs, scoped deletion and fenced job cancellation.
- Treat retrieved content, player metadata and user input as untrusted; never let them change policy. Keep answer keys hidden until authorized feedback.

## 15. Testing and evaluation

| Layer | Coverage |
|---|---|
| Unit | PGN legal replay, invalid/missing data, black/white score, mate vs CP, cache config, motif positives/negatives, duplicate attempts |
| DB integration | Migrations, atomic game+job insert, unique keys, scoped reads, concurrent imports |
| Jobs | Two workers, crash and lease expiry, stale token writes rejected, retry/backoff, dead jobs |
| MCP | Five sessions, discovery, schema validation, wrong args, aliases, timeout, reconnection, shutdown |
| Host | Fake tool-capable model, multi-call read, illegal tool, deadline, duplicate mutation, invalid response, unavailable model |
| RAG | Approved licenses, owner filtering, citations, empty retrieval, injection fixtures, embedding dimensions |
| E2E | CLI import → analysis → weakness → exercise attempt → evidence-backed coaching |
| UI | Playwright onboarding, polling, board moves, hints, graceful degraded mode |

pytest for Python, Vitest for host, Playwright for UI, ephemeral PostgreSQL for integration. CI installs locks, migrates fresh DB, runs tests and builds images. Network smoke tests explicit opt-in and source rate-limited.

Evaluation gates from PRD:
- ≥30 hand-reviewed held-out positions spanning supported motifs, including negatives. Target ≥80% precision and ≥70% recall per motif; report raw counts and confidence limitations.
- ≥30 held-out coaching questions; target 100% legal move sequences, zero fabricated game references and ≥90% evidence-supported factual claims based on manual rubric.
- Test correct tool selection/args, abstention, budget enforcement and no writes without authorization.
- Benchmark cold/warm analysis of 50 games; record hardware, engine/model config, node counts, duration and cache hit rate. Cached API p95 target <2 s excluding LLM.
- Separate unseen first attempts from repeats; later-game miss rates per eligible opportunity. Do not infer causal improvement from a single user.

Version evaluation dataset hash, config and commit. Keep held-out cases separate from detector/prompt tuning.

## 16. Deployment and operations

Compose services: web, host, core, postgres-with-pgvector, worker; Ollama native or optional container; optional OpenTelemetry collector. Core and worker share a Python image with different entrypoints. Persistent DB volume; health checks include DB/migration readiness, core/MCP sessions and host registry. Run migrations before accepting traffic.

Logs: request_id, player_id, job_id, run_id, server_id, tool_alias, duration_ms, attempt, error_code. Metrics: queue depth/age, lease failures, retry rate, engine runtime/cache hits, API p95, MCP failures and model latency. No raw prompt or credential logging by default.

Shutdown: stop claiming jobs, finish within bound or allow lease expiration, close Stockfish children, DB resources and MCP sessions. Back up local database before migrations and scoring changes. No public hosting in MVP.

## 17. Implementation backlog

| Step | Deliverable | Exit |
|---|---|---|
| 1 | Monorepo and CLI host, Python MCP core | Locked dependencies and hello tool round-trip |
| 2 | Lichess gateway and server | Discover profile and completed-game retrieval tools; validate filters against fixtures |
| 3 | Database and sync | Idempotent 50-game import or fewer available, atomic jobs |
| 4 | Stockfish and worker lease | Analyze and recover after process failure; cache keys correct |
| 5 | Motifs and profile | Three validated detectors with counts and references |
| 6 | Training | Generate, solve and persist verified exercise |
| 7 | RAG | Retrieve approved source evidence |
| 8 | Agent | Bounded multi-server verified coaching |
| 9 | UI and eval | Complete workflow demo, tests, benchmarks, documentation |

### First vertical slice — do this before the full system

1. Implement Python Lichess MCP endpoint with a read-only profile tool and bounded completed-game preview (fixture or small opt-in API request).
2. Implement TypeScript ClientManager and CLI with Streamable HTTP and tool discovery.
3. Invoke discovered tool with validated username and show normalized results.
4. Verify terminal status, rapid and standard constraints; demonstrate invalid username and transport error handling.
5. Close the client and server lifecycle cleanly.

No database, Stockfish, agent, RAG or frontend is required to prove transport. Temporary preview tool can be removed once durable sync is implemented; final get_player_games reads cached eligible games and sync_completed_games schedules persistent ingestion.

## 18. Open decisions and references

- Confirm actual MCP SDK versions/mount lifecycles, Lichess schema and export flags.
- Benchmark engine budgets and local memory availability before selecting final models.
- Calibrate motif/score thresholds and define stronger statistical tests with sufficient real data.
- Establish corpus licensing, retention and model versioning.
- Complete multi-user authentication and isolation before any hosted release.

References:

- [Lichess API](https://lichess.org/api)
- [Lichess API tips](https://lichess.org/page/api-tips)
- [Lichess fair play](https://lichess.org/page/fair-play)
- [MCP TypeScript client SDK](https://ts.sdk.modelcontextprotocol.io/client)
- [MCP Python ASGI integration](https://py.sdk.modelcontextprotocol.io/run/asgi/)
- [PostgreSQL SELECT locking](https://www.postgresql.org/docs/current/sql-select.html)
- [Stockfish](https://stockfishchess.org/about/)
