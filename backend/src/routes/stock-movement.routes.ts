
import { Router } from "express";
import { postgresPool } from "../config/postgres.js";
import { io } from "../server.js";

const router = Router();

const movementTypes = ["IN", "OUT", "ADJUSTMENT"] as const;

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Validate positive integer query parameters.
function parsePositiveInteger(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) ? parsed : null;
}

// Validate dates in YYYY-MM-DD format.
function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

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

    if (currentQuantity < 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Insufficient stock. Stock cannot become negative.",
        availableQuantity: previousQuantity,
      });
    }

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

    io.emit("stock-updated", { itemVariantId: itemId, siteId: locationId, currentQuantity });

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
// Fetch movement history with filters, pagination and running balance.
router.get("/", async (req, res) => {
  try {
    const {
      itemVariantId,
      siteId,
      type: rawType,
      fromDate: rawFromDate,
      toDate: rawToDate,
      page: pageQuery,
      limit: limitQuery,
    } = req.query;

    // Reject query parameters that are not single strings.
    const queryValues = [
      itemVariantId,
      siteId,
      rawType,
      rawFromDate,
      rawToDate,
      pageQuery,
      limitQuery,
    ];

    if (queryValues.some(
      (value) => value !== undefined && typeof value !== "string"
    )) {
      return res.status(400).json({
        message: "Query parameters must contain single values.",
      });
    }

    // Narrow these query parameters to strings for TypeScript.
    const type = typeof rawType === "string" ? rawType : undefined;
    const fromDate =
      typeof rawFromDate === "string" ? rawFromDate : undefined;
    const toDate =
      typeof rawToDate === "string" ? rawToDate : undefined;

    // Validate item filter.
    let itemId: number | undefined;

    if (itemVariantId !== undefined) {
      const parsed = parsePositiveInteger(itemVariantId);

      if (parsed === null) {
        return res.status(400).json({
          message: "itemVariantId must be a positive integer.",
        });
      }

      itemId = parsed;
    }

    // Validate site filter.
    let locationId: number | undefined;

    if (siteId !== undefined) {
      const parsed = parsePositiveInteger(siteId);

      if (parsed === null) {
        return res.status(400).json({
          message: "siteId must be a positive integer.",
        });
      }

      locationId = parsed;
    }

    // Validate movement type.
    if (
      type !== undefined &&
      !movementTypes.includes(type as typeof movementTypes[number])
    ) {
      return res.status(400).json({
        message: "type must be IN, OUT, or ADJUSTMENT.",
      });
    }

    // Validate date filters.
    if (
      fromDate !== undefined &&
      !isValidDate(fromDate)
    ) {
      return res.status(400).json({
        message: "fromDate must be a valid date in YYYY-MM-DD format.",
      });
    }

    if (
      toDate !== undefined &&
      !isValidDate(toDate)
    ) {
      return res.status(400).json({
        message: "toDate must be a valid date in YYYY-MM-DD format.",
      });
    }

    if (
      fromDate !== undefined &&
      toDate !== undefined &&
      fromDate > toDate
    ) {
      return res.status(400).json({
        message: "fromDate cannot be later than toDate.",
      });
    }

    // Validate pagination.
    const page = pageQuery === undefined
      ? DEFAULT_PAGE
      : parsePositiveInteger(pageQuery);

    const limit = limitQuery === undefined
      ? DEFAULT_LIMIT
      : parsePositiveInteger(limitQuery);

    if (page === null) {
      return res.status(400).json({
        message: "page must be a positive integer.",
      });
    }

    if (limit === null || limit > MAX_LIMIT) {
      return res.status(400).json({
        message: `limit must be between 1 and ${MAX_LIMIT}.`,
      });
    }

    const offset = (page - 1) * limit;

    if (!Number.isSafeInteger(offset)) {
      return res.status(400).json({
        message: "Requested page is too large.",
      });
    }

    // Build safe, parameterized SQL filters.
    const conditions: string[] = [];
    const values: (number | string)[] = [];

    if (itemId !== undefined) {
      values.push(itemId);
      conditions.push(`"itemVariantId" = $${values.length}`);
    }

    if (locationId !== undefined) {
      values.push(locationId);
      conditions.push(`"siteId" = $${values.length}`);
    }

    if (type !== undefined) {
      values.push(type);
      conditions.push(`type = $${values.length}`);
    }

    if (fromDate !== undefined) {
      values.push(`${fromDate}T00:00:00.000Z`);
      conditions.push(`"createdAt" >= $${values.length}::timestamptz`);
    }

    if (toDate !== undefined) {
      const nextDay = new Date(
        new Date(`${toDate}T00:00:00.000Z`).getTime() +
        24 * 60 * 60 * 1000
      ).toISOString();

      values.push(nextDay);
      conditions.push(`"createdAt" < $${values.length}::timestamptz`);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    // Calculate running balances over ALL movements first.
    // Filtering and pagination happen only after that calculation.
    const historyQuery = `
      WITH movement_history AS (
        SELECT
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
      )
    `;

    // Get the total number of matching records.
    const countResult = await postgresPool.query(
      `${historyQuery}
       SELECT COUNT(*)::int AS total
       FROM movement_history
       ${whereClause}`,
      values
    );

    const totalRecords = Number(countResult.rows[0].total);
    const totalPages = Math.ceil(totalRecords / limit);

    // Add pagination parameters.
    const dataValues = [...values, limit, offset];
    const limitParameter = values.length + 1;
    const offsetParameter = values.length + 2;

    // Fetch the requested page.
    const result = await postgresPool.query(
      `${historyQuery}
       SELECT *
       FROM movement_history
       ${whereClause}
       ORDER BY "createdAt" DESC, id DESC
       LIMIT $${limitParameter}
       OFFSET $${offsetParameter}`,
      dataValues
    );

    return res.json({
      data: result.rows,
      pagination: {
        page,
        limit,
        totalRecords,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && page <= totalPages,
      },
    });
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
