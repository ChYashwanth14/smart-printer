import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
  shop: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
  dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  sequence: { type: Number, required: true, min: 0 },
}, { timestamps: true });

counterSchema.index({ shop: 1, dateKey: 1 }, { unique: true });

export default mongoose.model("DailyTokenCounter", counterSchema);
