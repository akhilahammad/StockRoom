import { postgresPool } from "../config/postgres.js";

try {
  const result = await postgresPool.query(
    "SELECT current_user, current_database()"
  );

  console.log("PostgreSQL pool connected successfully!");
  console.log(result.rows[0]);
} catch (error) {
  console.error("PostgreSQL pool connection failed:", error);
  process.exitCode = 1;
} finally {
  await postgresPool.end();
}