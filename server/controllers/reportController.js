import Order from "../models/Order.js";
import { kolkataDateKey, kolkataDayBounds } from "../utils/kolkataDate.js";

function monthStart(year, month) {
  return kolkataDayBounds(`${year}-${String(month).padStart(2, "0")}-01`).start;
}

export function reportBounds({ preset = "today", from = "", to = "" }, now = new Date()) {
  const todayKey = kolkataDateKey(now);
  if (preset === "today") return kolkataDayBounds(todayKey);
  if (preset === "yesterday") {
    const [y, m, d] = todayKey.split("-").map(Number);
    const key = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
    return kolkataDayBounds(key);
  }
  if (preset === "last7") {
    const [y, m, d] = todayKey.split("-").map(Number);
    const startKey = new Date(Date.UTC(y, m - 1, d - 6)).toISOString().slice(0, 10);
    return { start: kolkataDayBounds(startKey).start, end: kolkataDayBounds(todayKey).end };
  }
  if (preset === "thisMonth") {
    const [y, m] = todayKey.split("-").map(Number);
    return { start: monthStart(y, m), end: kolkataDayBounds(todayKey).end };
  }
  if (preset === "lastMonth") {
    const [y, m] = todayKey.split("-").map(Number);
    const firstThis = monthStart(y, m);
    const previous = new Date(Date.UTC(y, m - 2, 1));
    return {
      start: monthStart(previous.getUTCFullYear(), previous.getUTCMonth() + 1),
      end: firstThis,
    };
  }
  if (from) {
    const start = kolkataDayBounds(from)?.start;
    const endKey = to || from;
    const end = kolkataDayBounds(endKey)?.end;
    if (start && end) return { start, end };
  }
  return null;
}

export async function shopReport(req, res) {
  const bounds = reportBounds(req.query);
  if (!bounds) return res.status(400).json({ message: "Choose a valid report date range." });
  const shop = req.shop._id;
  const [received, completed, cancelled, totals, outstanding, periodPayments] = await Promise.all([
    Order.countDocuments({
      shop,
      $expr: {$and:[
        {$gte:[{$ifNull:["$receivedAt","$createdAt"]},bounds.start]},
        {$lt:[{$ifNull:["$receivedAt","$createdAt"]},bounds.end]},
      ]},
    }),
    Order.countDocuments({
      shop,
      completedAt: {$gte:bounds.start,$lt:bounds.end},
    }),
    Order.countDocuments({
      shop,
      cancelledAt: {$gte:bounds.start,$lt:bounds.end},
    }),
    Order.aggregate([
      {$match:{
        shop,
        completedAt:{$gte:bounds.start,$lt:bounds.end},
      }},
      {$unwind:{path:"$files",preserveNullAndEmptyArrays:true}},
      {$group:{
        _id:"$_id",
        printedPages:{$first:{$ifNull:["$printedPages",0]}},
        sheets:{$first:{$ifNull:["$sheets",0]}},
        bwPages:{$sum:{$cond:[{$eq:["$files.colorMode","bw"]},{$ifNull:["$files.printedPages",0]},0]}},
        colorPages:{$sum:{$cond:[{$eq:["$files.colorMode","color"]},{$ifNull:["$files.printedPages",0]},0]}},
      }},
      {$group:{
        _id:null,
        completedOrders:{$sum:1},
        printedPages:{$sum:"$printedPages"},
        sheets:{$sum:"$sheets"},
        bwPages:{$sum:"$bwPages"},
        colorPages:{$sum:"$colorPages"},
      }},
    ]),
    Order.aggregate([
      {$match:{shop,orderStatus:{$in:["new","printing","ready"]}}},
      {$group:{_id:"$paymentStatus",count:{$sum:1}}},
    ]),
    Order.aggregate([
      {$match:{
        shop,
        $expr:{$and:[
          {$gte:[{$ifNull:["$receivedAt","$createdAt"]},bounds.start]},
          {$lt:[{$ifNull:["$receivedAt","$createdAt"]},bounds.end]},
        ]},
      }},
      {$group:{_id:"$paymentStatus",count:{$sum:1}}},
    ]),
  ]);
  const aggregate = totals[0] || {};
  const payment = Object.fromEntries(outstanding.map((row) => [row._id, row.count]));
  const periodPayment = Object.fromEntries(periodPayments.map((row) => [row._id, row.count]));
  res.json({
    start: bounds.start,
    end: bounds.end,
    ordersReceived: received,
    completedOrders: completed,
    cancelledOrders: cancelled,
    outstandingOrders: payment.pending || 0,
    printedPages: aggregate.printedPages || 0,
    sheets: aggregate.sheets || 0,
    bwPages: aggregate.bwPages || 0,
    colorPages: aggregate.colorPages || 0,
    paidCount: periodPayment.received || 0,
    pendingPaymentCount: periodPayment.pending || 0,
  });
}
