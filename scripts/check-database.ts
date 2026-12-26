/**
 * Verifies DATABASE_URL: connects, applies migrations and runs a round-trip query.
 *   npm run db:check
 */
import "dotenv/config";
import { loadConfig } from "../src/config";
import { PostgresDatabaseService } from "../src/persistence/PostgresDatabaseService";

async function main() {
  const config = loadConfig();
  if (!config.databaseUrl) {
    console.error("DATABASE_URL is not set. Example: postgres://webcraft:password@localhost:5432/webcraft");
    process.exit(1);
  }
  const db = new PostgresDatabaseService(config.databaseUrl, { maxConnections: 1, ssl: config.databaseSsl });
  try {
    await db.connect();
    console.log(`OK: connected, migrations applied, ${await db.countUsers()} user(s) in the database.`);
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error("Database check failed:", (error as Error).message); process.exit(1); });
