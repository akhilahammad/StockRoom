
import { Router } from "express";
import { postgresPool } from "../config/postgres.js";

const router = Router();

const movementTypes = ["IN", "OUT", "ADJUSTMENT"] as const;

// POST /api/stock-movements
// Record a new stock movement. Existing movements are never updated.
router.post("/", async (req, res) => {
  const {
    itemVariantId,
    siteId,
    userId,
    quantity,
    type,
    reason,
  } = req.body;

  const itemId = Number(itemVariantId);
  const locationId = Number(siteId);
  const actorId = Number(userId);
  const amount = Number(quantity);
  const movementType = String(type ?? "");
  const movementReason = String(reason ?? "").trim();

  if (
    !Number.isInteger(itemId) || itemId <= 0 ||
    !Number.isInteger(locationId) || locationId <= 0 ||
    !Number.isInteger(actorId) || actorId <= 0 ||
    !Number.isInteger(amount) || amount === 0 ||
    !movementTypes.includes(movementType as typeof movementTypes[number]) ||
    !movementReason
  ) {
    return res.status(400).json({
      message: "Invalid movement details.",
    });
  }

  if (
    (movementType === "IN" || movementType === "OUT") &&
    amount < 0
  ) {
    return res.status(400).json({
      message: "IN and OUT quantities must be positive. ADJUSTMENT can be positive or negative.",
    });
  }

  const client = await postgresPool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    // Lock the item row to prevent concurrent stock changes
    // for the same item from losing each other's entries.
    const ownership = await client.query(
      `SELECT iv.id
       FROM "ItemVariant" iv
       JOIN "Site" s
         ON s.id = $2
        AND s."companyId" = iv."companyId"
       WHERE iv.id = $1
       FOR UPDATE OF iv`,
      [itemId, locationId]
    );

    if (ownership.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Item variant and site do not belong to the same company.",
      });
    }

    // Confirm that the actor exists.
    const user = await client.query(
      `SELECT id FROM "User" WHERE id = $1`,
      [actorId]
    );

    if (user.rowCount === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "User not found.",
      });
    }

    // Calculate the current stock from the movement ledger.
    const balanceResult = await client.query(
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
      [itemId, locationId]
    );

    const previousQuantity = Number(
      balanceResult.rows[0].quantity
    );

    let change = amount;

    if (movementType === "OUT") {
      change = -amount;
    }

    const currentQuantity = previousQuantity + change;

    // Stock must never become negative.
    if (currentQuantity < 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Insufficient stock. Stock cannot become negative.",
        availableQuantity: previousQuantity,
      });
    }

    // Append a new movement. Never update an existing movement.
    const movementResult = await client.query(
      `INSERT INTO "StockMovement"
        ("itemVariantId", "siteId", "userId",
         quantity, type, reason, "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       RETURNING *`,
      [
        itemId,
        locationId,
        actorId,
        amount,
        movementType,
        movementReason,
      ]
    );

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      message: "Stock movement recorded successfully.",
      movement: movementResult.rows[0],
      previousQuantity,
      currentQuantity,
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Transaction rollback failed:", rollbackError);
      }
    }

    console.error("Stock movement error:", error);

    return res.status(500).json({
      message: "Failed to record stock movement.",
    });
  } finally {
    client.release();
  }
});

// GET /api/stock-movements
// Fetch movement history with a running stock balance.
router.get("/", async (_req, res) => {
  try {
    const result = await postgresPool.query(
      `SELECT
         m.*,
         SUM(
           CASE
             WHEN m.type = 'IN' THEN m.quantity
             WHEN m.type = 'OUT' THEN -m.quantity
             ELSE m.quantity
           END
         ) OVER (
           PARTITION BY m."itemVariantId", m."siteId"
           ORDER BY m."createdAt", m.id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
         ) AS "runningBalance"
       FROM "StockMovement" m
       ORDER BY m."createdAt" DESC, m.id DESC`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("Stock movement history error:", error);

    return res.status(500).json({
      message: "Failed to fetch movement history.",
    });
  }
});

// GET /api/stock-movements/balances
// Stock on hand is calculated only by summing StockMovement records.
router.get("/balances", async (_req, res) => {
  try {
    const result = await postgresPool.query(
      `SELECT
         m."itemVariantId",
         iv.name AS "itemName",
         iv."itemCode",
         m."siteId",
         s.name AS "siteName",
         SUM(
           CASE
             WHEN m.type = 'IN' THEN m.quantity
             WHEN m.type = 'OUT' THEN -m.quantity
             ELSE m.quantity
           END
         )::int AS quantity
       FROM "StockMovement" m
       JOIN "ItemVariant" iv
         ON iv.id = m."itemVariantId"
       JOIN "Site" s
         ON s.id = m."siteId"
       GROUP BY
         m."itemVariantId",
         iv.name,
         iv."itemCode",
         m."siteId",
         s.name
       ORDER BY iv.name, s.name`
    );

    return res.json(result.rows);
  } catch (error) {
    console.error("Stock balance error:", error);

    return res.status(500).json({
      message: "Failed to fetch stock balances.",
    });
  }
});

// Movements are immutable. Reject attempts to modify or delete them.
router.put("/:id", (_req, res) => {
  return res.status(405).json({
    message: "Stock movements cannot be updated. Create a new movement instead.",
  });
});

router.patch("/:id", (_req, res) => {
  return res.status(405).json({
    message: "Stock movements cannot be updated. Create a new movement instead.",
  });
});

router.delete("/:id", (_req, res) => {
  return res.status(405).json({
    message: "Stock movements cannot be deleted.",
  });
});

export default router;
