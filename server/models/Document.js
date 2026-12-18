import mongoose from "mongoose";

const documentSchema = new mongoose.Schema({
  shop: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true, index: true },
  order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null, index: true },
  originalName: { type: String, required: true, trim: true },
  storageKey: { type: String, required: true, unique: true },
  mimeType: { type: String, required: true },
  extension: { type: String, required: true, lowercase: true },
  sizeBytes: { type: Number, required: true, min: 1 },
  pageCount: { type: Number, default: null, min: 1 },
  status: {
    type: String,
    enum: ["pending", "uploaded", "processing", "ready", "failed", "expired", "deleted"],
    default: "pending",
  },
  deletionState: {
    type: String,
    enum: ["none", "queued", "deleting", "retry", "deleted"],
    default: "none",
    index: true,
  },
  deletionReason: {
    type: String,
    enum: ["manual", "expired", "cancelled", null],
    default: null,
  },
  deletionRequestedAt: { type: Date, default: null },
  deletionAttemptedAt: { type: Date, default: null },
  deletionError: { type: String, default: null, maxlength: 500 },
  deletedAt: { type: Date, default: null },
  storageReleasedAt: { type: Date, default: null },
  // Legacy standalone uploads still have an expiry. Active orders do not.
  expiresAt: {
    type: Date,
    default: null,
    required: function () { return !this.order; },
    index: true,
  },
}, { timestamps: true });

export default mongoose.model("Document", documentSchema);
