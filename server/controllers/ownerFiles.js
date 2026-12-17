import {GetObjectCommand} from "@aws-sdk/client-s3";
import {pipeline} from "node:stream/promises";
import {R2_BUCKET_NAME, r2Client} from "../config/r2.js";
import Order from "../models/Order.js";
import Document from "../models/Document.js";

async function lookup(req) {
  const {orderId} = req.params;
  if (!/^PR-[A-F0-9]{12}$/.test(orderId)) return null;
  const shop = req.shop._id;
  const order = await Order.findOne({shop,orderId,
    orderStatus:{$in:["new","printing","ready","completed"]},
    $or:[{expiresAt:null},{expiresAt:{$gt:new Date()}}]}).lean();
  if (!order) return null;
  const docs = await Document.find({shop,order:order._id,status:"uploaded",
    _id:{$in:order.files.map(f=>f.document)},
    $or:[{expiresAt:null},{expiresAt:{$gt:new Date()}}]}).lean();
  return order.files.map(f => ({
    plan:f,doc:docs.find(d=>String(d._id)===String(f.document))
  }));
}

const missing = res=>res.status(404).json({message:"Order or document unavailable."});

export async function details(req,res){
  const rows = await lookup(req);
  if (!rows) return missing(res);
  res.json({files:rows.map(({plan,doc},index)=>({
    index,name:doc?.originalName || "Unavailable file",available:Boolean(doc),
    extension:doc?.extension,pageCount:plan.pageCount,range:plan.range,
    paperSize:plan.paperSize,colorMode:plan.colorMode,sides:plan.sides,
    copies:plan.copies,selectedPages:plan.selectedPages,sheets:plan.sheets
  }))});
}

export async function download(req,res){
  const {index} = req.params;
  if (!/^[0-9]$/.test(index)) return missing(res);
  const rows = await lookup(req);
  const doc = rows?.[Number(index)]?.doc;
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
