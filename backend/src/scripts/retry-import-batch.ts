import path from "node:path";
import { access } from "node:fs/promises";

import { importQueue, addImportJob } from "../queues/import.queue.js";
import { postgresPool } from "../config/postgres.js";

const batchId = 1;

async function retryImportBatch() {
  // 1. Confirm that the batch exists and is failed.
  const result = await postgresPool.query<{
    status: string;
    storageKey: string;
  }>(
    `
      SELECT status, "storageKey"
      FROM "ImportBatch"
      WHERE id = $1
    `,
    [batchId]
  );

  const batch = result.rows[0];

  if (!batch) {
    throw new Error(`ImportBatch ${batchId} not found.`);
  }

  if (batch.status !== "FAILED") {
    throw new Error(
      `Expected FAILED status, received: ${batch.status}`
    );
  }

  // 2. Validate the relative storage key.
  if (!batch.storageKey || path.isAbsolute(batch.storageKey)) {
    throw new Error("Invalid batch storage key.");
  }

  const storageRoot = path.resolve(process.cwd(), "tmp");
  const filePath = path.resolve(storageRoot, batch.storageKey);
  const relativePath = path.relative(storageRoot, filePath);

  if (
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error("Storage path is outside the allowed directory.");
  }

  // 3. Confirm that the original Excel file still exists.
  await access(filePath);

  console.log("Original Excel file verified.");

  // 4. Inspect the existing BullMQ job.
  const jobId = `import-batch-${batchId}`;
  const existingJob = await importQueue.getJob(jobId);

  if (existingJob) {
    const state = await existingJob.getState();

    if (state !== "failed") {
      throw new Error(
        `Cannot replace job. Current BullMQ state: ${state}`
      );
    }

    if (existingJob.data.importBatchId !== batchId) {
      throw new Error("Existing job has an unexpected batch ID.");
    }

    console.log("Removing previous failed job...");
    await existingJob.remove();
  }

  // 5. Create a fresh job with the same deterministic ID.
  const newJob = await addImportJob({
    importBatchId: batchId,
  });

  console.log("Import job queued successfully.");
  console.log({
    jobId: newJob.id,
    importBatchId: batchId,
  });
}

try {
  await retryImportBatch();
} catch (error) {
  console.error("Import retry preparation failed:", error);
  process.exitCode = 1;
} finally {
  await Promise.all([
    importQueue.close(),
    postgresPool.end(),
  ]);
}