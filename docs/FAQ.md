# ChessMentor — PR/FAQ & Product Requirements Document

**Version:** 1.0  
**Author:** Niket Malihalli  
**Status:** Revised / In progress
**Product type:** AI-powered personalized chess training platform

---

# Part I — Press Release (Working Backwards)

## Introducing ChessMentor: An AI chess coach that learns from every game you play

### Current implementation status

The repository has an initial Dockerized MVP shell:

- Implemented: static training dashboard, Docker host, Lichess MCP tools,
  PostgreSQL with pgvector, Docker networking, provider-neutral core contracts,
  username entry, game synchronization, and idempotent player/game ingestion
- Implemented: chess.js replay, SAN/UCI normalization, and per-ply FEN extraction
- Implemented: Dockerized Stockfish FEN analysis with bounded depth
- Implemented: bounded first-20-ply game analysis with persisted scores and principal variations
- Implemented: move classification from centipawn loss
- Implemented: bounded asynchronous Stockfish analysis jobs with status polling
- Implemented: evidence-backed opening/middlegame/endgame weakness aggregation
- Implemented: generated exercises and persisted attempt validation
- Planned: full-game asynchronous analysis, weakness detection, training exercises, RAG,
  and LLM coaching

This status describes the working vertical slice. The product requirements below
remain the target for subsequent phases.

ChessMentor is a personalized chess training platform that helps players improve by analyzing their completed games, understanding recurring weaknesses and creating adaptive training programs tailored to their individual playing styles.

Chess players today have access to powerful chess engines, extensive learning materials and millions of practice puzzles. However, determining what to study, understanding why mistakes repeatedly occur and measuring improvement remain challenging.

Traditional chess engines identify inaccuracies and recommend stronger moves, but players must often interpret these results and construct their own learning strategies.

ChessMentor addresses this problem by transforming a player's game history into a continuous learning experience.

Users simply provide their Lichess username. ChessMentor imports their completed games, analyzes positions using Stockfish, identifies recurring tactical and strategic weaknesses, and constructs a personalized player profile.

Using an AI-powered coaching assistant, players can investigate their mistakes, understand alternative moves, solve exercises generated from their previous games and receive training recommendations backed by chess-engine analysis and relevant instructional material.

As users complete training sessions and play additional games, ChessMentor evaluates their progress and adapts future recommendations.

The platform combines traditional chess engines, machine learning, retrieval-augmented generation (RAG) and the Model Context Protocol (MCP) to deliver an explainable, evidence-based coaching experience.

**ChessMentor's objective is not to tell players which move to make, but to teach them how to find better moves independently.**

---

# Part II — Frequently Asked Questions

## 1. Who is the target customer?

- Recreational chess players.
- Beginner and intermediate players.
- Players rated approximately 1000–1800.
- Chess enthusiasts who cannot regularly access professional coaching.
- Competitive players interested in structured self-improvement.
- Chess coaches seeking assistance with student game analysis.

## 2. What customer problem are we solving?

- Players do not know which skills require the most improvement.
- They repeatedly make similar mistakes without recognizing patterns.
- Chess-engine evaluations can be difficult to interpret.
- Generic puzzles do not always address individual weaknesses.
- Players lack a structured learning curriculum.
- They cannot easily measure improvement in individual chess skills.

ChessMentor consolidates these activities into a personalized learning system.

## 3. What is the primary value proposition?

Transform historical chess games into an actionable, adaptive and measurable learning program.

## 4. How is this different from Stockfish?

| Stockfish | ChessMentor |
|---|---|
| Evaluates positions | Evaluates player performance across games |
| Identifies stronger moves | Identifies recurring weaknesses |
| Provides numerical evaluations | Provides educational explanations |
| Stateless analysis | Persistent learning history |
| Position-level intelligence | Player-level intelligence |
| Chess calculation engine | Personalized coaching system |

Stockfish remains the authoritative calculation engine within ChessMentor.

## 5. How is this different from ChatGPT?

ChessMentor maintains persistent player profiles, structured game history, engine-generated evaluations, verified chess moves, personalized exercise libraries, historical training performance and adaptive learning schedules.

The LLM is responsible for orchestration, explanation and conversational interaction, while specialized software components perform chess analysis and calculate metrics.

## 6. Are competing products available?

Yes. Aimchess, Chessdock, MentoChess and Chessdrive offer overlapping functionality.

ChessMentor's proposed focus is a transparent, extensible, MCP-native architecture with rigorous evaluation of whether learned concepts transfer to unfamiliar positions and subsequent games.

Market uniqueness is not an initial project requirement.

## 7. Does ChessMentor require paid services?

No paid cloud services are required for initial development. The system can operate locally using public data, Stockfish, PostgreSQL, open-source embeddings and a local LLM through Ollama. Existing hardware and electricity costs are excluded.

## 8. Can users receive advice during live games?

No. ChessMentor is designed exclusively for completed-game analysis and independent training. It must respect [Lichess fair-play policies](https://lichess.org/page/fair-play).

---

# Part III — Product Requirements Document (PRD)

## 1. Product vision

Build an intelligent, adaptive chess learning platform that continuously improves its understanding of a player's abilities through historical game analysis, training interactions and measurable performance feedback.

## 2. Product objectives

1. Automatically collect and process chess game data.
2. Discover recurring tactical and strategic mistakes.
3. Generate explainable chess analysis.
4. Develop persistent player skill profiles.
5. Construct personalized training programs.
6. Measure learning effectiveness.
7. Expose reusable chess intelligence services through MCP.
8. Minimize hallucinations through deterministic verification.

## 3. Product principles

- **Engine-grounded intelligence:** All chess evaluations and recommended moves must be derived from or verified against a chess engine.
- **Personalization:** Recommendations reflect the individual player's demonstrated abilities rather than generic advice.
- **Explainability:** Users should understand the evidence behind every significant coaching recommendation.
- **Continuous learning:** Training recommendations evolve with subsequent games and practice performance.
- **Local-first development:** The initial system operates without paid cloud infrastructure.
- **Modular architecture:** Core capabilities remain independently testable and reusable.

---

# Part IV — Customer Experience

1. **Player onboarding:** Enter a Lichess username and select games for analysis.
2. **Game ingestion:** Download, parse, validate and store completed games.
3. **Chess analysis:** Evaluate moves and discover critical positions using Stockfish.
4. **Player profiling:** Aggregate engine evaluations and identify recurring weaknesses.
5. **Personalized training:** Generate exercises, educational explanations and study recommendations.
6. **Practice and coaching:** Interact with an AI coach, solve exercises and revisit mistakes.
7. **Progress evaluation:** Analyze subsequent games, measure learning outcomes and update the player profile.

---

# Part V — Functional Requirements

Priority definitions:

- **P0:** Required for MVP.
- **P1:** Advanced functionality.
- **P2:** Future enhancements.

## 1. Player management

| ID | Requirement | Priority |
|---|---|---|
| FR-001 | Import player profiles from Lichess | P0 |
| FR-002 | Maintain persistent player profiles | P0 |
| FR-003 | Retrieve rating and rating history | P0 |
| FR-004 | Support multiple time controls | P1 |
| FR-005 | Support multiple chess platforms | P2 |
| FR-006 | Allow users to define learning objectives | P1 |

## 2. Game ingestion

| ID | Requirement | Priority |
|---|---|---|
| FR-007 | Retrieve completed games using the Lichess API | P0 |
| FR-008 | Parse PGN and reconstruct chess positions | P0 |
| FR-009 | Validate game records and legal moves | P0 |
| FR-010 | Store games and associated metadata | P0 |
| FR-011 | Prevent duplicate game ingestion | P0 |
| FR-012 | Support incremental game synchronization | P0 |
| FR-013 | Schedule periodic synchronization | P1 |
| FR-014 | Import historical PGN files | P1 |

## 3. Chess analysis

| ID | Requirement | Priority |
|---|---|---|
| FR-015 | Integrate Stockfish | P0 |
| FR-016 | Compute position evaluations | P0 |
| FR-017 | Evaluate player moves | P0 |
| FR-018 | Identify blunders, mistakes and inaccuracies | P0 |
| FR-019 | Identify candidate moves and principal variations | P0 |
| FR-020 | Calculate average centipawn loss | P0 |
| FR-021 | Classify opening, middlegame and endgame positions | P0 |
| FR-022 | Detect tactical motifs | P0 |
| FR-023 | Analyze time management when clock data is available | P1 |
| FR-024 | Cache and reuse engine analysis | P0 |
| FR-025 | Execute analysis asynchronously | P0 |

## 4. Player intelligence

| ID | Requirement | Priority |
|---|---|---|
| FR-026 | Aggregate analysis across multiple games | P0 |
| FR-027 | Identify recurring tactical weaknesses | P0 |
| FR-028 | Rank weaknesses by severity and frequency | P0 |
| FR-029 | Generate player skill profiles | P0 |
| FR-030 | Identify opening-specific weaknesses | P1 |
| FR-031 | Identify endgame-specific weaknesses | P1 |
| FR-032 | Detect time-pressure-related mistakes | P1 |
| FR-033 | Model individual playing style | P1 |
| FR-034 | Predict potential mistakes in unseen positions | P2 |

### Example player profile

| Metric | Example value |
|---|---:|
| Games analyzed | 250 |
| Rapid rating | 1452 |
| Average centipawn loss | 78 |
| Opening knowledge | 78/100 |
| Tactical awareness | 48/100 |
| Positional play | 63/100 |
| Endgame technique | 37/100 |
| King safety | 68/100 |
| Time management | 54/100 |

Priority weaknesses:

1. Rook endgame conversion.
2. Defensive tactical awareness.
3. Decision-making under time pressure.

*Illustrative data. Actual skill scores will require calibrated scoring models.*

## 5. Personalized training

| ID | Requirement | Priority |
|---|---|---|
| FR-035 | Generate puzzles from historical mistakes | P0 |
| FR-036 | Associate exercises with specific skills | P0 |
| FR-037 | Validate puzzle solutions using Stockfish | P0 |
| FR-038 | Accept alternative valid solutions | P0 |
| FR-039 | Provide progressive hints | P0 |
| FR-040 | Record exercise attempts | P0 |
| FR-041 | Generate personalized daily training plans | P1 |
| FR-042 | Implement spaced repetition | P1 |
| FR-043 | Adapt exercise difficulty | P1 |
| FR-044 | Generate weekly learning assessments | P1 |

## 6. AI coaching

| ID | Requirement | Priority |
|---|---|---|
| FR-045 | Provide conversational chess coaching | P0 |
| FR-046 | Explain mistakes in natural language | P0 |
| FR-047 | Adapt explanations to player skill level | P0 |
| FR-048 | Retrieve relevant chess knowledge through RAG | P0 |
| FR-049 | Ground responses in engine analysis | P0 |
| FR-050 | Validate chess moves mentioned by the LLM | P0 |
| FR-051 | Maintain persistent coaching history | P1 |
| FR-052 | Support Socratic learning | P1 |
| FR-053 | Generate structured lessons | P1 |

## 7. MCP integration

| ID | Requirement | Priority |
|---|---|---|
| FR-054 | Implement a custom MCP host | P0 |
| FR-055 | Manage multiple MCP client connections | P0 |
| FR-056 | Dynamically discover available tools | P0 |
| FR-057 | Validate tool arguments and responses | P0 |
| FR-058 | Support multi-step tool execution | P0 |
| FR-059 | Handle tool failures and timeouts | P0 |
| FR-060 | Record tool execution traces | P0 |
| FR-061 | Expose independently reusable MCP servers | P0 |
| FR-062 | Support additional MCP servers through configuration | P1 |

## 8. Learning analytics

| ID | Requirement | Priority |
|---|---|---|
| FR-063 | Track puzzle completion and accuracy | P0 |
| FR-064 | Track skill-level improvement | P1 |
| FR-065 | Measure recurring mistakes in subsequent games | P1 |
| FR-066 | Compare historical performance periods | P1 |
| FR-067 | Generate learning progress reports | P1 |
| FR-068 | Evaluate skill transfer to unseen positions | P1 |
| FR-069 | Generate estimated future training priorities | P1 |

---

# Part VI — Data Requirements

## 1. External data sources

| Source | Data |
|---|---|
| [Lichess API](https://lichess.org/api) | Player profiles, games, ratings and clocks where available |
| [Lichess Open Database](https://database.lichess.org/) | Historical games and chess puzzles |
| [Stockfish](https://stockfishchess.org/) | Evaluations, candidate moves and principal variations |
| [Lichess Opening Explorer](https://explorer.lichess.ovh/) | Opening statistics and historical move frequencies |
| Public-domain and licensed chess literature | Instructional knowledge |
| Licensed annotated chess games | Strategic and tactical examples |

## 2. Internally generated data

- Engine analysis records.
- Position classifications.
- Tactical motif classifications.
- Player skill profiles.
- Personalized puzzles.
- Training sessions.
- Exercise attempts.
- Coaching conversations.
- Persistent learning history.
- Evaluation datasets.
- MCP execution traces.

## 3. Core data entities

| Entity | Description |
|---|---|
| Player | Identity and chess profile |
| Game | Historical completed chess game |
| Move | Individual move and associated metadata |
| Position | Board state in FEN format |
| EngineAnalysis | Evaluation and candidate moves |
| Mistake | Classified player error |
| TacticalMotif | Tactical pattern associated with a position |
| SkillProfile | Aggregated player capabilities |
| Exercise | Personalized chess puzzle |
| ExerciseAttempt | User interaction with an exercise |
| TrainingPlan | Structured learning curriculum |
| CoachingSession | Historical interactions with the AI coach |
| SkillSnapshot | Skill measurements at a particular time |
| KnowledgeDocument | Source material and document metadata |
| ToolExecution | MCP tool invocation and result |

---

# Part VII — Proposed MCP Ecosystem

## 1. Lichess MCP Server

Responsible for access to player and game data.

```text
get_player_profile
get_player_games
get_game_by_id
get_rating_history
get_opening_statistics
sync_completed_games
```

## 2. Chess Analysis MCP Server

Responsible for deterministic chess-engine analysis.

```text
analyze_game
evaluate_completed_position
identify_blunders
detect_tactical_patterns
classify_game_phase
compare_candidate_moves
get_game_analysis
```

## 3. Player Intelligence MCP Server

Responsible for aggregated player analytics.

```text
generate_player_profile
diagnose_weaknesses
get_skill_statistics
get_opening_weaknesses
compare_performance_periods
identify_recurring_patterns
```

## 4. Training MCP Server

Responsible for the personalized learning experience.

```text
generate_exercises
create_training_plan
get_next_exercise
submit_exercise_attempt
evaluate_training_progress
schedule_exercise_review
```

## 5. Knowledge MCP Server

Responsible for retrieval-augmented generation.

```text
search_chess_concepts
retrieve_annotated_games
find_similar_positions
retrieve_opening_theory
retrieve_endgame_principles
get_relevant_learning_material
```

These are proposed logical server boundaries. Some may share an underlying process during local development.

---

# Part VIII — Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-001 | Performance | Cached analytical queries should target p95 latency below 2 seconds, excluding LLM generation |
| NFR-002 | Performance | Game analysis must execute asynchronously |
| NFR-003 | Scalability | Support parallel analysis workers |
| NFR-004 | Reliability | Failed analysis jobs must support safe retries |
| NFR-005 | Consistency | Game ingestion must be idempotent |
| NFR-006 | Correctness | Generated chess variations must contain legal moves |
| NFR-007 | Security | Validate external inputs and MCP tool arguments |
| NFR-008 | Privacy | Store player data locally by default |
| NFR-009 | Observability | Record structured logs, metrics and execution traces |
| NFR-010 | Maintainability | Maintain modular and independently testable components |
| NFR-011 | Reproducibility | Record model versions, engine settings and data provenance |
| NFR-012 | Cost | Require no recurring cloud-service costs for local MVP development |
| NFR-013 | Fair play | Reject ongoing-game analysis and prohibit live move assistance |
| NFR-014 | Portability | Support local deployment using Docker Compose |

---

# Part IX — Success Metrics and Evaluation

## 1. Engineering metrics

| Metric | Proposed initial target |
|---|---|
| Generated move legality on test fixtures | 100% |
| Duplicate game records | 0 |
| Motif detection precision | ≥80% |
| Motif detection recall | ≥70% |
| Evidence-supported coaching claims | ≥90% |
| Fabricated game references | 0 |
| Cached API latency, p95 | Below 2 seconds |
| Critical fair-play violations | 0 |

These are proposed acceptance targets and must be validated against held-out test datasets.

## 2. Learning metrics

- Puzzle accuracy by tactical motif.
- Accuracy on previously unseen positions.
- First-attempt exercise success rate.
- Average time required to solve exercises.
- Dependence on hints.
- Recurring mistakes per eligible opportunity.
- Concept retention after spaced review.
- Opening and endgame performance.
- Rating progression as a secondary indicator.

### Example learning progression

| Week | Unseen puzzle accuracy | Missed tactical opportunities |
|---|---:|---:|
| 1 | 42% | 48% |
| 2 | 48% | 44% |
| 3 | 55% | 37% |
| 4 | 63% | 31% |
| 5 | 71% | 25% |
| 6 | 78% | 19% |

*Hypothetical example of how training effectiveness could be visualized. Improvement must be measured rather than assumed.*

## 3. AI evaluation strategy

The evaluation harness should test:

- Chess move legality.
- Faithfulness to Stockfish evaluations.
- Tactical motif classification.
- Accuracy of retrieved educational content.
- Correct MCP tool selection.
- Correct tool argument generation.
- Multi-step workflow completion.
- Explanation quality.
- Hallucinated chess positions and variations.
- Graceful handling of unavailable information.

Create a curated evaluation dataset containing known chess positions, expected tactical motifs, valid candidate moves and annotated explanations.

---

# Part X — Proposed Technology Stack

## Current implementation

| Layer | Current technology |
|---|---|
| Frontend | Static HTML, CSS, and JavaScript |
| Host runtime | Node.js, TypeScript, ESM |
| MCP service | TypeScript MCP SDK v2 |
| Lichess adapter | Node fetch with NDJSON streaming |
| Database | PostgreSQL 17 with pgvector |
| Persistence package | Drizzle ORM and node-postgres |
| Containerization | Docker Compose |

The following remain target technologies until implemented:

- React/Next.js UI
- Stockfish and chess.js
- PostgreSQL-backed worker jobs
- RAG retrieval and embeddings
- Ollama or another configurable LLM

| Layer | Technology |
|---|---|
| Frontend | React, Next.js |
| Interactive chessboard | react-chessboard |
| MCP host and clients | TypeScript |
| MCP servers | Python, TypeScript |
| Backend | FastAPI |
| Chess engine | Stockfish |
| Chess position processing | python-chess |
| Primary database | PostgreSQL |
| Vector database | pgvector |
| Data processing | Python |
| Machine learning | scikit-learn, PyTorch if needed |
| LLM | Ollama or configurable external provider |
| Embedding model | Sentence Transformers |
| Background processing | PostgreSQL-backed job queue initially |
| Observability | OpenTelemetry |
| Testing | Pytest, Vitest, Playwright |
| Containerization | Docker Compose |
| CI/CD | GitHub Actions |

Avoid Kafka, Kubernetes and dedicated distributed databases until there is a demonstrated requirement for them.

---

# Part XI — MVP Scope

## In scope

### Currently implemented

- Dockerized host UI and Lichess MCP service.
- Lichess player-profile and completed-game tool endpoints.
- Username entry and local browser persistence.
- PostgreSQL with pgvector in Docker.
- Provider-neutral contracts for future analysis, RAG, LLM, and training adapters.

### Target MVP scope

- Lichess integration.
- Import up to 50 completed rapid games initially.
- Custom MCP host and client connections.
- Stockfish analysis.
- Persistent game storage.
- Tactical weakness identification.
- Personalized puzzle generation.
- Basic RAG knowledge base.
- Conversational AI coaching.
- Interactive training dashboard.
- Persistent training results.
- Automated tests and evaluation harness.

## Out of scope

- Online chess multiplayer.
- Live-game assistance.
- Mobile applications.
- Commercial subscriptions.
- Large-scale cloud deployment.
- Training an original chess engine.
- Fine-tuning a foundation LLM.
- Advanced reinforcement learning.
- Player digital twins.

---

# Part XII — Development Roadmap

| Week | Focus | Deliverable |
|---|---|---|
| 1 | Foundation | Repository setup, database, MCP host, Lichess MCP server and game ingestion |
| 2 | Chess analysis engine | Stockfish integration, PGN processing, asynchronous jobs and analysis caching |
| 3 | Player intelligence | Mistake classification, tactical motif detection, weakness aggregation and skill profiles |
| 4 | Training engine | Puzzle generation, solution verification, hints and attempt tracking |
| 5 | RAG pipeline | Knowledge ingestion, document embeddings, retrieval and source attribution |
| 6 | Agentic coaching | LLM integration, MCP orchestration, multi-step workflows and response verification |
| 7 | Frontend | Interactive chessboard, game review, player dashboard and training interface |
| 8 | Production readiness | Evaluation harness, automated testing, observability, documentation and recorded demonstration |

The eight-week schedule is an estimated development plan, not a fixed commitment.

---

# Part XIII — Future Enhancements

## 1. Personal chess digital twin

Train a lightweight player-specific model that predicts how an individual is likely to respond to unfamiliar chess positions.

## 2. Adaptive opponents

Create offline simulated opponents that deliberately challenge a player's identified weaknesses.

## 3. Intelligent curriculum engine

Build a dependency graph of chess concepts and determine which prerequisite skills must be mastered before advancing.

## 4. Multi-agent coaching

Introduce specialized agents for openings, tactics, positional play, endgames and training management.

## 5. Chess coach marketplace integration

Allow professional coaches to access authorized student analytics and construct individualized lesson plans.

---

# Part XIV — Definition of Done

The MVP is considered complete when all of the following are implemented:

**Completed**

- [x] Architecture and setup instructions are documented.
- [x] The application runs locally through Docker Compose.
- [x] PostgreSQL with pgvector runs in Docker.
- [x] Lichess usernames synchronize player and completed-game data.
- [x] Repeated synchronization does not duplicate persisted games.
- [x] Stored games are replayed with chess.js and FEN positions are persisted.
- [x] Bounded FEN positions can be analyzed through a Dockerized Stockfish service.
- [x] One stored game can be analyzed for the first 20 plies and results persist.

**Remaining**

- [ ] Stockfish analyzes games asynchronously.
- [ ] Analysis results are reusable and reproducible.
- [ ] Recurring weaknesses are identified with supporting evidence.
- [ ] Personalized training puzzles are generated.
- [ ] Users can complete exercises on an interactive chessboard.
- [ ] The custom MCP host communicates with multiple MCP servers.
- [ ] The LLM provides grounded chess explanations.
- [ ] Chess moves and variations are verified.
- [ ] RAG retrieves relevant educational material.
- [ ] Training performance is recorded.
- [ ] Automated evaluation and integration tests pass.

---

# Part XV — Project Documentation Sequence

| Document | Status |
|---|---|
| PR/FAQ | Complete |
| Product Requirements Document | Complete |
| High-Level Design | Next |
| Low-Level Design | Pending |
| Database Design | Pending |
| API and MCP Tool Contracts | Pending |
| Architecture Decision Records | Pending |
| Repository Structure | Pending |
| Engineering Backlog | Pending |
| Evaluation Strategy | Pending |

The High-Level Design (HLD) will establish component boundaries, communication protocols, asynchronous job processing, data flows and MCP host/server interactions before implementation.
