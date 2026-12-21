export interface LichessGateway {
  getPlayer(username: string): Promise<unknown>;
  getCompletedGames(username: string, limit: number, format: string): Promise<unknown[]>;
}

export interface AnalysisRequest {
  gameId: string;
  depth?: number;
  nodeBudget?: number;
}

export interface AnalysisResult {
  gameId: string;
  provider: string;
  completed: boolean;
  fen?: string;
  depth?: number;
  bestMove?: string;
  principalVariation?: string[];
  score?: {
    type: "cp" | "mate";
    value: number;
  };
}

export interface AnalysisEngine {
  analyze(request: AnalysisRequest): Promise<AnalysisResult>;
}

export interface RetrievedKnowledge {
  id: string;
  content: string;
  score: number;
  source: string;
}

export interface KnowledgeRetriever {
  retrieve(query: string, limit?: number): Promise<RetrievedKnowledge[]>;
}

export interface CoachingRequest {
  playerId: string;
  message: string;
  positionFen?: string;
  gameId?: string;
}

export interface CoachingResponse {
  message: string;
  citations: string[];
}

export interface CoachProvider {
  respond(request: CoachingRequest): Promise<CoachingResponse>;
}

export interface TrainingAttempt {
  exerciseId: string;
  playerId: string;
  move: string;
  correct: boolean;
  elapsedMilliseconds: number;
}

export interface TrainingRepository {
  recordAttempt(attempt: TrainingAttempt): Promise<void>;
  listAttempts(playerId: string, limit?: number): Promise<TrainingAttempt[]>;
}
