import "dotenv/config";
import type { RequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";

export interface ImportIdentity {
  userId: number;
  companyId: number;
}

export const requireDevImportAuth: RequestHandler = (
  req,
  res,
  next
) => {
  // Never allow this development middleware in production
  if (process.env.NODE_ENV === "production") {
    res.status(403).json({
      success: false,
      message: "Development authentication is disabled in production.",
    });
    return;
  }

  // Explicitly enable development import authentication
  if (process.env.DEV_IMPORT_ENABLED !== "true") {
    res.status(503).json({
      success: false,
      message: "Development import authentication is disabled.",
    });
    return;
  }

  const expectedToken = process.env.DEV_IMPORT_TOKEN;
  const userId = Number(process.env.DEV_IMPORT_USER_ID);
  const companyId = Number(process.env.DEV_IMPORT_COMPANY_ID);

  // Validate server configuration
  if (
    !expectedToken ||
    expectedToken.length < 32 ||
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    !Number.isSafeInteger(companyId) ||
    companyId <= 0
  ) {
    res.status(500).json({
      success: false,
      message: "Development import authentication is misconfigured.",
    });
    return;
  }

  // Read token from request header
  const suppliedToken = req.header("x-dev-import-token");

  if (!suppliedToken) {
    res.status(401).json({
      success: false,
      message: "Import authentication token is required.",
    });
    return;
  }

  const expectedBuffer = Buffer.from(expectedToken, "utf8");
  const suppliedBuffer = Buffer.from(suppliedToken, "utf8");

  // Compare tokens safely
  if (
    expectedBuffer.length !== suppliedBuffer.length ||
    !timingSafeEqual(expectedBuffer, suppliedBuffer)
  ) {
    res.status(401).json({
      success: false,
      message: "Invalid import authentication token.",
    });
    return;
  }

  // Attach development identity for the upload route
  res.locals.importIdentity = {
    userId,
    companyId,
  } satisfies ImportIdentity;

  next();
};