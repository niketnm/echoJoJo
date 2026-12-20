import { McpServer} from "@modelcontextprotocol/server";
import { z } from "zod";

import { LichessClient } from "../clients/lichess.client.js";

export function registerGetPlayerProfile (
    server: McpServer,
    lichessClient: LichessClient
): void {

    server.registerTool(
        "get_player_profile",
        {
            description: "Gets Player's Profile",
            inputSchema: z.object({
                username: z.string().min(2).max(30).describe("The player's username")
            })
        },

        async ({username}) => {
            const player = await lichessClient.getPlayer(username);

            return {
                content : [
                    {
                        type : 'text',
                        text: JSON.stringify(player)
                    }
                ]
            };
        }
    );
}