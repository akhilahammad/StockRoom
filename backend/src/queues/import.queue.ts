import { Queue } from "bullmq";
import { workerRedisConnection } from "../config/redis.js";

export interface ImportJobData {
  importBatchId: number;
}

export const importQueue = new Queue<ImportJobData>(
  "stockroom-data-import",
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