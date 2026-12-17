import { db } from "../prisma/db.js";


async function main() {
  try {
    await db.connect();

    console.log(
      "Prisma 8 PostgreSQL connection successful!"
    );
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

main();
