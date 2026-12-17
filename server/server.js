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
const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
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

    process.exit(1);
  }
};

startServer();