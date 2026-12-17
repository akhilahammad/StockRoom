import { importWorker } from "../workers/import.worker.js";


async function main() {
  try {
    await importWorker.waitUntilReady();

    console.log(
      "BullMQ Worker connected successfully!"
    );
  } catch (error) {
    console.error("Worker connection failed:", error);
    process.exitCode = 1;
  } finally {
    await importWorker.close();
  }
}

main();
