import { z } from "zod";

const GamePlayerSchema = z.object({
    user: z.object({
        id: z.string(),
        name: z.string()
    }).optional(),

    rating: z.number().optional(),
    ratingDiff: z.number().optional()
});

export const GameSchema = z.object({

    id: z.string(),

    rated: z.boolean(),

    variant: z.string(),

    speed: z.string(),

    perf: z.string(),

    createdAt: z.number(),

    lastMoveAt: z.number(),

    status: z.string(),

    players: z.object({
        white: GamePlayerSchema,
        black: GamePlayerSchema
    }),

    winner: z.enum(["white", "black"]).optional(),

    moves: z.string(),

    initialFen: z.string().optional(),

    clocks: z.array(z.number()).optional(),

    opening: z.object({
        eco: z.string(),
        name: z.string(),
        ply: z.number()
    }).optional()

});

export type Game = z.infer<typeof GameSchema>;

///////////////////////////////////////////////////////////

export const GameFormatSchema = z.enum([
    "ultraBullet",
    "bullet",
    "blitz",
    "rapid",
    "classical",
    "correspondence",
    "all"
]);

export type GameFormat = z.infer<typeof GameFormatSchema>;