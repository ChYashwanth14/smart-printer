import Order from "../models/Order.js";
import { queueOrderDocumentDeletion } from "../services/documentLifecycle.js";
import { kolkataDateKey, kolkataDayBounds } from "../utils/kolkataDate.js";

const states = ["new","printing","ready","completed","cancelled"];
const perPage = 12;

function presetBounds(preset, now = new Date()) {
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
    return { start: kolkataDayBounds(`${y}-${String(m).padStart(2, "0")}-01`).start, end: kolkataDayBounds(todayKey).end };
  }
  if (preset === "lastMonth") {
    const [y, m] = todayKey.split("-").map(Number);
    const firstLast = new Date(Date.UTC(y, m - 2, 1));
    const firstThis = new Date(Date.UTC(y, m - 1, 1));
    const lastKey = `${firstThis.getUTCFullYear()}-${String(firstThis.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const lastMonthKey = `${firstLast.getUTCFullYear()}-${String(firstLast.getUTCMonth() + 1).padStart(2, "0")}-01`;
    return { start: kolkataDayBounds(lastMonthKey).start, end: kolkataDayBounds(lastKey).start };
  }
  return null;
}

export function buildQueue(shop, {status="all", q="", page="1", view="live", preset="", from="", to=""}) {
  if (!["all",...states,"pending"].includes(status) || typeof q!=="string" ||
      q.length>80 || typeof page!=="string" || !/^[1-9]\d{0,5}$/.test(page)) return null;
  const filter = {};
  if (view === "history") filter.orderStatus = {$in:["completed","cancelled"]};
  else if (view === "live") filter.orderStatus = {$in:["new","printing","ready"]};
  if (status==="pending") {
    filter.paymentStatus="pending";
    filter.orderStatus={$in:["new","printing","ready"]};
  } else if (status!=="all") filter.orderStatus=status;
  if (q.trim()) {
    const literal = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), "i");
    const token = Number(q.trim().replace(/^#/, ""));
    filter.$or=[{orderId:literal},{customerFolderName:literal}];
    if (Number.isInteger(token) && token > 0) filter.$or.push({dailyToken:token});
  }
  let bounds = presetBounds(preset);
  if (!bounds && (from || to)) {
    const start = from ? kolkataDayBounds(from)?.start : null;
    const endKey = to || from;
    const end = endKey ? kolkataDayBounds(endKey)?.end : null;
    if (!start || !end) return null;
    bounds = { start, end };
  }
  if (bounds) {
    filter.$expr={$and:[
      {$gte:[{$ifNull:["$receivedAt","$createdAt"]},bounds.start]},
      {$lt:[{$ifNull:["$receivedAt","$createdAt"]},bounds.end]},
    ]};
  }
  const today = presetBounds("today");
  return [
    {$match:{shop,orderStatus:{$in:states}}},
    {$sort:{createdAt:-1,_id:-1}},
    {$facet:{
      stats:[{$group:{_id:{state:"$orderStatus",payment:"$paymentStatus"},n:{$sum:1}}}],
      daily:[{$match:{ $expr:{ $and:[
        {$gte:[{$ifNull:["$receivedAt","$createdAt"]},today.start]},
        {$lt:[{$ifNull:["$receivedAt","$createdAt"]},today.end]},
      ]}}},{$group:{_id:"$orderStatus",n:{$sum:1}}}],
      recent:[{$match:{orderStatus:"new"}},{$limit:24},{$project:{_id:0,orderId:1}}],
      total:[{$match:filter},{$count:"n"}],
      items:[{$match:filter},{$skip:(Number(page)-1)*perPage},{$limit:perPage},
        {$project:{_id:0,orderId:1,orderStatus:1,paymentStatus:1,customerFolderName:1,
          printedPages:1,sheets:1,createdAt:1,expiresAt:1,completedAt:1,dailyToken:1,dailyTokenDate:1,fileCount:{$size:"$files"}}}]
    }}
  ];
}

export async function queue(req,res) {
  const pipeline = buildQueue(req.shop._id,req.query);
  if(!pipeline) return res.status(400).json({message:"Invalid search or filter."});
  const [result] = await Order.aggregate(pipeline);
  const counts = {all:0,pending:0};
  for(const {_id:{state,payment},n} of result.stats){
    counts[state]=(counts[state]||0)+n;
    counts.all+=n;
    if(payment==="pending" && state!=="cancelled") counts.pending+=n;
  }
  const daily = {received:0,new:0,printing:0,ready:0,completed:0,cancelled:0};
  for (const row of result.daily) {
    daily[row._id] = (daily[row._id] || 0) + row.n;
    daily.received += row.n;
  }
  res.json({shopId:req.shop.shopId,shopName:req.shop.shopName,items:result.items,
    recent:result.recent.map(r=>r.orderId),counts,daily,total:result.total[0]?.n||0,perPage,now:Date.now()});
}

export function decide({action,orderStatus:s,paymentStatus:p}, now=new Date(), retentionHours=48){
  if(!states.includes(s)||!["pending","received"].includes(p)) return null;
  if(action==="pay" && p==="pending" && ["new","printing","ready","completed"].includes(s))
    return {paymentStatus:"received",paidAt:now};
  if(action==="start" && s==="new") return {orderStatus:"printing",printingAt:now};
  if(action==="ready" && s==="printing") return {orderStatus:"ready",readyAt:now};
  if(action==="complete" && ["printing","ready"].includes(s) && p==="received") {
    const hours = Number.isSafeInteger(retentionHours) && retentionHours >= 1
      ? retentionHours
      : 48;
    return {orderStatus:"completed",completedAt:now,expiresAt:new Date(now.getTime()+hours*3600000)};
  }
  if(action==="complete_paid" && ["printing","ready"].includes(s) && p==="pending") {
    const hours = Number.isSafeInteger(retentionHours) && retentionHours >= 1 ? retentionHours : 48;
    return {orderStatus:"completed",completedAt:now,expiresAt:new Date(now.getTime()+hours*3600000),paymentStatus:"received",paidAt:now};
  }
  if(action==="complete_pending" && ["printing","ready"].includes(s) && p==="pending") {
    const hours = Number.isSafeInteger(retentionHours) && retentionHours >= 1 ? retentionHours : 48;
    return {orderStatus:"completed",completedAt:now,expiresAt:new Date(now.getTime()+hours*3600000),paymentStatus:"pending"};
  }
  if(action==="cancel" && ["new","printing","ready"].includes(s))
    return {orderStatus:"cancelled",cancelledAt:now,expiresAt:now};
  return null;
}

export async function change(req,res) {
  const {orderId}=req.params;
  const body=req.body||{};
  const fields=decide(body, new Date(), req.shop.retentionHours);
  if(!fields || !/^PR-[A-F0-9]{12}$/.test(orderId))
    return res.status(400).json({message:"Invalid change for this order."});
  // Match both previous values so two counters cannot overwrite one another.
  const result=await Order.updateOne({
    shop:req.shop._id,orderId,orderStatus:body.orderStatus,paymentStatus:body.paymentStatus
  },{$set:fields},{runValidators:true});
  if(result.matchedCount!==1) return res.status(409).json({message:"Order unavailable or already updated. Check the refreshed list."});
  if(body.action==="cancel") {
    await queueOrderDocumentDeletion(req.shop._id, orderId, "cancelled");
  }
  res.json({success:true});
}
