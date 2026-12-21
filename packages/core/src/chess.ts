import { Chess } from "chess.js";

export interface ExtractedPosition {
  ply: number;
  moveNumber: number;
  sideToMove: "w" | "b";
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  isCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  isGameOver: boolean;
}

export interface ExtractedGame {
  initialFen: string;
  finalFen: string;
  moves: string[];
  positions: ExtractedPosition[];
}

export class PositionExtractionError extends Error {
  constructor(
    message: string,
    public readonly ply?: number,
    public readonly uci?: string,
  ) {
    super(message);
    this.name = "PositionExtractionError";
  }
}

export function isStandardInitialFen(fen: string): boolean {
  return fen.trim() === "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
}

export function extractPositions(initialFen: string, rawMoves: string): ExtractedGame {
  let chess: Chess;

  try {
    chess = new Chess(initialFen);
  } catch (error) {
    throw new PositionExtractionError(
      `Invalid initial FEN: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }

  const moves = rawMoves.trim().split(/\s+/).filter(Boolean);
  const positions: ExtractedPosition[] = [];

  for (let index = 0; index < moves.length; index += 1) {
    const moveNotation = moves[index];
    if (!moveNotation) continue;

    const ply = index + 1;
    const fenBefore = chess.fen();
    const sideToMove = chess.turn();
    const moveNumber = chess.moveNumber();
    const uciPattern = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
    const promotion = moveNotation.length === 5 ? moveNotation.at(-1) : undefined;
    const moveInput = uciPattern.test(moveNotation)
      ? {
          from: moveNotation.slice(0, 2),
          to: moveNotation.slice(2, 4),
          ...(promotion ? { promotion } : {}),
        }
      : moveNotation;

    let move;
    try {
      move = chess.move(moveInput);
    } catch (error) {
      throw new PositionExtractionError(
        `Illegal chess move at ply ${ply}: ${moveNotation}`,
        ply,
        moveNotation,
      );
    }

    const uci = `${move.from}${move.to}${move.promotion ?? ""}`;

    positions.push({
      ply,
      moveNumber,
      sideToMove,
      uci,
      san: move.san,
      fenBefore,
      fenAfter: chess.fen(),
      isCheck: chess.isCheck(),
      isCheckmate: chess.isCheckmate(),
      isDraw: chess.isDraw(),
      isGameOver: chess.isGameOver(),
    });
  }

  return {
    initialFen,
    finalFen: chess.fen(),
    moves,
    positions,
  };
}
