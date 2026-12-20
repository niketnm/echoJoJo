import { sql } from "drizzle-orm";
import { db, pool } from "./client.js";


async function main(): Promise<void> {

    try {

        const result = await db.execute(
            sql`SELECT NOW() AS current_time`
        );

        console.log("Database connection successful");

        console.log(result.rows);

    } finally {

        await pool.end();

    }
}


main().catch((error) => {

    console.error("Database connection failed", error);

    process.exitCode = 1;

});