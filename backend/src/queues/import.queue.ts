import { Queue } from "bullmq";
import { workerRedisConnection } from "../config/redis.js";

export interface ImportJobData {
  importBatchId: number;
}

export const IMPORT_QUEUE_NAME = "stockroom-data-import";

export const importQueue = new Queue<ImportJobData>(
  IMPORT_QUEUE_NAME,
  {
    connection: workerRedisConnection,

    defaultJobOptions: {
      attempts: 3,

      backoff: {
        type: "exponential",
        delay: 2000,
      },

      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  }
);

export async function addImportJob(data: ImportJobData) {
  return importQueue.add(
    "process-stockroom-import",
    data,
    {
      jobId: `import-batch-${data.importBatchId}`,
    }
  );
}