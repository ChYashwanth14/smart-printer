// E:\smartprinter\server\scripts\createShopOwner.js

import "dotenv/config";
import mongoose from "mongoose";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { connectDB } from "../config/db.js";
import Shop from "../models/Shop.js";
import ShopOwner from "../models/ShopOwner.js";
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

async function createShopOwner() {
  try {
    await connectDB();

    const shopId = "SHOP001";

    const shop = await Shop.findOne({ shopId });

    if (!shop) {
      console.log("Shop not found.");
      return;
    }

    const existingOwner = await ShopOwner.findOne({
      shop: shop._id,
    });

    if (existingOwner) {
      console.log("Shop owner already exists.");
      return;
    }

    console.log("-------------------------------");
    console.log("Shop:", shop.shopName);
    console.log("Shop ID:", shop.shopId);
    console.log("-------------------------------");

    process.stdout.write("Enter password: ");

    const password = await terminal.question("");

    process.stdout.write("\nConfirm password: ");

    const confirmPassword = await terminal.question("");

    console.log();

    if (password !== confirmPassword) {
      console.log("Passwords do not match.");
      return;
    }

    const { passwordHash, passwordSalt } =
      await hashPassword(password);

    await ShopOwner.create({
      shop: shop._id,
      shopId: shop.shopId,
      ownerName: "Demo Owner",
      passwordHash,
      passwordSalt,
      isActive: true,
    });

    console.log("-------------------------------");
    console.log("Shop owner created successfully!");
    console.log("Shop ID:", shop.shopId);
    console.log("Shop name:", shop.shopName);
    console.log("Account status: Active");
    console.log("-------------------------------");

  } catch (error) {
    if (error.code === 11000) {
      console.error("Shop owner already exists.");
    } else {
      console.error("Error:", error.message);
    }

    process.exitCode = 1;

  } finally {
    terminal.close();
    await mongoose.disconnect();
  }
}

createShopOwner();