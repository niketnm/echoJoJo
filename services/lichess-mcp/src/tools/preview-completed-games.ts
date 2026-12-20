import { McpServer } from "@modelcontextprotocol/server";

import { z } from "zod";

import { LichessClient } from "../clients/lichess.client.js";

import { GameFormatSchema } from "../schemas/game.schemas.js";


export function registerPreviewCompletedGames(

    server: McpServer,

    lichessClient: LichessClient

): void {


    server.registerTool(

        "preview_completed_games",

        {

            description:
                "Retrieve a player's completed standard chess games for a selected time format",


            inputSchema: z.object({

                username: z.string()

                    .min(2)

                    .max(30)

                    .describe("Lichess player username"),


                limit: z.number()

                    .int()

                    .min(1)

                    .max(50)

                    .default(10)

                    .describe("Maximum number of games"),


                format: GameFormatSchema

                    .default("blitz")

                    .describe("Chess game time format")

            })
        },


        async ({ username, limit, format }) => {


            const games = await lichessClient.getCompletedGames(

                username,

                limit,

                format

            );


            return {

                content: [

                    {

                        type: "text",

                        text: JSON.stringify({

                            username,

                            format,

                            requestedGames: limit,

                            totalGames: games.length,

                            games

                        }, null, 2)

                    }

                ]
            };
        }
    );
}