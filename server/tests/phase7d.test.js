import test from "node:test";
import assert from "node:assert/strict";
import Order from "../models/Order.js";
import Document from "../models/Document.js";
import { createTrackingToken, hashTrackingToken } from "../utils/trackingToken.js";
import { cancelTrackedOrder } from "../controllers/trackingController.js";

test("tracking tokens are unguessable and only their hash is accepted", () => {
  const first = createTrackingToken();
  const second = createTrackingToken();
  assert.match(first, /^[A-Za-z0-9_-]{43,128}$/);
  assert.notEqual(first, second);
  assert.equal(hashTrackingToken(first)?.length, 64);
  assert.equal(hashTrackingToken("short"), null);
});

test("tracking cancellation uses an atomic New-only status filter", async () => {
  const originalFind = Order.findOneAndUpdate;
  const originalOrderFind = Order.findOne;
  const originalUpdateMany = Document.updateMany;
  try {
    let filter;
    Order.findOneAndUpdate = async (requestedFilter, update) => {
      filter = requestedFilter;
      if (update.$set.orderStatus !== "cancelled") return null;
      return {
        _id: "order-a",
        shop: "shop-a",
        orderId: "PR-ABCDEF123456",
        orderStatus: "cancelled",
      };
    };
    Order.findOne = async () => ({ _id: "order-a", shop: "shop-a" });
    Document.updateMany = async () => ({ modifiedCount: 1 });
    let body;
    await cancelTrackedOrder(
      {
        params: { token: "A".repeat(43) },
        body: { confirm: true },
      },
      { set() {}, json(value) { body = value; } }
    );
    assert.equal(filter.orderStatus, "new");
    assert.equal(filter.trackingHash.length, 64);
    assert.equal(body.orderStatus, "cancelled");
  } finally {
    Order.findOneAndUpdate = originalFind;
    Order.findOne = originalOrderFind;
    Document.updateMany = originalUpdateMany;
  }
});
