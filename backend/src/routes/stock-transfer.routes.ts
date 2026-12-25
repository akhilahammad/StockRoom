import { Router } from "express";
import { postgresPool } from "../config/postgres.js";

const router = Router();
export const stockRouter = Router();

type TransferStatus = "DRAFT" | "DISPATCHED" | "RECEIVED";

interface TransferRow {
  id: number;
  itemVariantId: number;
  sourceSiteId: number;
  destinationSiteId: number;
  quantity: number;
  status: TransferStatus;
  createdById: number;
}

async function getStockBalance(
  client: any,
  itemVariantId: number,
  siteId: number
): Promise<number> {
  const result = await client.query(
    `SELECT COALESCE(
       SUM(
         CASE
           WHEN type = 'IN' THEN quantity
           WHEN type = 'OUT' THEN -quantity
           ELSE quantity
         END
       ), 0
     )::int AS quantity
     FROM "StockMovement"
     WHERE "itemVariantId" = $1
       AND "siteId" = $2`,
    [itemVariantId, siteId]
  );

  return Number(result.rows[0].quantity);
}

// Validate that the item and both sites belong to the same company.
// Also lock the item row to serialize stock changes.
async function lockTransferOwnership(
  client: any,
  transfer: TransferRow
): Promise<boolean> {
  const result = await client.query(
    `SELECT iv.id
     FROM "ItemVariant" iv
     JOIN "Site" source
       ON source.id = $2
      AND source."companyId" = iv."companyId"
     JOIN "Site" destination
       ON destination.id = $3
      AND destination."companyId" = iv."companyId"
     WHERE iv.id = $1
     FOR UPDATE OF iv`,
    [
      transfer.itemVariantId,
      transfer.sourceSiteId,
      transfer.destinationSiteId,
    ]
  );

  return result.rowCount > 0;
}

// POST /api/v1/transfers
// Create a draft transfer. Drafts do not change stock.
router.post("/", async (req, res) => {
  const itemVariantId = Number(req.body.itemVariantId);
  const sourceSiteId = Number(req.body.sourceSiteId);
  const destinationSiteId = Number(req.body.destinationSiteId);
  const quantity = Number(req.body.quantity);
  const createdById = Number(req.body.createdById ?? req.body.userId);

  if (
    !Number.isInteger(itemVariantId) || itemVariantId <= 0 ||
    !Number.isInteger(sourceSiteId) || sourceSiteId <= 0 ||
    !Number.isInteger(destinationSiteId) || destinationSiteId <= 0 ||
    !Number.isInteger(quantity) || quantity <= 0 ||
    !Number.isInteger(createdById) || createdById <= 0
  ) {
    return res.status(400).json({
      message: "Provide valid itemVariantId, sourceSiteId, destinationSiteId, quantity and createdById.",
    });
  }

  if (sourceSiteId === destinationSiteId) {
    return res.status(400).json({
      message: "Source site and destination site must be different.",
    });
  }

  try {
    const ownership = await postgresPool.query(
      `SELECT iv.id
       FROM "ItemVariant" iv
       JOIN "Site" source
         ON source.id = $2
        AND source."companyId" = iv."companyId"
       JOIN "Site" destination
         ON destination.id = $3
        AND destination."companyId" = iv."companyId"
       WHERE iv.id = $1`,
      [itemVariantId, sourceSiteId, destinationSiteId]
    );

    if (ownership.rowCount === 0) {
      return res.status(400).json({
        message: "Item variant and both sites must belong to the same company.",
      });
    }

    const user = await postgresPool.query(
      `SELECT id FROM "User" WHERE id = $1`,
      [createdById]
    );

    if (user.rowCount === 0) {
      return res.status(400).json({
        message: "Creator user not found.",
      });
    }

    const result = await postgresPool.query(
      `INSERT INTO "StockTransfer"
        ("itemVariantId", "sourceSiteId", "destinationSiteId",
         quantity, status, "createdById", "createdAt")
       VALUES ($1, $2, $3, $4, 'DRAFT', $5, NOW())
       RETURNING *`,
      [
        itemVariantId,
        sourceSiteId,
        destinationSiteId,
        quantity,
        createdById,
      ]
    );

    return res.status(201).json({
      message: "Draft transfer created successfully.",
      transfer: result.rows[0],
    });
  } catch (error) {
    console.error("Create transfer error:", error);

    return res.status(500).json({
      message: "Failed to create transfer.",
    });
  }
});

// POST /api/v1/transfers/:id/dispatch
// Deduct stock from source and mark the transfer as DISPATCHED.
router.post("/:id/dispatch", async (req, res) => {
  const transferId = Number(req.params.id);

  if (!Number.isInteger(transferId) || transferId <= 0) {
    return res.status(400).json({ message: "Invalid transfer ID." });
  }

  const client = await postgresPool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const transferResult = await client.query(
      `SELECT *
       FROM "StockTransfer"
       WHERE id = $1
       FOR UPDATE`,
      [transferId]
    );

    if (transferResult.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(404).json({ message: "Transfer not found." });
    }

    const transfer = transferResult.rows[0] as TransferRow;

    if (transfer.status !== "DRAFT") {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(409).json({
        message: `Cannot dispatch a transfer with status ${transfer.status}. Only DRAFT transfers can be dispatched.`,
      });
    }

    const ownershipValid = await lockTransferOwnership(client, transfer);

    if (!ownershipValid) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Item variant and both sites must belong to the same company.",
      });
    }

    const availableQuantity = await getStockBalance(
      client,
      transfer.itemVariantId,
      transfer.sourceSiteId
    );

    if (availableQuantity < transfer.quantity) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(409).json({
        message: "Insufficient stock at the source site.",
        availableQuantity,
        requestedQuantity: transfer.quantity,
      });
    }

    const movement = await client.query(
      `INSERT INTO "StockMovement"
        ("itemVariantId", "siteId", "userId",
         quantity, type, reason, "createdAt")
       VALUES ($1, $2, $3, $4, 'OUT', $5, NOW())
       RETURNING *`,
      [
        transfer.itemVariantId,
        transfer.sourceSiteId,
        transfer.createdById,
        transfer.quantity,
        `Transfer #${transfer.id} dispatched to site ${transfer.destinationSiteId}`,
      ]
    );

    const updated = await client.query(
      `UPDATE "StockTransfer"
       SET status = 'DISPATCHED',
           "dispatchedAt" = NOW()
       WHERE id = $1
       RETURNING *`,
      [transferId]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.json({
      message: "Transfer dispatched successfully.",
      transfer: updated.rows[0],
      stockMovement: movement.rows[0],
      inTransitQuantity: transfer.quantity,
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Dispatch rollback failed:", rollbackError);
      }
    }

    console.error("Dispatch transfer error:", error);

    return res.status(500).json({
      message: "Failed to dispatch transfer.",
    });
  } finally {
    client.release();
  }
});

// POST /api/v1/transfers/:id/receive
// Add stock to destination and mark the transfer as RECEIVED.
router.post("/:id/receive", async (req, res) => {
  const transferId = Number(req.params.id);

  if (!Number.isInteger(transferId) || transferId <= 0) {
    return res.status(400).json({ message: "Invalid transfer ID." });
  }

  const client = await postgresPool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const transferResult = await client.query(
      `SELECT *
       FROM "StockTransfer"
       WHERE id = $1
       FOR UPDATE`,
      [transferId]
    );

    if (transferResult.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(404).json({ message: "Transfer not found." });
    }

    const transfer = transferResult.rows[0] as TransferRow;

    if (transfer.status !== "DISPATCHED") {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(409).json({
        message: `Cannot receive a transfer with status ${transfer.status}. Only DISPATCHED transfers can be received.`,
      });
    }

    const ownershipValid = await lockTransferOwnership(client, transfer);

    if (!ownershipValid) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Item variant and both sites must belong to the same company.",
      });
    }

    const movement = await client.query(
      `INSERT INTO "StockMovement"
        ("itemVariantId", "siteId", "userId",
         quantity, type, reason, "createdAt")
       VALUES ($1, $2, $3, $4, 'IN', $5, NOW())
       RETURNING *`,
      [
        transfer.itemVariantId,
        transfer.destinationSiteId,
        transfer.createdById,
        transfer.quantity,
        `Transfer #${transfer.id} received from site ${transfer.sourceSiteId}`,
      ]
    );

    const updated = await client.query(
      `UPDATE "StockTransfer"
       SET status = 'RECEIVED',
           "receivedAt" = NOW()
       WHERE id = $1
       RETURNING *`,
      [transferId]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.json({
      message: "Transfer received successfully.",
      transfer: updated.rows[0],
      stockMovement: movement.rows[0],
      inTransitQuantity: 0,
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Receive rollback failed:", rollbackError);
      }
    }

    console.error("Receive transfer error:", error);

    return res.status(500).json({
      message: "Failed to receive transfer.",
    });
  } finally {
    client.release();
  }
});

// GET /api/v1/transfers
// List transfers with item and site details.
router.get("/", async (_req, res) => {
  try {
    const result = await postgresPool.query(
      `SELECT
         t.*,
         iv.name AS "itemName",
         iv."itemCode",
         source.name AS "sourceSiteName",
         destination.name AS "destinationSiteName",
         u.name AS "createdByName"
       FROM "StockTransfer" t
       JOIN "ItemVariant" iv ON iv.id = t."itemVariantId"
       JOIN "Site" source ON source.id = t."sourceSiteId"
       JOIN "Site" destination ON destination.id = t."destinationSiteId"
       JOIN "User" u ON u.id = t."createdById"
       ORDER BY t."createdAt" DESC, t.id DESC`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("List transfers error:", error);

    return res.status(500).json({
      message: "Failed to fetch transfers.",
    });
  }
});

// GET /api/v1/transfers/in-transit
router.get("/in-transit", async (_req, res) => {
  try {
    const result = await postgresPool.query(
      `SELECT
         t.id AS "transferId",
         t."itemVariantId",
         iv.name AS "itemName",
         iv."itemCode",
         t."sourceSiteId",
         source.name AS "sourceSiteName",
         t."destinationSiteId",
         destination.name AS "destinationSiteName",
         t.quantity,
         t."dispatchedAt"
       FROM "StockTransfer" t
       JOIN "ItemVariant" iv ON iv.id = t."itemVariantId"
       JOIN "Site" source ON source.id = t."sourceSiteId"
       JOIN "Site" destination ON destination.id = t."destinationSiteId"
       WHERE t.status = 'DISPATCHED'
       ORDER BY t."dispatchedAt" ASC, t.id ASC`
    );

    return res.json({
      totalTransfersInTransit: result.rowCount,
      totalQuantityInTransit: result.rows.reduce(
        (sum: number, transfer: { quantity: number }) =>
          sum + Number(transfer.quantity),
        0
      ),
      transfers: result.rows,
    });
  } catch (error) {
    console.error("In-transit stock error:", error);

    return res.status(500).json({
      message: "Failed to fetch in-transit stock.",
    });
  }
});

export default router;

// GET /api/v1/stock/in-transit
stockRouter.get("/in-transit", async (_req, res) => {
  try {
    const result = await postgresPool.query(
      `SELECT
         t."itemVariantId",
         iv.name AS "itemName",
         iv."itemCode",
         SUM(t.quantity)::int AS "quantityInTransit"
       FROM "StockTransfer" t
       JOIN "ItemVariant" iv ON iv.id = t."itemVariantId"
       WHERE t.status = 'DISPATCHED'
       GROUP BY t."itemVariantId", iv.name, iv."itemCode"
       ORDER BY iv.name`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("In-transit stock summary error:", error);

    return res.status(500).json({
      message: "Failed to fetch in-transit stock summary.",
    });
  }
});