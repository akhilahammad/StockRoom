
import path from "node:path";
import { mkdir } from "node:fs/promises";

import { Worker, type Job } from "bullmq";



import { db } from "../prisma/db.js";

import { IMPORT_QUEUE_NAME, ImportJobData } from "../queues/import.queue.js";


import { createValidationContext, validateStockRow } from "../imports/stock-row.validator.js";
import { generateImportReport } from "../imports/import-report.builder.js";
import { parseStockExcel } from "../imports/excel-parser.js";
import { workerRedisConnection } from "../config/redis.js";

const STORAGE_ROOT = path.resolve(
  process.cwd(),
  "tmp"
);

function resolveStoragePath(storageKey: string): string {
  if (!storageKey || path.isAbsolute(storageKey)) {
    throw new Error("Invalid import storage key.");
  }

  const resolvedPath = path.resolve(
    STORAGE_ROOT,
    storageKey
  );

  const relativePath = path.relative(
    STORAGE_ROOT,
    resolvedPath
  );

  if (
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error("Import storage path is outside the allowed directory.");
  }

  return resolvedPath;
}

async function processImportJob(
  job: Job<ImportJobData>
) {
  const batchId = job.data.importBatchId;

  console.log(`Processing import batch: ${batchId}`);

  const batch = await db.orm.public.ImportBatch
    .where({ id: batchId })
    .first();

  if (!batch) {
    throw new Error(`ImportBatch ${batchId} was not found.`);
  }

  // A completed batch must never be imported again.
  if (
    batch.status === "COMPLETED" ||
    batch.status === "COMPLETED_WITH_ERRORS"
  ) {
    return {
      batchId,
      alreadyCompleted: true,
    };
  }

  try {
    await db.orm.public.ImportBatch
      .where({ id: batchId })
      .update({
        status: "PROCESSING",
        completedAt: null,
      });

    // 1. Resolve original file.
    const sourceFilePath = resolveStoragePath(
      batch.storageKey
    );

    // 2. Parse Excel.
    const workbook = await parseStockExcel(
      sourceFilePath
    );

    await job.updateProgress(20);

    // 3. Validate rows.
    const context = createValidationContext();

    const results = workbook.rows.map((row) =>
      validateStockRow(row, context)
    );

    const loadedRows = results.filter(
      (row) => row.status === "LOADED"
    ).length;

    const correctedRows = results.filter(
      (row) => row.status === "CORRECTED"
    ).length;

    const skippedRows = results.filter(
      (row) => row.status === "SKIPPED"
    ).length;

    await job.updateProgress(50);

    // 4. Generate a batch-specific Excel report.
    const reportStorageKey =
      `imports/${batchId}/report.xlsx`;

    const reportPath = resolveStoragePath(
      reportStorageKey
    );

    await mkdir(path.dirname(reportPath), {
      recursive: true,
    });

    await generateImportReport(
      workbook.rows,
      results,
      reportPath
    );

    // 5. Prepare row report records.
    const importRows = results.map((result, index) => {
      const sourceRow = workbook.rows[index];

      if (!sourceRow) {
        throw new Error(
          `Source row missing at index ${index}.`
        );
      }

      return {
        importBatchId: batchId,
        sourceRowNumber: result.sourceRowNumber,
        sheetName: sourceRow.sheetName,

        rawData: sourceRow.rawData,
        normalizedData: result.normalizedData,

        status: result.status,

        correctionDetails: result.corrections,
        warningDetails: result.warnings.map((warning) => ({
          code: warning.code,
          message: warning.message,
        })),

        skipReason: result.skipReason,

        serialReconciliationRequired:
          result.serialReconciliationRequired,

        processedAt: new Date(),
      };
    });

    await job.updateProgress(70);

    // 6. Save every row and batch summary atomically.
    await db.transaction(async (tx) => {
      const chunkSize = 250;

      for (
        let index = 0;
        index < importRows.length;
        index += chunkSize
      ) {
        const chunk = importRows.slice(
          index,
          index + chunkSize
        );

        await tx.orm.public.ImportRow.createAll(chunk);
      }

      const finalStatus =
        skippedRows > 0
          ? "COMPLETED_WITH_ERRORS"
          : "COMPLETED";

      await tx.orm.public.ImportBatch
        .where({ id: batchId })
        .update({
          status: finalStatus,

          totalRows: results.length,
          loadedRows,
          correctedRows,
          skippedRows,

          reportStorageKey,
          completedAt: new Date(),
        });
    });

    await job.updateProgress(100);

    console.log(
      `Import batch ${batchId} completed.`
    );

    return {
      batchId,
      totalRows: results.length,
      loadedRows,
      correctedRows,
      skippedRows,
      reportStorageKey,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    console.error(
      `Import batch ${batchId} failed:`,
      message
    );

    try {
      await db.orm.public.ImportBatch
        .where({ id: batchId })
        .update({
          status: "FAILED",
          completedAt: new Date(),
        });
    } catch (updateError) {
      console.error(
        "Could not mark ImportBatch as FAILED:",
        updateError
      );
    }

    throw error;
  }
}

export const importWorker = new Worker<ImportJobData>(
  IMPORT_QUEUE_NAME,
  processImportJob,
  {
    connection: workerRedisConnection,
    concurrency: 2,
  }
);

importWorker.on("completed", (job, result) => {
  console.log(`Job ${job.id} completed:`, result);
});

importWorker.on("failed", (job, error) => {
  console.error(
    `Job ${job?.id ?? "unknown"} failed:`,
    error.message
  );
});

importWorker.on("error", (error) => {
  console.error("Worker error:", error);
});
