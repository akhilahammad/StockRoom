import { db } from "../prisma/db.js";

async function main() {
  try {
    const users = await db.orm.public.User
      .select("id", "name")
      .all();

    const companies = await db.orm.public.Company
      .select("id", "name")
      .all();

    console.log("\nExisting Users:");
    console.table(users);

    console.log("\nExisting Companies:");
    console.table(companies);

  } catch (error) {
    console.error("Database lookup failed:", error);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

main();