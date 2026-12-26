
import { Router } from "express";
import type { PoolClient } from "pg";

import { postgresPool } from "../config/postgres.js";

import {
  requireDevImportAuth,
  type ImportIdentity,
} from "../middlewares/dev-import-auth.js";

const router = Router();

interface ReceiptLineInput {
  purchaseOrderLineId: number;
  receivedQuantity: number;
  serialNumbers?: string[];
}

router.post("/", requireDevImportAuth, async (req, res) => {
  const identity = res.locals.importIdentity as ImportIdentity | undefined;

  if (!identity) {
    return res.status(401).json({
      message: "Authentication required.",
    });
  }

  const { purchaseOrderId, lines } = req.body ?? {};

  if (
    !Number.isSafeInteger(purchaseOrderId) ||
    purchaseOrderId <= 0
  ) {
    return res.status(400).json({
      message: "A valid purchaseOrderId is required.",
    });
  }

  if (!Array.isArray(lines) || lines.length === 0) {
    return res.status(400).json({
      message: "At least one receipt line is required.",
    });
  }

  const seenLineIds = new Set<number>();
  const seenSerialNumbers = new Set<string>();

  for (const line of lines as ReceiptLineInput[]) {
    if (
      !line ||
      typeof line !== "object" ||
      !Number.isSafeInteger(line.purchaseOrderLineId) ||
      line.purchaseOrderLineId <= 0 ||
      !Number.isSafeInteger(line.receivedQuantity) ||
      line.receivedQuantity <= 0
    ) {
      return res.status(400).json({
        message: "Each line needs a valid ID and positive received quantity.",
      });
    }

    if (seenLineIds.has(line.purchaseOrderLineId)) {
      return res.status(400).json({
        message: "Duplicate purchase order lines are not allowed.",
      });
    }

    seenLineIds.add(line.purchaseOrderLineId);

    if (line.serialNumbers !== undefined) {
      if (
        !Array.isArray(line.serialNumbers) ||
        line.serialNumbers.length > line.receivedQuantity ||
        line.serialNumbers.some(
          (serial) =>
            typeof serial !== "string" || serial.trim().length === 0
        )
      ) {
        return res.status(400).json({
          message: "Invalid serial numbers for a receipt line.",
        });
      }

      for (const serial of line.serialNumbers) {
        const normalizedSerial = serial.trim();

        if (seenSerialNumbers.has(normalizedSerial)) {
          return res.status(400).json({
            message: "Duplicate serial numbers are not allowed.",
          });
        }

        seenSerialNumbers.add(normalizedSerial);
      }
    }
  }

  let client: PoolClient | undefined;
  let transactionStarted = false;

  try {
    const db = await postgresPool.connect();
    client = db;

    await db.query("BEGIN");
    transactionStarted = true;

    // 1. Lock and find the purchase order.
    const purchaseOrderResult = await db.query(
      `SELECT
         po.id,
         po."companyId",
         po."siteId",
         po.status,
         s."companyId" AS "siteCompanyId"
       FROM "PurchaseOrder" po
       JOIN "Site" s ON s.id = po."siteId"
       WHERE po.id = $1
         AND po."companyId" = $2
       FOR UPDATE OF po`,
      [purchaseOrderId, identity.companyId]
    );

    if (purchaseOrderResult.rowCount === 0) {
      await db.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Purchase order not found for this company.",
      });
    }

    const purchaseOrder = purchaseOrderResult.rows[0];

    if (purchaseOrder.siteCompanyId !== identity.companyId) {
      await db.query("ROLLBACK");
      transactionStarted = false;

      return res.status(403).json({
        message: "The purchase order site does not belong to this company.",
      });
    }

    if (purchaseOrder.status === "COMPLETED") {
      await db.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "This purchase order is already completed.",
      });
    }

    // 2. Confirm that the receiving user exists.
    const userResult = await db.query(
      `SELECT id FROM "User" WHERE id = $1`,
      [identity.userId]
    );

    if (userResult.rowCount === 0) {
      await db.query("ROLLBACK");
      transactionStarted = false;

      return res.status(401).json({
        message: "Receiving user does not exist.",
      });
    }

    // 3. Find and lock the requested purchase order lines.
    const lineIds = (lines as ReceiptLineInput[]).map(
      (line) => line.purchaseOrderLineId
    );

    const purchaseOrderLinesResult = await db.query(
      `SELECT
         pol.id,
         pol."purchaseOrderId",
         pol."itemVariantId",
         pol."orderedQuantity",
         pol."receivedQuantity",
         iv.category,
         iv."companyId" AS "itemCompanyId"
       FROM "PurchaseOrderLine" pol
       JOIN "ItemVariant" iv
         ON iv.id = pol."itemVariantId"
       WHERE pol.id = ANY($1::int[])
         AND pol."purchaseOrderId" = $2
       FOR UPDATE OF pol`,
      [lineIds, purchaseOrderId]
    );

    if (purchaseOrderLinesResult.rowCount !== lines.length) {
      await db.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "One or more purchase order lines are invalid.",
      });
    }

    // 4. Check product company ownership.
    const invalidCompanyLine = purchaseOrderLinesResult.rows.find(
      (line) => line.itemCompanyId !== identity.companyId
    );

    if (invalidCompanyLine) {
      await db.query("ROLLBACK");
      transactionStarted = false;

      return res.status(403).json({
        message: "A product does not belong to this company.",
      });
    }

    // 5. Validate remaining quantities and product categories.
    for (const inputLine of lines as ReceiptLineInput[]) {
      const databaseLine = purchaseOrderLinesResult.rows.find(
        (line) => line.id === inputLine.purchaseOrderLineId
      );

      if (!databaseLine) {
        await db.query("ROLLBACK");
        transactionStarted = false;

        return res.status(400).json({
          message: "Purchase order line not found.",
        });
      }

      const remainingQuantity =
        databaseLine.orderedQuantity - databaseLine.receivedQuantity;

      if (inputLine.receivedQuantity > remainingQuantity) {
        await db.query("ROLLBACK");
        transactionStarted = false;

        return res.status(409).json({
          message: "Received quantity exceeds the remaining ordered quantity.",
          orderedQuantity: databaseLine.orderedQuantity,
          alreadyReceived: databaseLine.receivedQuantity,
          remainingQuantity,
          requestedQuantity: inputLine.receivedQuantity,
        });
      }

      if (
        databaseLine.category === "ACCESSORY" &&
        inputLine.serialNumbers &&
        inputLine.serialNumbers.length > 0
      ) {
        await db.query("ROLLBACK");
        transactionStarted = false;

        return res.status(400).json({
          message: "Accessories do not require serial numbers.",
        });
      }
    }

    // 6. Create the GoodsReceipt header.
    const receiptResult = await db.query(
      `INSERT INTO "GoodsReceipt"
         ("companyId", "purchaseOrderId", "receivedById")
       VALUES ($1, $2, $3)
       RETURNING id, "receivedAt"`,
      [
        identity.companyId,
        purchaseOrderId,
        identity.userId,
      ]
    );

    const goodsReceiptId = receiptResult.rows[0].id;

    // 7. Process every received product line.
    for (const inputLine of lines as ReceiptLineInput[]) {
      const databaseLine = purchaseOrderLinesResult.rows.find(
        (line) => line.id === inputLine.purchaseOrderLineId
      );

      if (!databaseLine) {
        throw new Error("Purchase order line disappeared during processing.");
      }

      const goodsReceiptLineResult = await db.query(
        `INSERT INTO "GoodsReceiptLine"
           ("goodsReceiptId", "purchaseOrderLineId", "receivedQuantity")
         VALUES ($1, $2, $3)
         RETURNING id`,
        [
          goodsReceiptId,
          inputLine.purchaseOrderLineId,
          inputLine.receivedQuantity,
        ]
      );

      const goodsReceiptLineId = goodsReceiptLineResult.rows[0].id;

      // Update the quantity received against this purchase order line.
      await db.query(
        `UPDATE "PurchaseOrderLine"
         SET "receivedQuantity" = "receivedQuantity" + $1
         WHERE id = $2`,
        [
          inputLine.receivedQuantity,
          inputLine.purchaseOrderLineId,
        ]
      );

      const isSerialTracked = [
        "MOBILE",
        "LAPTOP",
        "TELEVISION",
      ].includes(databaseLine.category);

      if (isSerialTracked) {
        const serialNumbers = (inputLine.serialNumbers ?? []).map(
          (serial) => serial.trim()
        );

        // Create one SerialUnit and one IN movement per physical unit.
        for (let i = 0; i < inputLine.receivedQuantity; i++) {
          const serialNumber = serialNumbers[i] ?? null;

          const state = serialNumber
            ? "AVAILABLE"
            : "TO_BE_CAPTURED";

          const serialUnitResult = await db.query(
            `INSERT INTO "SerialUnit"
               ("companyId", "itemVariantId", "goodsReceiptLineId",
                "serialNumber", "state", "siteId")
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id`,
            [
              identity.companyId,
              databaseLine.itemVariantId,
              goodsReceiptLineId,
              serialNumber,
              state,
              purchaseOrder.siteId,
            ]
          );

          const serialUnitId = serialUnitResult.rows[0].id;

          await db.query(
            `INSERT INTO "StockMovement"
               ("itemVariantId", "siteId", "userId",
                "goodsReceiptLineId", "serialUnitId",
                "quantity", "type", "reason")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              databaseLine.itemVariantId,
              purchaseOrder.siteId,
              identity.userId,
              goodsReceiptLineId,
              serialUnitId,
              1,
              "IN",
              `Goods receipt #${goodsReceiptId}`,
            ]
          );
        }
      } else {
        // Accessories are quantity-tracked, not serial-tracked.
        await db.query(
          `INSERT INTO "StockMovement"
             ("itemVariantId", "siteId", "userId",
              "goodsReceiptLineId", "quantity", "type", "reason")
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            databaseLine.itemVariantId,
            purchaseOrder.siteId,
            identity.userId,
            goodsReceiptLineId,
            inputLine.receivedQuantity,
            "IN",
            `Goods receipt #${goodsReceiptId}`,
          ]
        );
      }
    }

    // 8. Determine whether the purchase order is fully received.
    const remainingLinesResult = await db.query(
      `SELECT COUNT(*)::int AS "remainingCount"
       FROM "PurchaseOrderLine"
       WHERE "purchaseOrderId" = $1
         AND "receivedQuantity" < "orderedQuantity"`,
      [purchaseOrderId]
    );

    const allLinesReceived =
      remainingLinesResult.rows[0].remainingCount === 0;

    const newStatus = allLinesReceived
      ? "COMPLETED"
      : "PARTIALLY_RECEIVED";

    await db.query(
      `UPDATE "PurchaseOrder"
       SET status = $1
       WHERE id = $2`,
      [newStatus, purchaseOrderId]
    );

    // 9. Commit all receiving operations together.
    await db.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      message: "Goods receipt created successfully.",
      goodsReceiptId,
      purchaseOrderId,
      siteId: purchaseOrder.siteId,
      receivedAt: receiptResult.rows[0].receivedAt,
      status: newStatus,
      lines: (lines as ReceiptLineInput[]).map((line) => ({
        purchaseOrderLineId: line.purchaseOrderLineId,
        receivedQuantity: line.receivedQuantity,
      })),
    });
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Transaction rollback failed:", rollbackError);
      }
    }

    console.error("Receipt transaction error:", error);

    const databaseError = error as { code?: string };

    if (databaseError.code === "23505") {
      return res.status(409).json({
        message: "A serial number already exists for this company.",
      });
    }

    return res.status(500).json({
      message: "Failed to create goods receipt.",
    });
  } finally {
    client?.release();
  }
});

export default router;
