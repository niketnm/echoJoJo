import { z } from "zod";

export const PlayerSchema = z.object({
    id: z.string(),
    username: z.string(),
    perfs: z.record(
        z.string(),
        z.object({
            games: z.number(),
            rating: z.number(),
            rd: z.number().optional()
        })
    ).optional(),
    count: z.object({
        all: z.number(),
        win: z.number(),
        loss: z.number(),
        draw: z.number()
    }).optional(),
    createdAt: z.number().optional(),
});

export type Player = z.infer<typeof PlayerSchema>;