
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { postgresPool } from "./config/postgres.js";
import importRoutes from "./routes/import.routes.js";
import stockMovementRoutes from "./routes/stock-movement.routes.js";
import stockCountRoutes from "./routes/stock-count.routes.js";
import receiptRoutes from "./routes/receipt.routes.js";

// Week 3: Stock Transfer routes
import stockTransferRoutes, {
  stockRouter,
} from "./routes/stock-transfer.routes.js";

const app = express();
const httpServer = createServer(app);

export const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

io.on("connection", (socket) => {
  console.log("Socket.io client connected:", socket.id);
});

const PORT = 5000;

app.use(express.json());

app.use("/api/imports", importRoutes);
app.use("/api/stock-movements", stockMovementRoutes);
app.use("/api/stock-counts", stockCountRoutes);
app.use("/api/v1/receipts", receiptRoutes);

// Week 3: Stock Transfer routes
app.use("/api/v1/transfers", stockTransferRoutes);
app.use("/api/v1/stock", stockRouter);

app.get("/", (req, res) => {
  res.send("Welcome to StockRoom Backend!");
});

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    message: "StockRoom backend is running successfully",
  });
});

app.get("/health/database", async (req, res) => {
  try {
    await postgresPool.query("SELECT 1");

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

httpServer.listen(PORT, () => {
  console.log(`StockRoom backend running at http://localhost:${PORT}`);
});
