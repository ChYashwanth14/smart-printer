import express from "express";

import {
  verifyUploadShop,
  validateUpload,
} from "../controllers/documentController.js";

import {
  uploadDocuments,
} from "../middleware/uploadMiddleware.js";

const router = express.Router();

router.post(
  "/:slug/upload",
  verifyUploadShop,
  uploadDocuments,
  validateUpload
);

export default router;