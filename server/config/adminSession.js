import session from "express-session";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";

export function createAdminSessionMiddleware() {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.SESSION_SECRET;
  if (!secret || secret.length < 64) {
    throw new Error("A 64-character administrator session secret is required.");
  }
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB must be connected before starting administrator sessions.");
  }

  const store = MongoStore.create({
    client: mongoose.connection.getClient(),
    dbName: mongoose.connection.name,
    collectionName: "administratorSessions",
    ttl: 8 * 60 * 60,
    autoRemove: "native",
  });
  store.on("error", (error) => {
    console.error("Administrator session store error:", error.message);
  });

  return session({
    name: "printnear.admin.sid",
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
