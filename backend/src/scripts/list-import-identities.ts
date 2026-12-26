
import { db } from "../prisma/db.js";

async function main() {
  try {
    const users = await db.user.findMany({
      select: {
        id: true,
        name: true,
      },
    });

    const companies = await db.company.findMany({
      select: {
        id: true,
        name: true,
      },
    });

    console.log("\nExisting Users:");
    console.table(users);

    console.log("\nExisting Companies:");
    console.table(companies);

  } catch (error) {
    console.error("Database lookup failed:", error);
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main();
