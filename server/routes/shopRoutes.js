import express from "express";

import {
  getShopBySlug,
} from "../controllers/shopController.js";

const router = express.Router();

// Retrieve shop details using its unique slug
router.get("/:slug", getShopBySlug);

export default router;