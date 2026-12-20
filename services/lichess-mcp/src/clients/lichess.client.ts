import { PlayerSchema } from "../schemas/player.schema.js";

import type { Player } from "../schemas/player.schema.js";

import {
    GameSchema,
    GameFormatSchema
} from "../schemas/game.schemas.js";

import type {
    Game,
    GameFormat
} from "../schemas/game.schemas.js";

import { parseNDJSON } from "../utils/ndjson.js";


export class LichessClient {

    private readonly baseUrl = "https://lichess.org";

    private readonly userAgent =
        "EchoJoJo/0.1.0 (darth_niket)";

    private busy = false;

    private retryAfter = 0;


    private validateUsername(username: string): void {

        if (!/^[a-zA-Z0-9_-]{2,30}$/.test(username)) {

            throw new Error("Invalid username");
        }
    }


    private async request<T>(
        path: string,
        accept: string,
        handler: (response: Response) => Promise<T>
    ): Promise<T> {

        if (Date.now() < this.retryAfter) {

            throw new Error("Lichess API cooldown active");
        }

        if (this.busy) {

            throw new Error("Another request is in progress");
        }

        this.busy = true;

        try {

            const response = await fetch(
                `${this.baseUrl}${path}`,
                {
                    headers: {

                        Accept: accept,

                        "User-Agent": this.userAgent
                    },

                    signal: AbortSignal.timeout(60000)
                }
            );


            if (response.status === 429) {

                const retrySeconds = Number(
                    response.headers.get("Retry-After")
                );

                this.retryAfter = Date.now() +
                    Math.max(
                        60,
                        Number.isFinite(retrySeconds)
                            ? retrySeconds
                            : 60
                    ) * 1000;
            }


            if (!response.ok) {

                await response.body?.cancel();

                throw new Error(
                    `Lichess API returned ${response.status}`
                );
            }


            return await handler(response);

        } finally {

            this.busy = false;
        }
    }


    // Retrieve player information

    async getPlayer(username: string): Promise<Player> {

        this.validateUsername(username);

        return this.request(

            `/api/user/${encodeURIComponent(username)}`,

            "application/json",

            async (response) => {

                const data = await response.json();

                return PlayerSchema.parse(data);
            }
        );
    }


    // Retrieve completed chess games

    async getCompletedGames(

        username: string,

        limit: number = 10,

        format: GameFormat = "blitz"

    ): Promise<Game[]> {

        this.validateUsername(username);

        GameFormatSchema.parse(format);


        if (
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 50
        ) {

            throw new Error("Limit must be between 1 and 50");
        }


        const supportedFormats = [
            "ultraBullet",
            "bullet",
            "blitz",
            "rapid",
            "classical",
            "correspondence"
        ];


        const selectedFormats = format === "all"

            ? supportedFormats

            : [format];


        const params = new URLSearchParams({

            max: String(limit),

            perfType: selectedFormats.join(","),

            ongoing: "false",

            finished: "true",

            moves: "true",

            clocks: "true",

            opening: "true"

        });


        const completedStatuses = new Set([

            "mate",

            "resign",

            "stalemate",

            "timeout",

            "draw",

            "outoftime"

        ]);


        return this.request(

            `/api/games/user/${encodeURIComponent(username)}?${params}`,

            "application/x-ndjson",

            async (response) => {

                if (!response.body) {

                    throw new Error("Missing response stream");
                }


                const games: Game[] = [];


                for await (
                    const record of parseNDJSON(response.body)
                ) {

                    const game = GameSchema.parse(record);


                    // Only standard chess games

                    if (game.variant !== "standard") {

                        continue;
                    }


                    // Only selected time formats

                    if (!selectedFormats.includes(game.speed)) {

                        continue;
                    }


                    // Only completed games

                    if (!completedStatuses.has(game.status)) {

                        continue;
                    }


                    // Verify player participation

                    const playerIds = [

                        game.players.white.user?.id,

                        game.players.black.user?.id

                    ];


                    const playerParticipated = playerIds.some(

                        id => id?.toLowerCase() ===
                            username.toLowerCase()

                    );


                    if (!playerParticipated) {

                        continue;
                    }


                    if (!game.moves.trim()) {

                        continue;
                    }


                    games.push(game);


                    if (games.length >= limit) {

                        break;
                    }
                }


                return games;
            }
        );
    }
}