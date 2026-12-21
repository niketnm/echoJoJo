export type {
  LichessGateway,
  AnalysisEngine,
  KnowledgeRetriever,
  CoachProvider,
  TrainingRepository,
  AnalysisRequest,
  AnalysisResult,
  CoachingRequest,
  CoachingResponse,
  RetrievedKnowledge,
  TrainingAttempt,
} from "./ports.js";

export {
  extractPositions,
  isStandardInitialFen,
  PositionExtractionError,
} from "./chess.js";

export type {
  ExtractedPosition,
  ExtractedGame,
} from "./chess.js";
