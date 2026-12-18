import mongoose from "mongoose";

const { Schema } = mongoose;
const orderFile = new Schema({
  document: { type: Schema.Types.ObjectId, ref: "Document", required: true },
  colorMode: { type: String, enum: ["bw", "color"], required: true },
  sides: { type: String, enum: ["single", "double"], required: true },
  paperSize: { type: String, enum: ["A4", "A3", "Letter"], required: true },
  copies: { type: Number, required: true, min: 1, max: 100, validate: Number.isInteger },
  pageMode: { type: String, enum: ["all", "custom"], required: true },
  range: { type: String, default: "", maxlength: 500 },
  pageCount: { type: Number, min: 1, default: null },
  selectedPages: { type: Number, min: 1, default: null },
  printedPages: { type: Number, min: 1, default: null },
  sheets: { type: Number, min: 1, default: null },
}, { _id: false });

const orderSchema = new Schema({
  shop: { type: Schema.Types.ObjectId, ref: "Shop", required: true },
  shopId: { type: String, required: true },
  orderId: { type: String, required: true, unique: true },
  requestId: { type: String, required: true },
  fingerprint: { type: String, required: true },
  trackingHash: { type: String, select: false, unique: true, sparse: true },
  dailyToken: { type: Number, min: 1, default: null },
  dailyTokenDate: { type: String, default: null, match: /^\d{4}-\d{2}-\d{2}$/ },
  customerFolderName: { type: String, trim: true, maxlength: 80, default: "" },
  files: {
    type: [orderFile],
    validate: (files) => files.length >= 1 && files.length <= 10,
  },
  totalSizeBytes: { type: Number, min: 1, required: true },
  printedPages: { type: Number, min: 1, default: null },
  sheets: { type: Number, min: 1, default: null },
  orderStatus: {
    type: String, enum: ["uploading", "new", "printing", "ready", "completed", "cancelled", "cleanup_pending"],
    default: "uploading",
  },
  paymentStatus: { type: String, enum: ["pending", "received"], default: "pending" },
  receivedAt: { type: Date, default: null },
  printingAt: Date, readyAt: Date, cancelledAt: Date, paidAt: Date,
  completedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
}, { timestamps: true });

orderSchema.index({ shop: 1, requestId: 1 }, { unique: true });
orderSchema.index({ shop: 1, orderStatus: 1, createdAt: -1 });
orderSchema.index({ shop: 1, dailyTokenDate: 1, dailyToken: 1 }, { unique: true, sparse: true });
orderSchema.index({ shop: 1, receivedAt: -1 });

export default mongoose.model("Order", orderSchema);
