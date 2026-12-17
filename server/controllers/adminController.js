import mongoose from "mongoose";
import QRCode from "qrcode";
import Shop from "../models/Shop.js";
import ShopOwner from "../models/ShopOwner.js";
import Order from "../models/Order.js";
import { hashPassword } from "../utils/password.js";
import { generateUniqueShopIdentity } from "../utils/shopIdentity.js";

const publicShop = "-passwordHash -passwordSalt";
const shopUrl = (slug) =>
  `${process.env.CLIENT_URL || "http://localhost:5173"}/shop/${encodeURIComponent(slug)}`;

function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status, publicMessage: message });
}

export async function dashboard(req, res) {
  const [shopStats, orderStats] = await Promise.all([
    Shop.aggregate([
      { $group: {
        _id: null,
        shops: { $sum: 1 },
        active: { $sum: { $cond: ["$isActive", 1, 0] } },
        storageUsedBytes: { $sum: "$storageUsedBytes" },
        storageLimitBytes: { $sum: "$storageLimitBytes" },
      } },
    ]),
    Order.aggregate([
      { $group: {
        _id: null,
        orders: { $sum: 1 },
        active: { $sum: { $cond: [{ $in: ["$orderStatus", ["new", "printing", "ready"]] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ["$orderStatus", "completed"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$orderStatus", "cancelled"] }, 1, 0] } },
      } },
    ]),
  ]);
  res.json({
    counts: {
      shops: shopStats[0]?.shops || 0,
      activeShops: shopStats[0]?.active || 0,
      storageUsedBytes: shopStats[0]?.storageUsedBytes || 0,
      storageLimitBytes: shopStats[0]?.storageLimitBytes || 0,
      orders: orderStats[0]?.orders || 0,
      activeOrders: orderStats[0]?.active || 0,
      completedOrders: orderStats[0]?.completed || 0,
      cancelledOrders: orderStats[0]?.cancelled || 0,
    },
  });
}

export async function listShops(req, res) {
  const shops = await Shop.find({}).sort({ createdAt: -1 }).lean();
  const shopIds = shops.map((shop) => shop._id);
  const [owners, counts] = await Promise.all([
    ShopOwner.find({ shop: { $in: shopIds } })
      .select(publicShop)
      .lean(),
    Order.aggregate([
      { $match: { shop: { $in: shopIds } } },
      { $group: { _id: "$shop", count: { $sum: 1 } } },
    ]),
  ]);
  const ownerByShop = new Map(owners.map((owner) => [String(owner.shop), owner]));
  const countByShop = new Map(counts.map((row) => [String(row._id), row.count]));
  res.json({
    shops: shops.map((shop) => {
      const owner = ownerByShop.get(String(shop._id));
      return {
        _id: String(shop._id),
        shopId: shop.shopId,
        shopName: shop.shopName,
        slug: shop.slug,
        address: shop.address,
        isActive: shop.isActive,
        storageLimitBytes: shop.storageLimitBytes,
        storageUsedBytes: shop.storageUsedBytes,
        retentionHours: shop.retentionHours,
        orderCount: countByShop.get(String(shop._id)) || 0,
        customerUrl: shopUrl(shop.slug),
        ownerName: owner?.ownerName || null,
        ownerActive: owner?.isActive || false,
      };
    }),
  });
}

export async function registerShop(req, res) {
  const body = req.body ?? {};
  const shopName = typeof body.shopName === "string" ? body.shopName.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const ownerName = typeof body.ownerName === "string" ? body.ownerName.trim() : "";
  const ownerPassword = typeof body.ownerPassword === "string" ? body.ownerPassword : "";
  const retentionHours = Number(body.retentionHours ?? 48);
  const storageLimitBytes = Number(body.storageLimitBytes ?? 3 * 1000 * 1000 * 1000);

  if (!shopName || shopName.length > 120) throw invalid("Enter a valid shop name.");
  if (!address || address.length > 300) throw invalid("Enter a valid shop address.");
  if (!ownerName || ownerName.length > 100) throw invalid("Enter a valid owner name.");
  if (!Number.isSafeInteger(retentionHours) || retentionHours < 1 || retentionHours > 720) {
    throw invalid("Retention hours must be between 1 and 720.");
  }
  if (!Number.isSafeInteger(storageLimitBytes) || storageLimitBytes < 1) {
    throw invalid("Enter a valid storage limit.");
  }

  const credentials = await hashPassword(ownerPassword);
  const { shopId, slug } = await generateUniqueShopIdentity(shopName);
  const session = await mongoose.startSession();
  let shop;
  try {
    await session.withTransaction(async () => {
      [shop] = await Shop.create([{
        shopId,
        shopName,
        slug,
        address,
        isActive: true,
        storageLimitBytes,
        storageUsedBytes: 0,
        retentionHours,
      }], { session });
      await ShopOwner.create([{
        shop: shop._id,
        shopId,
        ownerName,
        ...credentials,
        isActive: true,
      }], { session });
    });
  } catch (error) {
    if (error.code === 11000) throw invalid("Shop identity already exists. Retry registration.", 409);
    throw error;
  } finally {
    await session.endSession();
  }

  res.status(201).json({
    shop: {
      shopId: shop.shopId,
      shopName: shop.shopName,
      slug: shop.slug,
      address: shop.address,
      isActive: shop.isActive,
      customerUrl: shopUrl(shop.slug),
    },
  });
}

export async function setShopStatus(req, res) {
  const { shopId } = req.params;
  const { isActive } = req.body ?? {};
  if (typeof isActive !== "boolean" || !/^SHOP-[A-F0-9]{8}$/.test(shopId)) {
    throw invalid("Invalid shop status request.");
  }
  const shop = await Shop.findOneAndUpdate(
    { shopId },
    { $set: { isActive } },
    { new: true }
  );
  if (!shop) throw invalid("Shop not found.", 404);
  await ShopOwner.updateOne({ shop: shop._id }, { $set: { isActive } });
  res.json({
    shopId: shop.shopId,
    isActive: shop.isActive,
  });
}

export async function shopQr(req, res) {
  const { slug } = req.params;
  const shop = await Shop.findOne({ slug });
  if (!shop) throw invalid("Shop not found.", 404);
  const url = shopUrl(shop.slug);
  const svg = await QRCode.toString(url, {
    type: "svg",
    width: 600,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  res.set("Content-Type", "image/svg+xml");
  res.set("Content-Disposition", `inline; filename="${shop.slug}-qr.svg"`);
  res.send(svg);
}
