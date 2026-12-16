import { importQueue } from "../queues/import.queue.js";


async function main() {
  try {
    await importQueue.waitUntilReady();

    console.log("BullMQ Queue connected successfully!");
  } catch (error) {
    console.error("Queue connection failed:", error);
    process.exitCode = 1;
  } finally {
    await importQueue.close();
  }
}

main();