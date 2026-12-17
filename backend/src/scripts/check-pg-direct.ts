import "dotenv/config";
import { Client } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing");
}

const client = new Client({ connectionString });

let connected = false;

try {
  await client.connect();
  connected = true;

  const result = await client.query(
    "SELECT current_user, current_database()"
  );

  console.log("Direct PostgreSQL connection successful!");
  console.log(result.rows[0]);
} catch (error) {
  const message =
    error instanceof Error ? error.message : String(error);

  console.error("Direct PostgreSQL connection failed:", message);
  process.exitCode = 1;
} finally {
  if (connected) {
    await client.end();
  }
}