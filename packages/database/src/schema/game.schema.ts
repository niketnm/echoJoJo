import {
    pgSchema,
    uuid,
    text,
    boolean,
    timestamp,
    jsonb,
    uniqueIndex,
    primaryKey,
    index
} from "drizzle-orm/pg-core";

import {
    players
} from "./identity.schema.js";


export const gameSchema = pgSchema("games");


export const gameColor = gameSchema.enum(

    "game_color",

    ["white", "black"]
);


export const gameResult = gameSchema.enum(

    "game_result",

    ["white_win", "black_win", "draw"]
);


export const games = gameSchema.table(

    "games",

    {

        id: uuid("id")
            .defaultRandom()
            .primaryKey(),

        platform: text("platform")
            .notNull(),

        externalId: text("external_id")
            .notNull(),

        rated: boolean("rated")
            .notNull(),

        variant: text("variant")
            .notNull(),

        speed: text("speed")
            .notNull(),

        status: text("status")
            .notNull(),

        result: gameResult("result")
            .notNull(),

        startedAt: timestamp("started_at", {
            withTimezone: true
        })
            .notNull(),

        lastMoveAt: timestamp("last_move_at", {
            withTimezone: true
        })
            .notNull(),

        endedAt: timestamp("ended_at", {
            withTimezone: true
        }),

        initialFen: text("initial_fen")
            .notNull(),

        rawMoves: text("raw_moves")
            .notNull(),

        sourceHash: text("source_hash")
            .notNull(),

        sourceData: jsonb("source_data")
            .notNull(),

        importedAt: timestamp("imported_at", {
            withTimezone: true
        })
            .defaultNow()
            .notNull()

    },

    (table) => [

        uniqueIndex("unique_platform_game")
            .on(
                table.platform,
                table.externalId
            ),

        index("game_speed_started_idx")
            .on(
                table.speed,
                table.startedAt
            )

    ]
);


export const playerGames = gameSchema.table(

    "player_games",

    {

        playerId: uuid("player_id")
            .notNull()
            .references(() => players.id),

        gameId: uuid("game_id")
            .notNull()
            .references(() => games.id),

        color: gameColor("color")
            .notNull()

    },

    (table) => [

        primaryKey({
            columns: [
                table.playerId,
                table.gameId
            ]
        })

    ]
);