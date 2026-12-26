import { db } from "../prisma/db.js";


async function main() {

  const databaseUrl = process.env["DATABASE_URL"];

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing.");
}

const parsedUrl = new URL(databaseUrl);

console.log("[Runtime DB Target]", {
  host: parsedUrl.hostname,
  port: parsedUrl.port || "5432",
  database: parsedUrl.pathname.slice(1),
  username: parsedUrl.username,
  passwordConfigured: Boolean(parsedUrl.password),
});
  try {
    await db.$connect();

    console.log(
      "Prisma 8 PostgreSQL connection successful!"
    );
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main();

