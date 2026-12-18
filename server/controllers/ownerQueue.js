import Order from "../models/Order.js";
import { queueOrderDocumentDeletion } from "../services/documentLifecycle.js";

const states = ["new","printing","ready","completed","cancelled"];
const perPage = 12;

export function buildQueue(shop, {status="all", q="", page="1"}) {
  if (!["all",...states,"pending"].includes(status) || typeof q!=="string" ||
      q.length>80 || typeof page!=="string" || !/^[1-9]\d{0,5}$/.test(page)) return null;
  const filter = {};
  if (status==="pending") {
    filter.paymentStatus="pending";
    filter.orderStatus={$ne:"cancelled"};
  } else if (status!=="all") filter.orderStatus=status;
  if (q.trim()) {
    const literal = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), "i");
    filter.$or=[{orderId:literal},{customerFolderName:literal}];
  }
  return [
    {$match:{shop,orderStatus:{$in:states}}},
    {$sort:{createdAt:-1,_id:-1}},
    {$facet:{
      stats:[{$group:{_id:{state:"$orderStatus",payment:"$paymentStatus"},n:{$sum:1}}}],
      recent:[{$match:{orderStatus:"new"}},{$limit:24},{$project:{_id:0,orderId:1}}],
      total:[{$match:filter},{$count:"n"}],
      items:[{$match:filter},{$skip:(Number(page)-1)*perPage},{$limit:perPage},
        {$project:{_id:0,orderId:1,orderStatus:1,paymentStatus:1,customerFolderName:1,
          printedPages:1,sheets:1,createdAt:1,expiresAt:1,completedAt:1,fileCount:{$size:"$files"}}}]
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
  res.json({shopId:req.shop.shopId,shopName:req.shop.shopName,items:result.items,
    recent:result.recent.map(r=>r.orderId),counts,total:result.total[0]?.n||0,perPage,now:Date.now()});
}

export function decide({action,orderStatus:s,paymentStatus:p}, now=new Date(), retentionHours=48){
  if(!states.includes(s)||!["pending","received"].includes(p)) return null;
  if(action==="pay" && p==="pending" && s!=="cancelled")
    return {paymentStatus:"received",paidAt:now};
  if(action==="start" && s==="new") return {orderStatus:"printing",printingAt:now};
  if(action==="ready" && s==="printing") return {orderStatus:"ready",readyAt:now};
  if(action==="complete" && s==="ready") {
    const hours = Number.isSafeInteger(retentionHours) && retentionHours >= 1
      ? retentionHours
      : 48;
    return {orderStatus:"completed",completedAt:now,expiresAt:new Date(now.getTime()+hours*3600000)};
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
