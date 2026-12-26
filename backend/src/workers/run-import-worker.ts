import { db } from "../prisma/db.js";
import { importWorker } from "./import.worker.js";



let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log(`Received ${signal}. Shutting down worker...`);

  try {
    await importWorker.close();
    await db.$disconnect();

    console.log("Worker and database connections closed.");
  } catch (error) {
    console.error("Shutdown error:", error);
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

async function main() {
  try {
    await importWorker.waitUntilReady();

    console.log("StockRoom Import Worker is ready!");
    console.log("Waiting for import jobs...");
  } catch (error) {
    console.error("Worker startup failed:", error);

    await importWorker.close();
    await db.$disconnect();

    process.exitCode = 1;
  }
}

void main();

