import express from "express";
import { rateLimit } from "express-rate-limit";
import { createAdminSessionMiddleware } from "../config/adminSession.js";
import { requireAdministrator } from "../middleware/adminAuthMiddleware.js";
import { adminLogin, adminLogout, adminMe, changeAdministratorPassword } from "../controllers/adminAuthController.js";
import { dashboard, editShop, listShops, registerShop, resetOwnerPassword, setShopStatus, shopQr } from "../controllers/adminController.js";
import { CLIENT_ORIGIN } from "../config/clientOrigin.js";

const router = express.Router();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

let session;
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST" &&
      (req.get("Origin") !== CLIENT_ORIGIN ||
       !req.is("application/json"))) {
    return res.status(403).json({ message: "Open the administrator portal at the configured client URL." });
  }
  session ??= createAdminSessionMiddleware();
  session(req, res, (error) => {
    if (error) return next(error);
    if (!req.session) return next(new Error("Administrator sessions unavailable."));
    next();
  });
});

const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: "Too many administrator login attempts. Try again later." },
});
const passwordLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many password attempts. Try again later." },
});

router.post("/login", loginLimit, express.json({ limit: "4kb" }), wrap(adminLogin));
router.post("/logout", wrap(adminLogout));
router.get("/me", wrap(requireAdministrator), wrap(adminMe));
router.post("/password/change", passwordLimit, wrap(requireAdministrator), express.json({ limit: "4kb" }), wrap(changeAdministratorPassword));
router.get("/dashboard", wrap(requireAdministrator), wrap(dashboard));
router.get("/shops", wrap(requireAdministrator), wrap(listShops));
router.post("/shops", wrap(requireAdministrator), express.json({ limit: "8kb" }), wrap(registerShop));
router.patch("/shops/:shopId/status", wrap(requireAdministrator), express.json({ limit: "1kb" }), wrap(setShopStatus));
router.patch("/shops/:shopId", wrap(requireAdministrator), express.json({ limit: "8kb" }), wrap(editShop));
router.post("/shops/:shopId/owner/reset-password", passwordLimit, wrap(requireAdministrator), express.json({ limit: "2kb" }), wrap(resetOwnerPassword));
router.get("/shops/:slug/qr", wrap(requireAdministrator), wrap(shopQr));

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res.status(error.status || 500).json({
    message: error.status ? error.message : "Administrator service unavailable.",
  });
});

export default router;
