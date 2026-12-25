
import express from "express";
import prisma from "./config/database.js";
import importRoutes from "./routes/import.routes.js";
import stockMovementRoutes from "./routes/stock-movement.routes.js";
import receiptRoutes from "./routes/receipt.routes.js";

// Week 3: Stock Transfer routes
import stockTransferRoutes, {
  stockRouter,
} from "./routes/stock-transfer.routes.js";

const app = express();
const PORT = 5000;

app.use(express.json());

// Existing team routes
app.use("/api/imports", importRoutes);
app.use("/api/stock-movements", stockMovementRoutes);
app.use("/api/v1/receipts", receiptRoutes);

// Week 3: Stock Transfer routes
app.use("/api/v1/transfers", stockTransferRoutes);
app.use("/api/v1/stock", stockRouter);

// Welcome API
app.get("/", (req, res) => {
  res.send("Welcome to StockRoom Backend!");
});

// Backend health check
app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    message: "StockRoom backend is running successfully",
  });
});

// Database health check
app.get("/health/database", async (req, res) => {
  try {
    await prisma.query(
      prisma.raw.sql`SELECT 1 AS result`.returnsRow({ result: "pg/int4@1" }).build()
    );

    res.json({
      status: "OK",
      database: "PostgreSQL connected successfully",
    });
  } catch (error) {
    console.error("Database connection failed:", error);

    res.status(500).json({
      status: "ERROR",
      database: "PostgreSQL connection failed",
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`StockRoom backend running at http://localhost:${PORT}`);
});
