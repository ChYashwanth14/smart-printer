import test from "node:test";
import assert from "node:assert/strict";
import Administrator from "../models/Administrator.js";
import Shop from "../models/Shop.js";
import ShopOwner from "../models/ShopOwner.js";
import { requireAdministrator } from "../middleware/adminAuthMiddleware.js";
import { slugifyShopName, generateUniqueShopIdentity } from "../utils/shopIdentity.js";
import { editShop, setShopStatus } from "../controllers/adminController.js";

test("administrator model is separate from shop-owner and customer models", () => {
  assert.equal(Administrator.modelName, "Administrator");
  assert.equal(ShopOwner.modelName, "ShopOwner");
  assert.equal(Shop.modelName, "Shop");
  assert.notEqual(Administrator.modelName, ShopOwner.modelName);
});

test("shop slugs are stable, URL-safe and remain unique", async () => {
  assert.equal(slugifyShopName("  ABC Xerox & Prints  "), "abc-xerox-prints");
  assert.equal(slugifyShopName("Café Pró"), "cafe-pro");

  const originalExists = Shop.exists;
  let slugChecks = 0;
  try {
    Shop.exists = async (filter) => {
      if (filter.slug) {
        slugChecks++;
        return slugChecks === 1 ? { _id: "existing" } : null;
      }
      return null;
    };
    const identity = await generateUniqueShopIdentity("Central Print");
    assert.match(identity.shopId, /^SHOP-[A-F0-9]{8}$/);
    assert.equal(identity.slug, "central-print-2");
  } finally {
    Shop.exists = originalExists;
  }
});

test("administrator middleware rejects missing or stale sessions", async () => {
  const originalFind = Administrator.findOne;
  try {
    Administrator.findOne = async () => ({
      _id: "admin-a",
      username: "admin",
      isActive: true,
      passwordChangedAt: new Date("2026-12-17T10:00:00Z"),
    });

    let status;
    const denied = {
      session: {},
      status(code) { status = code; return this; },
      json() {},
    };
    await requireAdministrator(denied, denied, () => {});
    assert.equal(status, 401);

    let nextCalled = false;
    await requireAdministrator({
      session: {
        administratorId: "admin-a",
        passwordChangedAt: new Date("2026-12-17T10:00:00Z").getTime(),
      },
    }, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally {
    Administrator.findOne = originalFind;
  }
});

test("shop activation updates the shop and synchronizes owner activity", async () => {
  const originalShopFind = Shop.findOneAndUpdate;
  const originalOwnerUpdate = ShopOwner.updateOne;
  try {
    let ownerFilter;
    let ownerUpdate;
    Shop.findOneAndUpdate = async (filter, update) => {
      assert.equal(filter.shopId, "SHOP-1234ABCD");
      assert.equal(update.$set.isActive, false);
      return { _id: "shop-a", shopId: "SHOP-1234ABCD", isActive: false };
    };
    ShopOwner.updateOne = async (filter, update) => {
      ownerFilter = filter;
      ownerUpdate = update;
      return { modifiedCount: 1 };
    };

    let body;
    await setShopStatus(
      {
        params: { shopId: "SHOP-1234ABCD" },
        body: { isActive: false },
      },
      { json(value) { body = value; } }
    );
    assert.equal(ownerFilter.shop, "shop-a");
    assert.equal(ownerUpdate.$set.isActive, false);
    assert.deepEqual(body, { shopId: "SHOP-1234ABCD", isActive: false });
  } finally {
    Shop.findOneAndUpdate = originalShopFind;
    ShopOwner.updateOne = originalOwnerUpdate;
  }
});

test("administrator can edit shop details without changing identity or credentials", async () => {
  const originalShopFind = Shop.findOne;
  const originalOwnerUpdate = ShopOwner.updateOne;
  try {
    const saved = [];
    const shop = {
      _id: "shop-a",
      shopId: "SHOP-1234ABCD",
      shopName: "Old Print",
      slug: "old-print",
      address: "Old address",
      isActive: true,
      storageUsedBytes: 400 * 1000 * 1000,
      storageLimitBytes: 3 * 1000 * 1000 * 1000,
      retentionHours: 48,
      async save() { saved.push({ ...this }); },
    };
    Shop.findOne = async () => shop;
    let ownerUpdate;
    ShopOwner.updateOne = async (filter, update) => {
      ownerUpdate = { filter, update };
      return { modifiedCount: 1 };
    };

    let body;
    await editShop(
      {
        params: { shopId: "SHOP-1234ABCD" },
        body: {
          shopName: "Central Prints",
          ownerName: "New Owner",
          address: "New address",
          storageLimitGB: 5,
          retentionHours: 72,
        },
      },
      { json(value) { body = value; } }
    );

    assert.equal(saved.length, 1);
    assert.equal(shop.shopName, "Central Prints");
    assert.equal(shop.address, "New address");
    assert.equal(shop.storageLimitBytes, 5 * 1000 * 1000 * 1000);
    assert.equal(shop.retentionHours, 72);
    assert.equal(shop.shopId, "SHOP-1234ABCD");
    assert.equal(shop.slug, "old-print");
    assert.deepEqual(ownerUpdate, {
      filter: { shop: "shop-a" },
      update: { $set: { ownerName: "New Owner" } },
    });
    assert.equal(body.shop.shopName, "Central Prints");
  } finally {
    Shop.findOne = originalShopFind;
    ShopOwner.updateOne = originalOwnerUpdate;
  }
});

test("administrator shop edit rejects quota below current usage", async () => {
  const originalShopFind = Shop.findOne;
  try {
    Shop.findOne = async () => ({
      shopId: "SHOP-1234ABCD",
      shopName: "Old Print",
      storageUsedBytes: 600 * 1000 * 1000,
    });
    await assert.rejects(
      editShop(
        {
          params: { shopId: "SHOP-1234ABCD" },
          body: {
            shopName: "Central Prints",
            ownerName: "Owner",
            address: "Address",
            storageLimitGB: 0.1,
            retentionHours: 48,
          },
        },
        { json() {} }
      ),
      /cannot be lower than current usage/
    );
  } finally {
    Shop.findOne = originalShopFind;
  }
});
