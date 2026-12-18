import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import Document from "../models/Document.js";
import Order from "../models/Order.js";
import { validateDocument } from "../utils/validateDocument.js";
import { countPages } from "../utils/orderPages.js";
import { buildPlan, invalid, readSubmission, totalFor } from "../utils/orderPlan.js";
import { reserveStorage, releaseStorage } from "./storageService.js";
import { generateStorageKey, uploadToR2, deleteFromR2 } from "./r2Service.js";
import { createTrackingToken, hashTrackingToken } from "../utils/trackingToken.js";
import { allocateDailyToken } from "./dailyTokenService.js";
import { kolkataDateKey } from "../utils/kolkataDate.js";

function confirmation(order) {
  return {
    orderId: order.orderId,
    orderStatus: order.orderStatus,
    shopId: order.shopId,
    documentCount: order.files.length,
    printedPages: order.printedPages,
    sheets: order.sheets,
    totalSizeBytes: order.totalSizeBytes,
    dailyToken: order.dailyToken || null,
    dailyTokenDate: order.dailyTokenDate || null,
    trackingToken: order.trackingToken,
  };
}

export async function replay(order, fingerprint) {
  if (order.fingerprint !== fingerprint) {
    throw invalid("This submission reference already belongs to another selection.", 409);
  }
  if (["uploading", "cleanup_pending"].includes(order.orderStatus)) {
    throw invalid("This request is still being checked. Retry from this page in a moment.", 503);
  }
  const trackingToken = createTrackingToken();
  const trackingHash = hashTrackingToken(trackingToken);
  if (order._id && order.shop) {
    await Order.updateOne(
      { _id: order._id, shop: order.shop },
      { $set: { trackingHash } }
    );
  }
  return { status: 200, data: confirmation({ ...order, trackingToken }) };
}

async function inspect(file) {
  if (!file.size || /[\x00-\x1f\x7f]/.test(file.originalname)) {
    throw invalid("Choose a non-empty file with a valid name.");
  }
  const buffer = await readFile(file.path);
  try {
    const metadata = await validateDocument({ originalname: file.originalname, buffer });
    const digest = createHash("sha256").update(buffer).digest("hex");
    return { metadata, digest };
  } catch (error) {
    if (error.status === 400) throw invalid("A file is empty, unsupported or has mismatched content.");
    throw error;
  }
}

// Run only before finalization starts. A failed cleanup retains quota for reconciliation.
async function undoFailedUpload(order, docs, attempted) {
  const filter = { _id: order._id, shop: order.shop };
  const claim = await Order.updateOne(
    { ...filter, orderStatus: "uploading" }, { $set: { orderStatus: "cleanup_pending" } }
  );
  if (claim.modifiedCount !== 1) throw new Error("Rollback claim failed");
  for (const doc of docs.slice(0, attempted)) await deleteFromR2(doc.storageKey);
  await mongoose.connection.transaction(async (session) => {
    const removed = await Order.deleteOne({ ...filter, orderStatus: "cleanup_pending" }, { session });
    if (removed.deletedCount !== 1) throw new Error("Unexpected rollback state");
    const cleared = await Document.deleteMany(
      { shop: order.shop, order: order._id, status: "pending" }, { session }
    );
    if (cleared.deletedCount !== docs.length) throw new Error("Incomplete rollback");
    await releaseStorage(order.shop, order.totalSizeBytes, session);
  });
}

export async function submitOrder(shop, files, raw) {
  const input = readSubmission(raw, files.length);
  const key = { shop: shop._id, requestId: input.requestId };
  const trackingToken = createTrackingToken();
  const receivedAt = new Date();
  const dailyTokenDate = kolkataDateKey(receivedAt);
  const order = {
    ...key, _id: new mongoose.Types.ObjectId(),
    orderId: "PR-" + randomBytes(6).toString("hex").toUpperCase(),
    shopId: shop.shopId, customerFolderName: input.customerFolderName,
    files: [], totalSizeBytes: 0, orderStatus: "uploading",
    trackingHash: hashTrackingToken(trackingToken),
    receivedAt,
    dailyTokenDate,
  };
  const docs = [];
  const fingerprint = createHash("sha256").update(JSON.stringify([input.requestId, input.customerFolderName]));
  for (const [index, file] of files.entries()) {
    const { metadata, digest } = await inspect(file);
    const count = await countPages(file.path, metadata.extension);
    const plan = buildPlan(input.files[index], count, metadata.extension);
    const doc = {
      ...metadata, _id: new mongoose.Types.ObjectId(),
      shop: shop._id, order: order._id,
      storageKey: generateStorageKey(shop.shopId, metadata.extension),
      status: "pending", pageCount: count, expiresAt: null,
    };
    docs.push(doc);
    order.files.push({ document: doc._id, ...plan });
    order.totalSizeBytes += doc.sizeBytes;
    fingerprint.update(JSON.stringify([doc.originalName, digest, plan]));
  }
  order.printedPages = totalFor(order.files, "printedPages");
  order.sheets = totalFor(order.files, "sheets");
  order.fingerprint = fingerprint.digest("hex");

  // Ensure uniqueness before accepting concurrent requests on a fresh database.
  await Promise.all([Order.init(), Document.init()]);
  const prior = await Order.findOne(key).lean();
  if (prior) return replay(prior, order.fingerprint);
  try {
    await mongoose.connection.transaction(async (session) => {
      const allocation = await allocateDailyToken(shop._id, receivedAt, session);
      order.dailyToken = allocation.dailyToken;
      order.dailyTokenDate = allocation.dailyTokenDate;
      await Order.create([order], { session });
      await reserveStorage(shop._id, order.totalSizeBytes, session);
      await Document.insertMany(docs, { session });
    });
  } catch (err) {
    if (err.code === 11000) {
      const concurrent = await Order.findOne(key).lean();
      if (concurrent) return replay(concurrent, order.fingerprint);
    }
    if (err.status === 409) throw invalid("Shop unavailable or insufficient storage.", 409);
    throw err;
  }

  let attempted = 0;
  try {
    for (const [i, doc] of docs.entries()) {
      const data = await readFile(files[i].path);
      attempted = i + 1;
      await uploadToR2(shop.shopId, data, doc.mimeType, doc.extension, doc.storageKey);
    }
  } catch {
    await undoFailedUpload(order, docs, attempted);
    throw invalid("File storage failed. Retry this submission from the same page.", 502);
  }

  // The database commit can have an uncertain result on a network error.
  // Never delete objects because that commit's reply was lost.
  await mongoose.connection.transaction(async (session) => {
    const result = await Document.updateMany(
      { order: order._id, shop: shop._id, status: "pending" },
      { $set: { status: "uploaded" } }, { session }
    );
    if (result.matchedCount !== docs.length) throw new Error("Incomplete document set");
    const saved = await Order.updateOne(
      { _id: order._id, shop: shop._id, orderStatus: "uploading" },
      { $set: { orderStatus: "new" } }, { session }
    );
    if (saved.modifiedCount !== 1) throw new Error("Invalid order state");
  });
  return { status: 201, data: confirmation({ ...order, orderStatus: "new", trackingToken }) };
}
