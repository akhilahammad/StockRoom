import multer from "multer";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { extname, resolve } from "node:path";

// Upload directory: backend/tmp/incoming
const uploadDir = resolve(process.cwd(), "tmp", "incoming");

// Create directory if it does not exist
mkdirSync(uploadDir, { recursive: true });

// Configure disk storage
const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadDir);
  },

  filename: (_req, file, callback) => {
    callback(null, `${randomUUID()}.xlsx`);
  },
});

// Configure Excel file upload
export const uploadExcel = multer({
  storage,

  fileFilter: (_req, file, callback) => {
    const extension = extname(file.originalname).toLowerCase();

    if (extension !== ".xlsx") {
      callback(new Error("Only .xlsx files are allowed."));
      return;
    }

    callback(null, true);
  },

  limits: {
    fileSize: 50 * 1024 * 1024, // Maximum 50 MB
    files: 1,
  },
}).single("file");