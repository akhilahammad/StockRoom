
import express from "express";
import dotenv from "dotenv";
import prisma from "./config/database.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());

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
    await prisma.$queryRaw`SELECT 1`;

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
