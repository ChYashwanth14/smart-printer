import test from "node:test";
import assert from "node:assert/strict";
import { normalizeClientOrigin } from "../config/clientOrigin.js";
import { changeAdministratorPassword } from "../controllers/adminAuthController.js";
import Administrator from "../models/Administrator.js";
import { hashPassword } from "../utils/password.js";
import ShopOwner from "../models/ShopOwner.js";
import Shop from "../models/Shop.js";
import { requireShopOwner } from "../middleware/authMiddleware.js";

test("development client origins normalize localhost aliases consistently", () => {
  assert.equal(normalizeClientOrigin("http://127.0.0.1:5173"), "http://localhost:5173");
  assert.equal(normalizeClientOrigin("http://localhost:5173/"), "http://localhost:5173");
  assert.equal(normalizeClientOrigin("http://[::1]:5173"), "http://localhost:5173");
});

test("administrator password change regenerates the session and invalidates stale timestamps", async () => {
  const credentials = await hashPassword("CurrentAdmin123");
  const originalFind = Administrator.findOne;
  const originalUpdate = Administrator.updateOne;
  try {
    Administrator.findOne = () => ({
      select: async () => ({
        _id: "admin-a",
        isActive: true,
        ...credentials,
      }),
    });
    let update;
    Administrator.updateOne = async (filter, operation) => {
      update = { filter, operation };
      return { modifiedCount: 1 };
    };
    const session = {
      administratorId: "admin-a",
      passwordChangedAt: 1,
      regenerate(callback) { callback(); },
      save(callback) { callback(); },
    };
    let body;
    await changeAdministratorPassword(
      {
        administrator: { _id: "admin-a" },
        session,
        body: {
          currentPassword: "CurrentAdmin123",
          newPassword: "ReplacementAdmin123",
          confirmPassword: "ReplacementAdmin123",
        },
      },
      { json(value) { body = value; } }
    );
    assert.ok(update.operation.$set.passwordChangedAt instanceof Date);
    assert.equal(session.passwordChangedAt, update.operation.$set.passwordChangedAt.getTime());
    assert.equal(body.success, true);
  } finally {
    Administrator.findOne = originalFind;
    Administrator.updateOne = originalUpdate;
  }
});

test("owner middleware rejects stale sessions and allows only the forced password change", async () => {
  const originalOwnerFind = ShopOwner.findOne;
  const originalShopFind = Shop.findOne;
  try {
    ShopOwner.findOne = async () => ({
      _id: "owner-a",
      shop: "shop-a",
      shopId: "SHOP-1234ABCD",
      isActive: true,
      mustChangePassword: true,
      passwordChangedAt: new Date("2026-12-18T10:00:00Z"),
    });
    Shop.findOne = async () => ({
      _id: "shop-a",
      shopId: "SHOP-1234ABCD",
      isActive: true,
    });

    let status;
    const stale = {
      session: {
        ownerId: "owner-a",
        shopId: "shop-a",
        passwordChangedAt: 1,
      },
      status(code) { status = code; return this; },
      json() {},
    };
    await requireShopOwner(stale, stale, () => {});
    assert.equal(status, 401);

    let forbiddenStatus;
    const forced = {
      session: {
        ownerId: "owner-a",
        shopId: "shop-a",
        passwordChangedAt: new Date("2026-12-18T10:00:00Z").getTime(),
      },
      path: "/orders",
      status(code) { forbiddenStatus = code; return this; },
      json() {},
    };
    await requireShopOwner(forced, forced, () => {});
    assert.equal(forbiddenStatus, 403);

    let nextCalled = false;
    await requireShopOwner({
      session: forced.session,
      path: "/password/change",
    }, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally {
    ShopOwner.findOne = originalOwnerFind;
    Shop.findOne = originalShopFind;
  }
});
