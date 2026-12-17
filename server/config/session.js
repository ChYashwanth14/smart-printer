// E:\smartprinter\server\config\session.js

import session from "express-session";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";

export function createSessionMiddleware() {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 64) {
    throw new Error(
      "SESSION_SECRET is missing or too short."
    );
  }

  if (mongoose.connection.readyState !== 1) {
    throw new Error(
      "MongoDB must be connected before starting sessions."
    );
  }

  const store = MongoStore.create({
    client: mongoose.connection.getClient(),
    dbName: mongoose.connection.name,
    collectionName: "sessions",
    ttl: 8 * 60 * 60,
    autoRemove: "native",
  });

  store.on("error", (error) => {
    console.error("Session store error:", error.message);
  });

  return session({
    name: "printnear.sid",
    secret,
    store,

    resave: false,
    saveUninitialized: false,
    rolling: true,

    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 8 * 60 * 60 * 1000,
      path: "/",
    },
  });
}