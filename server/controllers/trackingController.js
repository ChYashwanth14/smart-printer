import Document from "../models/Document.js";
import Order from "../models/Order.js";
import Shop from "../models/Shop.js";
import { hashTrackingToken } from "../utils/trackingToken.js";
import { queueOrderDocumentDeletion } from "../services/documentLifecycle.js";

function calculateTrackingHash(req) {
  return hashTrackingToken(req.params.token);
}

export async function getTrackedOrder(req, res) {
  const trackingHash = calculateTrackingHash(req);
  if (!trackingHash) return res.status(404).json({ message: "Tracking link is invalid." });

  const order = await Order.findOne({ trackingHash }).lean();
  if (!order) return res.status(404).json({ message: "Order not found." });

  const [shop, documents] = await Promise.all([
    Shop.findById(order.shop).select("shopName shopId slug").lean(),
    Document.find({
      shop: order.shop,
      order: order._id,
      _id: { $in: order.files.map((file) => file.document) },
      status: { $ne: "deleted" },
    }).select("originalName").lean(),
  ]);
  if (!shop) return res.status(404).json({ message: "Order not found." });

  const byId = new Map(documents.map((document) => [String(document._id), document]));
  res.set("Cache-Control", "no-store");
  res.json({
    orderId: order.orderId,
    dailyToken: order.dailyToken || null,
    dailyTokenDate: order.dailyTokenDate || null,
    shopName: shop.shopName,
    shopId: shop.shopId,
    slug: shop.slug,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    customerFolderName: order.customerFolderName,
    createdAt: order.createdAt,
    printingAt: order.printingAt,
    readyAt: order.readyAt,
    completedAt: order.completedAt,
    cancelledAt: order.cancelledAt,
    expiresAt: order.expiresAt,
    printedPages: order.printedPages,
    sheets: order.sheets,
    files: order.files.map((file) => ({
      name: byId.get(String(file.document))?.originalName || "Unavailable document",
      colorMode: file.colorMode,
      sides: file.sides,
      paperSize: file.paperSize,
      copies: file.copies,
      pageMode: file.pageMode,
      range: file.range,
      pageCount: file.pageCount,
      selectedPages: file.selectedPages,
      printedPages: file.printedPages,
      sheets: file.sheets,
    })),
  });
}

export async function cancelTrackedOrder(req, res) {
  const trackingHash = calculateTrackingHash(req);
  if (!trackingHash) return res.status(404).json({ message: "Tracking link is invalid." });
  if (req.body?.confirm !== true) {
    return res.status(400).json({ message: "Confirmation is required to cancel this order." });
  }

  const now = new Date();
  const order = await Order.findOneAndUpdate(
    { trackingHash, orderStatus: "new" },
    { $set: { orderStatus: "cancelled", cancelledAt: now, expiresAt: now } },
    { new: true, runValidators: true }
  );
  if (!order) {
    return res.status(409).json({ message: "This order is no longer cancellable." });
  }
  await queueOrderDocumentDeletion(order.shop, order.orderId, "cancelled");
  res.json({
    success: true,
    orderStatus: "cancelled",
    message: "Order cancelled. You can now create a replacement order.",
  });
}
