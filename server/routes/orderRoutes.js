import express from "express";
import { verifyUploadShop } from "../controllers/documentController.js";
import { createOrder } from "../controllers/orderController.js";

const router = express.Router();
router.post("/:slug", verifyUploadShop, createOrder);
export default router;
