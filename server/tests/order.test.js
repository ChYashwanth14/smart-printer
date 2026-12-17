import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { buildPlan, readSubmission, totalFor } from "../utils/orderPlan.js";
import { countPages } from "../utils/orderPages.js";
import Order from "../models/Order.js";
import Document from "../models/Document.js";

const base = { copies: 1, paperSize: "A4", sides: "single", colorMode: "bw", pageMode: "all" };
const sample = (pages) => fileURLToPath(new URL("./fixtures/sample-" + pages + "-pages.pdf", import.meta.url));

test("Counts both PDFs on the server and reproduces 11 printed pages on 8 sheets", async () => {
  const three = await countPages(sample(3), "pdf");
  const five = await countPages(sample(5), "pdf");
  assert.deepEqual([three, five], [3, 5]);
  const first = buildPlan({ ...base, copies: 3, colorMode: "color", pageMode: "custom", range: "2-3", sides: "double" }, three, "pdf");
  const second = buildPlan({ ...base, pageCount: 9000, printedPages: 123 }, five, "pdf");
  assert.equal(second.pageCount, 5);
  assert.equal(totalFor([first, second], "printedPages"), 11);
  assert.equal(totalFor([first, second], "sheets"), 8);
});

test("Each odd duplex copy starts on a fresh sheet", () => {
  const plan = buildPlan({ ...base, pageMode: "custom", range: "1, 3-4", sides: "double", copies: 2 }, 5, "pdf");
  assert.equal(plan.printedPages, 6);
  assert.equal(plan.sheets, 4);
});

test("Rejects bad ranges, copies, paper and missing preferences", () => {
  for (const range of ["", "0", "1,", "1-3,3", "3-1", "1.2", "6"]) {
    assert.throws(() => buildPlan({ ...base, pageMode: "custom", range }, 5, "pdf"));
  }
  for (const copies of [0, 1.5, "1", 101]) {
    assert.throws(() => buildPlan({ ...base, copies }, 5, "pdf"));
  }
  assert.throws(() => buildPlan({ ...base, paperSize: "A0" }, 5, "pdf"));
  assert.throws(() => readSubmission(JSON.stringify({ requestId: "a".repeat(32), files: [base] }), 2));
});

test("Images are one page and Word totals remain unknown", async () => {
  assert.equal(await countPages("", "png"), 1);
  assert.equal(buildPlan(base, await countPages("", "docx"), "docx").sheets, null);
});

test("Order documents do not expire while active and have no price or paid flag from the client", async () => {
  const order = new Order({
    orderId: "PR-TEST", requestId: "a".repeat(32), fingerprint: "demo",
    shop: "00112233445566778899aabb", shopId: "SHOP001", totalSizeBytes: 3,
    files: [{ document: "00112233445566778899aabc", ...buildPlan(base, 2, "pdf") }],
  });
  await order.validate();
  assert.equal(order.paymentStatus, "pending");
  assert.equal(order.expiresAt, null);
  assert.equal(order.get("price"), undefined);
  const doc = new Document({
    shop: order.shop, order: order._id, originalName: "sample.pdf",
    storageKey: "demo", extension: "pdf", mimeType: "application/pdf", sizeBytes: 3,
  });
  await doc.validate();
  assert.equal(doc.expiresAt, null);
});
