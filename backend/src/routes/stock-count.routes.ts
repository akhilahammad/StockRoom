import { Router } from "express";
import { postgresPool } from "../config/postgres.js";

const router = Router();

// POST /api/stock-counts
// Record physical stock count. Differences require approval.
router.post("/", async (req, res) => {
  const itemVariantId = Number(req.body.itemVariantId);
  const siteId = Number(req.body.siteId);
  const userId = Number(req.body.userId);
  const countedQuantity = Number(req.body.countedQuantity);

  if (
    !Number.isInteger(itemVariantId) || itemVariantId <= 0 ||
    !Number.isInteger(siteId) || siteId <= 0 ||
    !Number.isInteger(userId) || userId <= 0 ||
    !Number.isInteger(countedQuantity) || countedQuantity < 0
  ) {
    return res.status(400).json({ message: "Invalid stock count details." });
  }

  const client = await postgresPool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const item = await client.query(
      `SELECT iv.id
       FROM "ItemVariant" iv
       JOIN "Site" s
         ON s.id = $2
        AND s."companyId" = iv."companyId"
       WHERE iv.id = $1
       FOR UPDATE OF iv`,
      [itemVariantId, siteId]
    );

    if (item.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({
        message: "Item variant and site do not belong to the same company.",
      });
    }

    const user = await client.query(
      `SELECT id FROM "User" WHERE id = $1`,
      [userId]
    );

    if (user.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({ message: "User not found." });
    }

    const balance = await client.query(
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
       WHERE "itemVariantId" = $1 AND "siteId" = $2`,
      [itemVariantId, siteId]
    );

    const systemQuantity = Number(balance.rows[0].quantity);
    const difference = countedQuantity - systemQuantity;
    const status = difference === 0 ? "COMPLETED" : "PENDING";

    const count = await client.query(
      `INSERT INTO "StockCount"
        ("itemVariantId", "siteId", "countedQuantity",
         "systemQuantity", difference, status, "countedById",
         "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING *`,
      [
        itemVariantId,
        siteId,
        countedQuantity,
        systemQuantity,
        difference,
        status,
        userId,
      ]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      message: difference === 0
        ? "Stock count completed. No adjustment needed."
        : "Stock count recorded. Approval is pending.",
      stockCount: count.rows[0],
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("Stock count error:", error);
    return res.status(500).json({ message: "Failed to record stock count." });
  } finally {
    client.release();
  }
});

// POST /api/stock-counts/:id/approve
// Approval creates an adjustment movement in the stock ledger.
router.post("/:id/approve", async (req, res) => {
  const countId = Number(req.params.id);
  const approvedById = Number(req.body.approvedById);

  if (
    !Number.isInteger(countId) || countId <= 0 ||
    !Number.isInteger(approvedById) || approvedById <= 0
  ) {
    return res.status(400).json({ message: "Invalid approval details." });
  }

  const client = await postgresPool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const countResult = await client.query(
      `SELECT * FROM "StockCount" WHERE id = $1 FOR UPDATE`,
      [countId]
    );

    if (countResult.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(404).json({ message: "Stock count not found." });
    }

    const count = countResult.rows[0];

    if (count.status !== "PENDING") {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({
        message: "Only pending stock counts can be approved.",
      });
    }

    const user = await client.query(
      `SELECT id FROM "User" WHERE id = $1`,
      [approvedById]
    );

    if (user.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({ message: "Approving user not found." });
    }

    const ownership = await client.query(
      `SELECT iv.id
       FROM "ItemVariant" iv
       JOIN "Site" s
         ON s.id = $2
        AND s."companyId" = iv."companyId"
       WHERE iv.id = $1
       FOR UPDATE OF iv`,
      [count.itemVariantId, count.siteId]
    );

    if (ownership.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({ message: "Invalid item and site." });
    }

    const balance = await client.query(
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
       WHERE "itemVariantId" = $1 AND "siteId" = $2`,
      [count.itemVariantId, count.siteId]
    );

    const currentQuantity = Number(balance.rows[0].quantity);
    const newQuantity = currentQuantity + Number(count.difference);

    if (newQuantity < 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(400).json({
        message: "Adjustment would make stock negative.",
        availableQuantity: currentQuantity,
      });
    }

    await client.query(
      `INSERT INTO "StockMovement"
        ("itemVariantId", "siteId", "userId",
         quantity, type, reason, "createdAt")
       VALUES ($1, $2, $3, $4, 'ADJUSTMENT', $5, NOW())`,
      [
        count.itemVariantId,
        count.siteId,
        approvedById,
        count.difference,
        "Approved stock count #" + count.id,
      ]
    );

    const updatedCount = await client.query(
      `UPDATE "StockCount"
       SET status = 'APPROVED',
           "approvedById" = $2,
           "approvedAt" = NOW()
       WHERE id = $1
       RETURNING *`,
      [countId, approvedById]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.json({
      message: "Stock count approved and adjustment recorded.",
      stockCount: updatedCount.rows[0],
      previousQuantity: currentQuantity,
      currentQuantity: newQuantity,
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("Stock count approval error:", error);
    return res.status(500).json({ message: "Failed to approve stock count." });
  } finally {
    client.release();
  }
});

export default router;
