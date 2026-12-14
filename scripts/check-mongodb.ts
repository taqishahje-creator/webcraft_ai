import "dotenv/config";
import { MongoClient } from "mongodb";

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.error("MONGODB_URI is not configured.");
    process.exitCode = 1;
    return;
  }

  const databaseName = process.env.MONGODB_DATABASE_NAME?.trim() || "webcraft";
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
  });

  try {
    await client.connect();
    const database = client.db(databaseName);
    await database.command({ ping: 1 });
    const collections = await database.listCollections({}, { nameOnly: true }).toArray();
    console.log(`MongoDB connected: database=${databaseName}`);
    console.log(`Collections found: ${collections.length}`);
  } catch (error) {
    console.error(`MongoDB connection failed: ${(error as Error).message}`);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}

void main();
