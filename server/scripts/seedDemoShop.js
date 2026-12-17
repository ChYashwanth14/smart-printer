import "dotenv/config";

import mongoose from "mongoose";

import { connectDB } from "../config/db.js";

import Shop from "../models/Shop.js";

const seedDemoShop = async () => {
  try {
    await connectDB();

    const shop = await Shop.findOneAndUpdate(
      {
        slug: "abc-xerox",
      },

      {
        $setOnInsert: {
          shopId: "SHOP001",

          shopName: "ABC Xerox & Prints",

          slug: "abc-xerox",

          address: "Demo address - update before using with customers",

          isActive: true,

          storageLimitBytes: 3 * 1000 * 1000 * 1000,

          storageUsedBytes: 0,

          retentionHours: 48,
        },
      },

      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      }
    );

    console.log("----------------------------------");
    console.log("Demo shop is ready!");
    console.log(`Shop name: ${shop.shopName}`);
    console.log(`Shop ID: ${shop.shopId}`);
    console.log(`Shop slug: ${shop.slug}`);
    console.log("----------------------------------");

  } catch (error) {
    console.error("Demo shop seeding failed:", error);

    process.exitCode = 1;

  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

seedDemoShop();