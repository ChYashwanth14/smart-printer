import authRoutes from "./routes/authRoutes.js";
import "dotenv/config";

import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import mongoose from "mongoose";

import { connectDB } from "./config/db.js";

import shopRoutes from "./routes/shopRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";

const app = express();

const PORT = process.env.PORT || 5000;

const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";

// Security headers
app.use(helmet());

// Frontend access configuration
app.use(
  cors({
    origin: CLIENT_URL,
  })
);

// JSON request handling
app.use(
  express.json({
    limit: "1mb",
  })
);

// HTTP request logging
app.use(morgan("dev"));

// Backend health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,

    message: "PrintNear backend is running.",

    database:
      mongoose.connection.readyState === 1
        ? "connected"
        : "disconnected",

    timestamp: new Date().toISOString(),
  });
});

// Customer shop APIs
app.use("/api/shops", shopRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);


// Handle unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "API route not found.",
  });
});

// Central error handler
app.use((error, req, res, next) => {
  console.error(error);

  res.status(error.status || 500).json({
    success: false,

    message:
      process.env.NODE_ENV === "production"
        ? "Internal server error."
        : error.message,
  });
});

// Start server after database connection
let httpServer;

const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const connectWithRetry = async (attempt = 1) => {
  try {
    await connectDB();
  } catch (error) {
    if (attempt >= 3) throw error;
    console.error(
      `Database connection attempt ${attempt} failed. Retrying in 3 seconds...`
    );
    await wait(3000);
    return connectWithRetry(attempt + 1);
  }
};

const startServer = async () => {
  try {
    await connectWithRetry();

    httpServer = app.listen(PORT, () => {
      console.log("--------------------------------");
      console.log("PrintNear backend started");
      console.log(`Server: http://localhost:${PORT}`);
      console.log("--------------------------------");
    });

  } catch (error) {
    console.error(
      "Unable to start PrintNear backend:",
      error.message
    );
    process.exitCode = 1;
  }
};

startServer();

const shutdown = (signal) => {
  console.log(`Stopping PrintNear backend (${signal})...`);
  if (!httpServer) {
    void mongoose.disconnect();
    return;
  }
  httpServer.close(() => {
    void mongoose.disconnect().finally(() => {
      process.exit(0);
    });
  });
};

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));