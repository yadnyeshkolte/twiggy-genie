/**
 * The same Drizzle schema over Neon's WebSocket driver (port 443), for running migrations and the seed
 * from networks that block Postgres's port 5432. The app itself keeps using postgres.js.
 */
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "../src/db/schema";

neonConfig.webSocketConstructor = WebSocket; // Node 22+ has a global WebSocket

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

export const pool = new Pool({ connectionString: url });
export const db = drizzle(pool, { schema });
export { schema };
