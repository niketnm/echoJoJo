import { McpServer } from "@modelcontextprotocol/server";

import { LichessClient } from "./clients/lichess.client.js";

import {
    registerGetPlayerProfile
} from "./tools/get-player-profile.js";

import {
    registerPreviewCompletedGames
} from "./tools/preview-completed-games.js";


const lichessClient = new LichessClient();


export function createServer(): McpServer {

    const server = new McpServer({

        name: "echoJoJo-lichess",

        version: "0.1.0"

    });


    registerGetPlayerProfile(
        server,
        lichessClient
    );


    registerPreviewCompletedGames(
        server,
        lichessClient
    );


    return server;
}