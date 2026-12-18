import {GetObjectCommand} from "@aws-sdk/client-s3";
import {pipeline} from "node:stream/promises";
import {R2_BUCKET_NAME, r2Client} from "../config/r2.js";
import Order from "../models/Order.js";
import Document from "../models/Document.js";
import { destructiveCleanupEnabled, cleanupDryRun, queueDocumentDeletionById, processDocumentDeletion } from "../services/documentLifecycle.js";

async function lookup(req) {
  const {orderId} = req.params;
  if (!/^PR-[A-F0-9]{12}$/.test(orderId)) return null;
  const shop = req.shop._id;
  const order = await Order.findOne({shop,orderId,
    orderStatus:{$in:["new","printing","ready","completed","cancelled"]}}).lean();
  if (!order) return null;
  const cancelled = order.orderStatus==="cancelled";
  const expired = order.orderStatus==="completed" && order.expiresAt && order.expiresAt<=new Date();
  const active = !cancelled && !expired;
  const docs = await Document.find({
    shop,
    order:order._id,
    status:active? "uploaded": {$in:["uploaded","deleted"]},
    _id:{$in:order.files.map(f=>f.document)}
  }).lean();
  return order.files.map(f => ({
    plan:f,
    doc:docs.find(d=>String(d._id)===String(f.document)),
    available: active && Boolean(docs.find(d=>String(d._id)===String(f.document) && d.status==="uploaded"))
  }));
}

const missing = res=>res.status(404).json({message:"Order or document unavailable."});

export async function details(req,res){
  const rows = await lookup(req);
  if (!rows) return missing(res);
  res.json({files:rows.map(({plan,doc,available},index)=>({
    index,name:doc?.originalName || "Unavailable file",available:Boolean(available),
    deletionState:doc?.deletionState || "none",
    deletionReason:doc?.deletionReason || null,
    deletedAt:doc?.deletedAt || null,
    extension:doc?.extension,pageCount:plan.pageCount,range:plan.range,
    paperSize:plan.paperSize,colorMode:plan.colorMode,sides:plan.sides,
    copies:plan.copies,selectedPages:plan.selectedPages,sheets:plan.sheets
  }))});
}

export async function download(req,res){
  const {index} = req.params;
  if (!/^[0-9]$/.test(index)) return missing(res);
  const rows = await lookup(req);
  const selected = rows?.[Number(index)];
  if (!selected?.available) return missing(res);
  const doc = selected.doc;
  if (!doc || !doc.storageKey.startsWith("shops/"+req.shop.shopId+"/")) return missing(res);
  try {
    const result = await r2Client.send(new GetObjectCommand({
      Bucket:R2_BUCKET_NAME, Key:doc.storageKey
    }));
    res.attachment(doc.originalName);
    res.set("Content-Type","application/octet-stream");
    res.set("X-Content-Type-Options","nosniff");
    res.set("Content-Length",String(doc.sizeBytes));
    await pipeline(result.Body,res);
  } catch(err) {
    if(res.headersSent || res.destroyed) return;
    if(err.name==="NoSuchKey") return missing(res);
    res.status(502).json({message:"Storage unavailable. Try again."});
  }
}

export async function removeDocument(req,res){
  const {orderId,index} = req.params;
  if (!/^PR-[A-F0-9]{12}$/.test(orderId) || !/^[0-9]$/.test(index)) {
    return res.status(400).json({message:"Invalid document deletion request."});
  }
  if (req.body?.confirm !== true) {
    return res.status(400).json({message:"Confirmation is required to delete this document."});
  }
  const shop = req.shop._id;
  const order = await Order.findOne({
    shop,
    orderId,
    orderStatus:{$in:["completed","cancelled"]}
  }).lean();
  if (!order) return res.status(409).json({message:"Documents can only be deleted from completed or cancelled orders."});

  const documentEntry = order.files[Number(index)];
  if (!documentEntry) return missing(res);
  const document = await queueDocumentDeletionById(shop,documentEntry.document,"manual");
  if (!document) return missing(res);

  if (!destructiveCleanupEnabled()) {
    return res.status(202).json({
      success:true,
      queued:true,
      deletionState:"queued",
      message:"Deletion queued. Enable destructive document cleanup to remove the R2 object."
    });
  }
  if (cleanupDryRun()) {
    return res.status(202).json({
      success:true,
      queued:true,
      deletionState:"queued",
      message:"Dry-run mode is active. No R2 object or quota was changed."
    });
  }

  const result = await processDocumentDeletion(document._id,shop);
  return res.json({
    success: result.deleted,
    queued: !result.deleted,
    deletionState: result.state,
  });
}
