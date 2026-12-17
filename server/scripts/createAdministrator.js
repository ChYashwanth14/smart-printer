import "dotenv/config";
import mongoose from "mongoose";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { connectDB } from "../config/db.js";
import Administrator from "../models/Administrator.js";
import { hashPassword } from "../utils/password.js";

const hiddenOutput = new Writable({
  write(chunk, encoding, callback) {
    callback();
  },
});
const terminal = createInterface({
  input: process.stdin,
  output: hiddenOutput,
  terminal: true,
});

async function createAdministrator() {
  try {
    await connectDB();
    process.stdout.write("Administrator username: ");
    const username = (await terminal.question("")).trim().toLowerCase();
    process.stdout.write("\nAdministrator password: ");
    const password = await terminal.question("");
    process.stdout.write("\nConfirm password: ");
    const confirmation = await terminal.question("");
    console.log();

    if (!/^[a-z0-9][a-z0-9._-]{2,79}$/.test(username)) {
      console.error("Use 3-80 letters, numbers, dots, underscores or hyphens.");
      process.exitCode = 1;
      return;
    }
    if (password !== confirmation) {
      console.error("Passwords do not match.");
      process.exitCode = 1;
      return;
    }
    if (await Administrator.exists({ username })) {
      console.error("An administrator with this username already exists.");
      process.exitCode = 1;
      return;
    }

    const credentials = await hashPassword(password);
    await Administrator.create({
      username,
      ...credentials,
      isActive: true,
    });
    console.log("Administrator created successfully.");
    console.log("Username:", username);
  } catch (error) {
    if (error.code === 11000) {
      console.error("An administrator with this username already exists.");
    } else {
      console.error("Administrator setup failed:", error.message);
    }
    process.exitCode = 1;
  } finally {
    terminal.close();
    await mongoose.disconnect();
  }
}

createAdministrator();
