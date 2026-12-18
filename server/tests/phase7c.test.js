import test from "node:test";
import assert from "node:assert/strict";
import Document from "../models/Document.js";
import Order from "../models/Order.js";
import {
  queueOrderDocumentDeletion,
  processDocumentDeletion,
  cleanupDryRun,
  destructiveCleanupEnabled,
} from "../services/documentLifecycle.js";

test("completion retention uses the shop retention setting", async () => {
  const { decide } = await import("../controllers/ownerQueue.js");
  const now = new Date("2026-12-18T08:00:00.000Z");
  const result = decide(
    { action: "complete_pending", orderStatus: "ready", paymentStatus: "pending" },
    now,
    96
  );
  assert.equal(result.expiresAt.getTime() - now.getTime(), 96 * 60 * 60 * 1000);
});

test("cancelled order document queue is shop and order scoped", async () => {
  const originalOrderFind = Order.findOne;
  const originalUpdate = Document.updateMany;
  try {
    Order.findOne = async () => ({ _id: "order-a", shop: "shop-a" });
    let updateFilter;
    Document.updateMany = async (filter, update) => {
      updateFilter = { filter, update };
      return { modifiedCount: 2 };
    };
    const count = await queueOrderDocumentDeletion("shop-a", "PR-ABCDEF123456", "cancelled");
    assert.equal(count, 2);
    assert.equal(updateFilter.filter.shop, "shop-a");
    assert.equal(updateFilter.filter.order, "order-a");
    assert.equal(updateFilter.update.$set.deletionReason, "cancelled");
  } finally {
    Order.findOne = originalOrderFind;
    Document.updateMany = originalUpdate;
  }
});

test("destructive cleanup and dry-run defaults are fail closed", () => {
  const enabled = process.env.DOCUMENT_CLEANUP_ENABLED;
  const dryRun = process.env.DOCUMENT_CLEANUP_DRY_RUN;
  try {
    delete process.env.DOCUMENT_CLEANUP_ENABLED;
    delete process.env.DOCUMENT_CLEANUP_DRY_RUN;
    assert.equal(destructiveCleanupEnabled(), false);
    assert.equal(cleanupDryRun(), true);
  } finally {
    if (enabled === undefined) delete process.env.DOCUMENT_CLEANUP_ENABLED;
    else process.env.DOCUMENT_CLEANUP_ENABLED = enabled;
    if (dryRun === undefined) delete process.env.DOCUMENT_CLEANUP_DRY_RUN;
    else process.env.DOCUMENT_CLEANUP_DRY_RUN = dryRun;
  }
});

test("dry-run cleanup does not claim or delete documents", async () => {
  process.env.DOCUMENT_CLEANUP_ENABLED = "true";
  process.env.DOCUMENT_CLEANUP_DRY_RUN = "true";
  const originalFind = Document.findOneAndUpdate;
  let claims = 0;
  try {
    Document.findOneAndUpdate = async () => { claims++; return null; };
    const result = await processDocumentDeletion("document-a", "shop-a", async () => {
      throw new Error("R2 delete must not be called");
    });
    assert.deepEqual(result, { state: "dry-run", deleted: false });
    assert.equal(claims, 0);
  } finally {
    Document.findOneAndUpdate = originalFind;
    delete process.env.DOCUMENT_CLEANUP_ENABLED;
    delete process.env.DOCUMENT_CLEANUP_DRY_RUN;
  }
});
