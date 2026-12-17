import { Router, type ErrorRequestHandler } from "express";
import multer from "multer";

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { unlink } from "node:fs/promises";

import { postgresPool } from "../config/postgres.js";
import { uploadExcel } from "../config/upload.js";
import { requireDevImportAuth, type ImportIdentity } from "../middlewares/dev-import-auth.js";
import { addImportJob } from "../queues/import.queue.js";
import path from "node:path";

const router = Router();

const STORAGE_ROOT = path.resolve(process.cwd(), "tmp");

function createStorageKey(filePath: string): string {
  const relativePath = path.relative(STORAGE_ROOT, filePath);

  if (
    !relativePath ||
    relativePath === ".." ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error("Invalid upload storage path.");
  }

  // Store paths in a platform-independent format
  return relativePath.split(path.sep).join("/");
}

// Generate SHA-256 hash without loading the entire file into memory
async function generateFileHash(filePath: string): Promise<string> {
  const hash = createHash("sha256");

  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }

  return hash.digest("hex");
}

// Safely remove uploaded files
async function removeFile(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch {
    // File may already have been removed
  }
}

// POST /api/imports
router.post(
  "/",
  requireDevImportAuth,
  uploadExcel,
  async (req, res) => {
    const file = req.file;

    if (!file) {
      res.status(400).json({
        success: false,
        message: "Please upload an Excel file.",
      });
      return;
    }

    const identity = res.locals.importIdentity as
      | ImportIdentity
      | undefined;

    if (!identity) {
      await removeFile(file.path);

      res.status(500).json({
        success: false,
        message: "Import identity is unavailable.",
      });
      return;
    }

    let importBatchId: number | undefined;

    try {
      // Step 1: Generate file hash
      const fileHash = await generateFileHash(file.path);

      // Step 2: Create a batch only if the same file
      // has not already been uploaded for this company.
      const insertResult = await postgresPool.query<{ id: number }>(
        `
          INSERT INTO "ImportBatch"
          (
            "companyId",
            "uploadedById",
            "fileName",
            "fileHash",
            "storageKey"
          )
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT ("companyId", "fileHash") DO NOTHING
          RETURNING "id"
        `,
        [
          identity.companyId,
          identity.userId,
          file.originalname,
          fileHash,
          createStorageKey(file.path),
        ]
      );

      if (insertResult.rowCount === 0) {
        const existing = await postgresPool.query<{
          id: number;
          status: string;
        }>(
          `
            SELECT "id", "status"
            FROM "ImportBatch"
            WHERE "companyId" = $1 AND "fileHash" = $2
          `,
          [identity.companyId, fileHash]
        );

        await removeFile(file.path);

        res.status(409).json({
          success: false,
          message: "This file has already been submitted.",
          existingBatch: existing.rows[0] ?? null,
        });
        return;
      }

      importBatchId = insertResult.rows[0].id;

      // Step 3: Add the import job to BullMQ
      try {
        await addImportJob({ importBatchId });
      } catch (queueError) {
        console.error("Import queue error:", queueError);

        await postgresPool.query(
          `
            UPDATE "ImportBatch"
            SET "status" = 'FAILED'
            WHERE "id" = $1
          `,
          [importBatchId]
        );

        res.status(503).json({
          success: false,
          message: "Import batch created, but the job could not be queued.",
          importBatchId,
        });
        return;
      }

      // Step 4: Return upload confirmation
      res.status(202).json({
        success: true,
        message: "Excel file uploaded and import job queued.",
        importBatchId,
        status: "QUEUED",
      });
    } catch (error) {
      console.error("Import upload error:", error);

      if (!importBatchId) {
        await removeFile(file.path);
      }

      res.status(500).json({
        success: false,
        message: "Unable to process the Excel upload.",
      });
    }
  }
);

// Handle Multer errors
const uploadErrorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;

    res.status(status).json({
      success: false,
      message: error.message,
    });
    return;
  }

  if (
    error instanceof Error &&
    error.message === "Only .xlsx files are allowed."
  ) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("Upload middleware error:", error);

  res.status(500).json({
    success: false,
    message: "An unexpected upload error occurred.",
  });
};

router.use(uploadErrorHandler);

export default router;