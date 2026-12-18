import express from "express";
import { verifyUploadShop } from "../controllers/documentController.js";
import { createOrder } from "../controllers/orderController.js";
import { getTrackedOrder, cancelTrackedOrder } from "../controllers/trackingController.js";

const router = express.Router();
router.post("/:slug", verifyUploadShop, createOrder);
router.get("/track/:token", getTrackedOrder);
router.post("/track/:token/cancel", express.json({ limit: "1kb" }), cancelTrackedOrder);
export default router;
