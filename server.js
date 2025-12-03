// src/server.js
import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./src/config/db.js";
import booksRouter from "./src/routes/books.js";
import distributorsRouter from "./src/routes/distributors.js";
import tripsRouter from "./src/routes/trips.js";
import reportsRouter from "./src/routes/reports.js";
import authRouter from "./src/routes/auth.js";
import { authMiddleware } from "./src/middleware/auth.js";

const app = express();

app.use(cors());
app.use(express.json());

// Public routes (no auth)
app.use("/api/auth", authRouter);

// All routes below require valid JWT
app.use("/api/books", authMiddleware, booksRouter);
app.use("/api/distributors", authMiddleware, distributorsRouter);
app.use("/api/trips", authMiddleware, tripsRouter);
app.use("/api/reports", authMiddleware, reportsRouter);

const port = process.env.PORT || 4000;

connectDB().then(() => {
  app.listen(port, () => {
    console.log(`🚀 API server running on http://localhost:${port}`);
  });
});
