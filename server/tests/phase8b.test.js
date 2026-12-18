import test from "node:test";
import assert from "node:assert/strict";
import DailyTokenCounter from "../models/DailyTokenCounter.js";
import Order from "../models/Order.js";
import { allocateDailyToken } from "../services/dailyTokenService.js";
import { kolkataDateKey, kolkataDayBounds } from "../utils/kolkataDate.js";
import { buildQueue, decide } from "../controllers/ownerQueue.js";
import { reportBounds } from "../controllers/reportController.js";

test("daily token dates use Asia/Kolkata midnight boundaries", () => {
  assert.equal(kolkataDateKey(new Date("2026-12-18T18:29:59Z")), "2026-12-18");
  assert.equal(kolkataDateKey(new Date("2026-12-18T18:30:00Z")), "2026-12-19");
  const bounds = kolkataDayBounds("2026-12-19");
  assert.equal(bounds.start.toISOString(), "2026-12-18T18:30:00.000Z");
  assert.equal(bounds.end.toISOString(), "2026-12-19T18:30:00.000Z");
});

test("daily token counter allocation is shop-and-date atomic", async () => {
  const original = DailyTokenCounter.findOneAndUpdate;
  const originalInit = DailyTokenCounter.init;
  try {
    const sequences = new Map();
    DailyTokenCounter.init = async () => {};
    DailyTokenCounter.findOneAndUpdate = async (filter) => {
      const key = `${String(filter.shop)}:${filter.dateKey}`;
      const sequence = (sequences.get(key) || 0) + 1;
      sequences.set(key, sequence);
      return { sequence, shop: filter.shop, dateKey: filter.dateKey };
    };
    const first = await allocateDailyToken("shop-a", new Date("2026-12-18T10:00:00Z"));
    const second = await allocateDailyToken("shop-a", new Date("2026-12-18T10:00:00Z"));
    const otherShop = await allocateDailyToken("shop-b", new Date("2026-12-18T10:00:00Z"));
    assert.equal(first.dailyToken, 1);
    assert.equal(second.dailyToken, 2);
    assert.equal(otherShop.dailyToken, 1);
  } finally {
    DailyTokenCounter.findOneAndUpdate = original;
    DailyTokenCounter.init = originalInit;
  }
});

test("order model supports legacy orders and daily token metadata", async () => {
  const legacy = new Order({
    orderId: "PR-TEST123456", requestId: "a".repeat(32), fingerprint: "demo",
    shop: "00112233445566778899aabb", shopId: "SHOP001", totalSizeBytes: 3,
    files: [{ document: "00112233445566778899aabc", colorMode:"bw", sides:"single", paperSize:"A4", copies:1, pageMode:"all" }],
  });
  await legacy.validate();
  assert.equal(legacy.dailyToken, null);
  assert.equal(legacy.receivedAt, null);
});

test("new workflow allows direct printing completion and atomic combined payments", () => {
  const now = new Date("2026-12-18T10:00:00Z");
  assert.equal(decide({action:"complete",orderStatus:"printing",paymentStatus:"received"},now).orderStatus,"completed");
  assert.equal(decide({action:"complete_pending",orderStatus:"printing",paymentStatus:"pending"},now).paymentStatus,"pending");
  assert.equal(decide({action:"complete_paid",orderStatus:"printing",paymentStatus:"pending"},now).paymentStatus,"received");
  const laterPayment = decide({action:"pay",orderStatus:"completed",paymentStatus:"pending"},now);
  assert.equal(laterPayment.paymentStatus,"received");
  assert.equal(laterPayment.paidAt,now);
  assert.equal(decide({action:"pay",orderStatus:"completed",paymentStatus:"received"},now),null);
  assert.equal(decide({action:"pay",orderStatus:"cancelled",paymentStatus:"pending"},now),null);
});

test("queue searches shop-scoped token numbers and separates history", () => {
  const pipeline = buildQueue("shop-a",{status:"all",q:"#12",page:"1",view:"history"});
  assert.equal(pipeline[0].$match.shop,"shop-a");
  assert.ok(pipeline[2].$facet.items);
  const itemsMatch = pipeline[2].$facet.items[0].$match;
  assert.ok(itemsMatch.dailyToken || itemsMatch.orderStatus);
  assert.ok(itemsMatch.orderStatus.$in.includes("completed"));
});

test("reports use Asia/Kolkata date boundaries and include month presets", () => {
  const now = new Date("2026-12-18T10:00:00Z");
  const today = reportBounds({preset:"today"},now);
  assert.ok(today.start < today.end);
  const custom = reportBounds({preset:"",from:"2026-12-01",to:"2026-12-07"},now);
  assert.equal(custom.end.toISOString(),"2026-12-07T18:30:00.000Z");
});
