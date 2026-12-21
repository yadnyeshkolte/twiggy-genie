/** Applies drizzle/*.sql to the database over WebSockets. Usage: DATABASE_URL=<neon url> npx tsx scripts/neon-migrate.ts */
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { db, pool } from "./neon-ws-db";

migrate(db, { migrationsFolder: "drizzle" })
  .then(() => console.log("Migrations applied"))
  .finally(() => pool.end());
