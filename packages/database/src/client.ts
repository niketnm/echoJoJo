import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { config } from "dotenv";
import { fileURLToPath } from "node:url";

import * as schema from "./schema/index.js";


config({
    path: fileURLToPath(
        new URL("../../../.env", import.meta.url)
    )
});


const databaseUrl = process.env.DATABASE_URL;


if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing");
}


export const pool = new Pool({

    connectionString: databaseUrl,

    max: 10,

    connectionTimeoutMillis: 5000,

    idleTimeoutMillis: 30000

});


export const db = drizzle(pool, {

    schema

});