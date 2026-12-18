import test from "node:test";
import assert from "node:assert/strict";
import ShopOwner from "../models/ShopOwner.js";
import Administrator from "../models/Administrator.js";
import { hashPassword } from "../utils/password.js";
import { changeOwnerPassword } from "../controllers/authController.js";
import { changeAdministratorPassword } from "../controllers/adminAuthController.js";
import { resetOwnerPassword } from "../controllers/adminController.js";
import Shop from "../models/Shop.js";

test("owner password change validates confirmation and rotates session invalidation", async () => {
  const credentials = await hashPassword("CurrentPass123");
  const originalFind = ShopOwner.findOne;
  const originalUpdate = ShopOwner.updateOne;
  try {
    const owner = {
      _id: "owner-a",
      shop: "shop-a",
      ...credentials,
    };
    ShopOwner.findOne = () => ({ select: async () => owner });
    let update;
    ShopOwner.updateOne = async (filter, operation) => {
      update = { filter, operation };
      return { modifiedCount: 1 };
    };
    const session = {
      ownerId: "owner-a",
      shopId: "shop-a",
      passwordChangedAt: 1,
      regenerate(callback) { callback(); },
      save(callback) { callback(); },
    };
    let body;
    await changeOwnerPassword(
      {
        owner: { _id: "owner-a" },
        shop: { _id: "shop-a" },
        session,
        body: {
          currentPassword: "CurrentPass123",
          newPassword: "Replacement123",
          confirmPassword: "Replacement123",
        },
      },
      { json(value) { body = value; } }
    );
    assert.equal(update.operation.$set.mustChangePassword, false);
    assert.ok(update.operation.$set.passwordChangedAt instanceof Date);
    assert.ok(session.passwordChangedAt);
    assert.equal(body.success, true);
  } finally {
    ShopOwner.findOne = originalFind;
    ShopOwner.updateOne = originalUpdate;
  }
});

test("administrator password change requires matching new passwords", async () => {
  let body;
  await changeAdministratorPassword(
    {
      administrator: { _id: "admin-a" },
      session: {},
      body: {
        currentPassword: "CurrentPass123",
        newPassword: "Replacement123",
        confirmPassword: "Different123",
      },
    },
    { status() { return this; }, json(value) { body = value; } }
  );
  assert.match(body.message, /do not match/i);
});

test("owner password reset creates a temporary password and requires forced change", async () => {
  const credentials = await hashPassword("Administrator123");
  const originalAdminFind = Administrator.findOne;
  const originalShopFind = Shop.findOne;
  const originalOwnerFind = ShopOwner.findOne;
  const originalOwnerUpdate = ShopOwner.updateOne;
  try {
    Administrator.findOne = () => ({
      select: async () => ({
        _id: "admin-a",
        isActive: true,
        ...credentials,
      }),
    });
    Shop.findOne = async () => ({
      _id: "shop-a",
      shopId: "SHOP-1234ABCD",
    });
    ShopOwner.findOne = () => ({
      select: async () => ({
        _id: "owner-a",
        shop: "shop-a",
        shopId: "SHOP-1234ABCD",
      }),
    });
    let update;
    ShopOwner.updateOne = async (filter, operation) => {
      update = { filter, operation };
      return { modifiedCount: 1 };
    };
    let body;
    await resetOwnerPassword(
      {
        administrator: { _id: "admin-a" },
        params: { shopId: "SHOP-1234ABCD" },
        body: { administratorPassword: "Administrator123" },
      },
      { status() { return this; }, json(value) { body = value; } }
    );
    assert.equal(update.operation.$set.mustChangePassword, true);
    assert.ok(update.operation.$set.passwordChangedAt instanceof Date);
    assert.match(body.temporaryPassword, /^[A-Za-z0-9_-]+$/);
  } finally {
    Administrator.findOne = originalAdminFind;
    Shop.findOne = originalShopFind;
    ShopOwner.findOne = originalOwnerFind;
    ShopOwner.updateOne = originalOwnerUpdate;
  }
});

test("account models preserve password change metadata and temporary-owner flag", () => {
  const owner = new ShopOwner({
    shop: "00112233445566778899aabb",
    shopId: "SHOP-1234ABCD",
    ownerName: "Owner",
    passwordHash: "0".repeat(128),
    passwordSalt: "0".repeat(64),
  });
  assert.equal(owner.mustChangePassword, false);
  owner.mustChangePassword = true;
  assert.equal(owner.mustChangePassword, true);
  assert.ok(Administrator.schema.path("passwordChangedAt"));
});
