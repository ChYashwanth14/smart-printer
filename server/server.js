import authRoutes from "./routes/authRoutes.js";
import "dotenv/config";

import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import mongoose from "mongoose";

import { connectDB } from "./config/db.js";
import { CLIENT_ORIGIN } from "./config/clientOrigin.js";
import { runDocumentCleanupCycle } from "./services/documentLifecycle.js";

import shopRoutes from "./routes/shopRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";

const app = express();

const PORT = process.env.PORT || 5000;

const CLIENT_URL = CLIENT_ORIGIN;

// Security headers
app.use(helmet({
  referrerPolicy: { policy: "no-referrer" },
}));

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
app.use(morgan("dev", {
  skip: (req) => req.path.startsWith("/api/orders/track/")
}));

// Backend health check
app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    success: true,

    message: "PrintNear backend is running.",

    database: connected ? "connected" : "disconnected",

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
    const maxAttempts = Number.parseInt(process.env.MONGODB_RETRY_ATTEMPTS || "5", 10);
    if (attempt >= maxAttempts) throw error;
    const delaySeconds = Math.min(3 * (2 ** (attempt - 1)), 30);
    console.error(
      `Database connection attempt ${attempt}/${maxAttempts} failed. Retrying in ${delaySeconds} seconds...`
    );
    await wait(delaySeconds * 1000);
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

void runDocumentCleanupCycle().catch((error) => {
  console.error("Initial document cleanup cycle failed:", error.message);
});
const documentCleanupInterval = setInterval(() => {
  void runDocumentCleanupCycle().catch((error) => {
    console.error("Document cleanup cycle failed:", error.message);
  });
}, 60 * 1000);
documentCleanupInterval.unref?.();

const shutdown = (signal) => {
  console.log(`Stopping PrintNear backend (${signal})...`);
  clearInterval(documentCleanupInterval);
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