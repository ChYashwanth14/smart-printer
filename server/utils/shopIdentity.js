import { randomBytes } from "node:crypto";
import Shop from "../models/Shop.js";

export function shopIdFromRandom(random = randomBytes(4)) {
  return `SHOP-${random.toString("hex").toUpperCase().slice(0, 8)}`;
}

export function slugifyShopName(name) {
  return String(name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 55)
    .replace(/-+$/g, "");
}

export async function generateUniqueShopIdentity(shopName) {
  let shopId;
  do {
    shopId = shopIdFromRandom();
  } while (await Shop.exists({ shopId }));

  const base = slugifyShopName(shopName) || "printing-shop";
  let slug = base;
  let suffix = 2;
  while (await Shop.exists({ slug })) {
    const tail = `-${suffix++}`;
    slug = `${base.slice(0, 55 - tail.length)}${tail}`;
  }
  return { shopId, slug };
}
