import ShopOwner from "../models/ShopOwner.js";
import Shop from "../models/Shop.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import Order from "../models/Order.js";

const run = (session, method) => new Promise((resolve, reject) =>
  session[method](err => err ? reject(err) : resolve()));

export function getCurrentOwner(req, res) {
  const {shopName, shopId, slug} = req.shop;
  res.json({
    ownerName:req.owner.ownerName,
    shopName,
    shopId,
    slug,
    mustChangePassword:Boolean(req.owner.mustChangePassword),
  });
}

let active = 0;
export async function login(req, res) {
  const {shopId, password} = req.body ?? {};
  if (typeof shopId !== "string" || !shopId.trim() || shopId.length > 50 ||
      typeof password !== "string" || !password || password.length > 128)
    return res.status(400).json({message:"Enter your shop ID and password."});
  if (active >= 2) return res.status(429).json({message:"Server busy. Try again shortly."});
  active++;
  try {
    const owner = await ShopOwner.findOne({shopId:shopId.trim().toUpperCase()})
      .select("+passwordHash +passwordSalt");
    const valid = await verifyPassword(password, owner?.passwordHash ?? "0".repeat(128),
      owner?.passwordSalt ?? "0".repeat(64));
    const shop = valid && owner?.isActive && await Shop.findOne({
      _id:owner.shop, shopId:owner.shopId, isActive:true
    });
    if (!shop) return res.status(401).json({message:"Check your credentials or contact the administrator."});
    await run(req.session,"regenerate");
    await ShopOwner.updateOne({_id:owner._id}, {$set:{lastLoginAt:new Date()}});
    req.session.ownerId = String(owner._id);
    req.session.shopId = String(shop._id);
    req.session.passwordChangedAt = owner.passwordChangedAt.getTime();
    await run(req.session,"save");
    req.owner = owner;
    req.shop = shop;
    getCurrentOwner(req,res);
  } finally { active--; }
}

export async function logout(req,res) {
  await run(req.session,"destroy");
  res.clearCookie("printnear.sid",{path:"/",httpOnly:true,sameSite:"lax",
    secure:process.env.NODE_ENV==="production"});
  res.json({success:true});
}

export async function changeOwnerPassword(req,res) {
  const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string" ||
      typeof confirmPassword !== "string") {
    return res.status(400).json({message:"Enter your current password and new password."});
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({message:"New password and confirmation do not match."});
  }
  if (newPassword.length < 12 || newPassword.length > 128) {
    return res.status(400).json({message:"Password must contain 12 to 128 characters."});
  }

  const owner = await ShopOwner.findOne({
    _id:req.owner._id,
    shop:req.shop._id,
  }).select("+passwordHash +passwordSalt");
  if (!owner) return res.status(401).json({message:"Please sign in again."});
  const valid = await verifyPassword(
    currentPassword,
    owner.passwordHash,
    owner.passwordSalt
  );
  if (!valid) return res.status(401).json({message:"The current password is incorrect."});

  const credentials = await hashPassword(newPassword);
  const changedAt = new Date();
  await ShopOwner.updateOne(
    {_id:owner._id,shop:req.shop._id},
    {$set:{...credentials,passwordChangedAt:changedAt,mustChangePassword:false}}
  );
  await run(req.session,"regenerate");
  req.session.ownerId = String(owner._id);
  req.session.shopId = String(req.shop._id);
  req.session.passwordChangedAt = changedAt.getTime();
  await run(req.session,"save");
  res.json({success:true,message:"Password changed successfully."});
}

export async function orders(req,res) {
  const items = await Order.find({shop:req.shop._id,orderStatus:{$in:["new","printing","ready","completed"]}})
    .sort({createdAt:-1}).limit(30)
    .select("orderId customerFolderName orderStatus printedPages sheets createdAt paymentStatus -_id")
    .lean();
  res.json({items});
}
