import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Shop from "../models/Shop.js";
import ShopOwner from "../models/ShopOwner.js";
import Order from "../models/Order.js";
import { reserveStorage, releaseStorage } from "../services/storageService.js";
import { replay } from "../services/orderService.js";
import { decide, buildQueue, change } from "../controllers/ownerQueue.js";
import { requireShopOwner } from "../middleware/authMiddleware.js";
import { getCurrentOwner, logout } from "../controllers/authController.js";

const now = new Date("2026-12-17T10:00:00.000Z");

test("completion expiry is exactly 48 hours and cancellation closes access immediately", () => {
  const completed = decide({ action: "complete", orderStatus: "ready", paymentStatus: "received" }, now);
  assert.equal(completed.completedAt, now);
  assert.equal(completed.expiresAt.getTime() - now.getTime(), 48 * 60 * 60 * 1000);

  const cancelled = decide({ action: "cancel", orderStatus: "printing", paymentStatus: "received" }, now);
  assert.equal(cancelled.cancelledAt, now);
  assert.equal(cancelled.expiresAt, now);
  assert.equal(cancelled.orderStatus, "cancelled");
});

test("payment status is independent of order status transitions", () => {
  const printed = decide({ action: "start", orderStatus: "new", paymentStatus: "received" }, now);
  assert.equal(printed.orderStatus, "printing");
  assert.equal(printed.paymentStatus, undefined);

  const laterPayment = decide({ action: "pay", orderStatus: "completed", paymentStatus: "pending" }, now);
  assert.equal(laterPayment.paymentStatus, "received");
  assert.equal(laterPayment.paidAt, now);
  assert.equal(decide({ action: "pay", orderStatus: "completed", paymentStatus: "received" }, now), null);
  assert.equal(decide({ action: "pay", orderStatus: "cancelled", paymentStatus: "pending" }, now), null);
});

test("storage reservation and release account for isolated shop usage", async () => {
  const original = Shop.findOneAndUpdate;
  const calls = [];
  try {
    Shop.findOneAndUpdate = async (filter, update, options) => {
      calls.push({ filter, update, options });
      if (update.$inc.storageUsedBytes === 100) return { _id: "shop-a", storageUsedBytes: 100 };
      if (update.$inc.storageUsedBytes === -100) return { _id: "shop-a", storageUsedBytes: 0 };
      return null;
    };

    await reserveStorage("shop-a", 100);
    await releaseStorage("shop-a", 100);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].update.$inc.storageUsedBytes, 100);
    assert.equal(calls[1].update.$inc.storageUsedBytes, -100);
  } finally {
    Shop.findOneAndUpdate = original;
  }
});

test("a second storage release cannot deduct quota twice", async () => {
  const original = Shop.findOneAndUpdate;
  let calls = 0;
  try {
    Shop.findOneAndUpdate = async () => (++calls === 1 ? { storageUsedBytes: 0 } : null);
    await releaseStorage("shop-a", 100).catch(() => {});
    await assert.rejects(() => releaseStorage("shop-a", 100), /Unable to release reserved storage/);
    assert.equal(calls, 2);
  } finally {
    Shop.findOneAndUpdate = original;
  }
});

test("duplicate submissions replay identical orders and reject mismatches", async () => {
  const fingerprint = "f".repeat(64);
  const order = {
    fingerprint,
    orderStatus: "new",
    orderId: "PR-123456789ABC",
    shopId: "SHOP-A",
    files: [{ document: "doc-a" }],
    printedPages: 4,
    sheets: 2,
    totalSizeBytes: 100,
  };

  const replayed = await replay(order, fingerprint);
  assert.equal(replayed.status, 200);
  assert.equal(replayed.data.orderStatus, "new");

  await assert.rejects(
    () => replay(order, "e".repeat(64)),
    (error) => error.status === 409
  );

  await assert.rejects(
    () => replay({ ...order, orderStatus: "uploading" }, fingerprint),
    (error) => error.status === 503
  );
});

test("concurrent order updates allow only one matching transition", async () => {
  const original = Order.updateOne;
  let calls = 0;
  try {
    Order.updateOne = async () => ({ matchedCount: ++calls === 1 ? 1 : 0 });
    const req = {
      params: { orderId: "PR-ABCDEF123456" },
      shop: { _id: "shop-a" },
      body: { action: "start", orderStatus: "new", paymentStatus: "pending" },
    };

    let firstStatus;
    const firstRes = {
      status(code) { firstStatus = code; return this; },
      json() {},
    };
    await change(req, firstRes);

    let secondStatus;
    let secondBody;
    const secondRes = {
      status(code) { secondStatus = code; return this; },
      json(body) { secondBody = body; },
    };
    await change(req, secondRes);

    assert.equal(firstStatus, undefined);
    assert.equal(secondStatus, 409);
    assert.match(secondBody.message, /already updated/i);
  } finally {
    Order.updateOne = original;
  }
});

test("owner queue search and aggregation are scoped to the authenticated shop", () => {
  const pipeline = buildQueue("shop-a", { status: "all", q: "a.b", page: "1" });
  assert.equal(pipeline[0].$match.shop, "shop-a");
  const literal = pipeline[2].$facet.items[0].$match.$or[0].orderId;
  assert.ok(literal.test("A.B"));
  assert.ok(!literal.test("AxB"));
});

test("owner authentication middleware rejects invalid sessions and verifies shop isolation", async () => {
  const originalOwnerFind = ShopOwner.findOne;
  const originalShopFind = Shop.findOne;
  const changedAt = new Date("2026-12-17T09:00:00Z");
  try {
    ShopOwner.findOne = async () => ({
      _id: "owner-a",
      shop: "shop-a",
      shopId: "SHOP-A",
      isActive: true,
      passwordChangedAt: changedAt,
    });
    Shop.findOne = async () => ({
      _id: "shop-a",
      shopId: "SHOP-A",
      isActive: true,
      shopName: "Shop A",
      slug: "shop-a",
    });

    let denyStatus;
    const denied = {
      session: {},
      status(code) { denyStatus = code; return this; },
      json() {},
    };
    await requireShopOwner(denied, denied, () => {});
    assert.equal(denyStatus, 401);

    let nextCalled = false;
    const allowed = {
      session: { ownerId: "owner-a", shopId: "shop-a", passwordChangedAt: changedAt.getTime() },
    };
    await requireShopOwner(allowed, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally {
    ShopOwner.findOne = originalOwnerFind;
    Shop.findOne = originalShopFind;
  }
});

test("owner identity and logout use session state without exposing credentials", async () => {
  const req = {
    owner: { ownerName: "Owner A", mustChangePassword: false },
    shop: { shopName: "Shop A", shopId: "SHOP-A", slug: "shop-a" },
  };
  let responseBody;
  getCurrentOwner(req, { json(body) { responseBody = body; } });
  assert.deepEqual(responseBody, {
    ownerName: "Owner A",
    shopName: "Shop A",
    shopId: "SHOP-A",
    slug: "shop-a",
    mustChangePassword: false,
  });

  let destroyed = false;
  let clearedCookie;
  const logoutReq = {
    session: {
      destroy(callback) { destroyed = true; callback(); },
    },
  };
  const logoutRes = {
    clearCookie(name) { clearedCookie = name; },
    json(body) { assert.deepEqual(body, { success: true }); },
  };
  await logout(logoutReq, logoutRes);
  assert.equal(destroyed, true);
  assert.equal(clearedCookie, "printnear.sid");
});
