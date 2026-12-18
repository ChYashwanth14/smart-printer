import mongoose from "mongoose";
import Document from "../models/Document.js";
import Order from "../models/Order.js";
import Shop from "../models/Shop.js";
import { deleteFromR2 } from "./r2Service.js";
import { releaseStorage } from "./storageService.js";

export const destructiveCleanupEnabled = () =>
  process.env.DOCUMENT_CLEANUP_ENABLED === "true";

export const cleanupDryRun = () =>
  process.env.DOCUMENT_CLEANUP_DRY_RUN !== "false";

export async function queueOrderDocumentDeletion(shop, orderId, reason) {
  const order = await Order.findOne({ shop, orderId });
  if (!order) return 0;
  const result = await Document.updateMany({
    shop,
    order: order._id,
    status: { $in: ["uploaded", "ready"] },
    deletionState: { $in: ["none", "retry", "queued"] },
  }, {
    $set: {
      deletionState: "queued",
      deletionReason: reason,
      deletionRequestedAt: new Date(),
      deletionError: null,
    },
  });
  return result.modifiedCount || 0;
}

export async function queueDocumentDeletionById(shop, documentId, reason = "manual") {
  const result = await Document.findOneAndUpdate({
    _id: documentId,
    shop,
    status: "uploaded",
  }, {
    $set: {
      deletionState: "queued",
      deletionReason: reason,
      deletionRequestedAt: new Date(),
      deletionError: null,
    },
  }, { returnDocument: "after" });
  return result;
}

async function queueExpiredAndCancelled(now) {
  const orders = await Order.find({
    orderStatus: { $in: ["completed", "cancelled"] },
    $or: [
      { orderStatus: "cancelled" },
      { orderStatus: "completed", expiresAt: { $ne: null, $lte: now } },
    ],
  }).select("_id shop orderStatus").lean();

  let queued = 0;
  for (const order of orders) {
    const reason = order.orderStatus === "cancelled" ? "cancelled" : "expired";
    const result = await Document.updateMany({
      shop: order.shop,
      order: order._id,
      status: "uploaded",
      deletionState: { $in: ["none", "retry"] },
    }, {
      $set: {
        deletionState: "queued",
        deletionReason: reason,
        deletionRequestedAt: new Date(),
        deletionError: null,
      },
    });
    queued += result.modifiedCount || 0;
  }
  return queued;
}

export async function processDocumentDeletion(documentId, shopId = null, deleteObject = deleteFromR2) {
  if (!destructiveCleanupEnabled()) {
    return { state: "disabled", deleted: false };
  }
  if (cleanupDryRun()) {
    return { state: "dry-run", deleted: false };
  }

  const filter = {
    _id: documentId,
    status: "uploaded",
    deletionState: { $in: ["queued", "deleting", "retry"] },
  };
  if (shopId) filter.shop = shopId;

  const claimed = await Document.findOneAndUpdate(
    filter,
    { $set: { deletionState: "deleting", deletionAttemptedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!claimed) return { state: "missing", deleted: false };

  const order = await Order.findOne({
    _id: claimed.order,
    shop: claimed.shop,
    orderStatus: { $in: ["completed", "cancelled"] },
  }).lean();
  if (!order) {
    await Document.updateOne(
      { _id: claimed._id, shop: claimed.shop, deletionState: "deleting" },
      { $set: { deletionState: "retry", deletionError: "Document order is active or unavailable." } }
    );
    return { state: "retry", deleted: false };
  }

  if (order.orderStatus === "completed" && claimed.deletionReason !== "manual") {
    if (!order.expiresAt || order.expiresAt > new Date()) {
      await Document.updateOne(
        { _id: claimed._id, shop: claimed.shop, deletionState: "deleting" },
        { $set: { deletionState: "retry", deletionError: "Completed order retention period has not expired." } }
      );
      return { state: "retry", deleted: false };
    }
  }

  const shop = await Shop.findById(claimed.shop).select("shopId").lean();
  if (!shop || !claimed.storageKey.startsWith(`shops/${shop.shopId}/`)) {
    await Document.updateOne(
      { _id: claimed._id, shop: claimed.shop, deletionState: "deleting" },
      { $set: { deletionState: "retry", deletionError: "Document storage key failed shop isolation validation." } }
    );
    return { state: "retry", deleted: false };
  }

  try {
    await deleteObject(claimed.storageKey);
  } catch (error) {
    await Document.updateOne(
      { _id: claimed._id, shop: claimed.shop, deletionState: "deleting" },
      { $set: { deletionState: "retry", deletionError: error.message?.slice(0, 500) || "R2 deletion failed." } }
    );
    return { state: "retry", deleted: false };
  }

  await mongoose.connection.transaction(async (session) => {
    const current = await Document.findOne(
      { _id: claimed._id, shop: claimed.shop, deletionState: "deleting" },
      null,
      { session }
    );
    if (!current) return;
    if (!current.storageReleasedAt) {
      await releaseStorage(current.shop, current.sizeBytes, session);
      await Document.updateOne(
        { _id: current._id, shop: current.shop, deletionState: "deleting" },
        { $set: {
          status: "deleted",
          deletionState: "deleted",
          deletedAt: new Date(),
          storageReleasedAt: new Date(),
          deletionError: null,
        } },
        { session }
      );
    } else {
      await Document.updateOne(
        { _id: current._id, shop: current.shop, deletionState: "deleting" },
        { $set: { status: "deleted", deletionState: "deleted", deletedAt: new Date(), deletionError: null } },
        { session }
      );
    }
  });
  return { state: "deleted", deleted: true };
}

export async function runDocumentCleanupCycle(now = new Date()) {
  if (!destructiveCleanupEnabled()) return { enabled: false, dryRun: cleanupDryRun(), queued: 0, processed: 0 };
  if (cleanupDryRun()) return { enabled: true, dryRun: true, queued: 0, processed: 0 };

  const queued = await queueExpiredAndCancelled(now);
  const documents = await Document.find({
    status: "uploaded",
    deletionState: { $in: ["queued", "retry", "deleting"] },
  }).select("_id shop").lean();
  let processed = 0;
  for (const document of documents) {
    const result = await processDocumentDeletion(document._id, document.shop);
    if (result.deleted) processed++;
  }
  return { enabled: true, dryRun: false, queued, processed };
}
