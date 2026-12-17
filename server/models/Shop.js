import mongoose from "mongoose";

const shopSchema = new mongoose.Schema(
  {
    shopId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },

    shopName: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },

    address: {
      type: String,
      required: true,
      trim: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    storageLimitBytes: {
      type: Number,
      default: 3 * 1000 * 1000 * 1000,
      min: 0,
    },

    storageUsedBytes: {
      type: Number,
      default: 0,
      min: 0,
    },

    retentionHours: {
      type: Number,
      default: 48,
      min: 1,
    },
  },
  {
    timestamps: true,
  }
);

const Shop = mongoose.model("Shop", shopSchema);

export default Shop;