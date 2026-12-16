import "dotenv/config";
import { db } from "../prisma/db.js";

// Keep the default export used across the backend as the Prisma 8 database client.
const prisma = db;

export default prisma;
