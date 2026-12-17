// E:\smartprinter\server\controllers\documentController.js

import mongoose from "mongoose";

import Shop from "../models/Shop.js";
import Document from "../models/Document.js";

import {
  validateDocument,
} from "../utils/validateDocument.js";

import {
  generateStorageKey,
  uploadToR2,
  deleteFromR2,
} from "../services/r2Service.js";

import {
  reserveStorage,
  releaseStorage,
} from "../services/storageService.js";

// Verify shop

export const verifyUploadShop = async (req, res, next) => {
  try {
    const slug = req.params.slug.toLowerCase().trim();

    const shop = await Shop.findOne({
      slug,
      isActive: true,
    });

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: "Shop not found or currently unavailable.",
      });
    }

    req.shop = shop;

    next();

  } catch (error) {
    next(error);
  }
};

// Clean up failed uploads

const cleanupFailedUpload = async (
  shopId,
  documents
) => {
  for (const document of documents) {
    try {
      await deleteFromR2(document.storageKey);

      await mongoose.connection.transaction(
        async (session) => {
          const removed = await Document.findOneAndDelete(
            {
              _id: document._id,
              shop: shopId,
              status: "pending",
            },
            { session }
          );

          if (removed) {
            await releaseStorage(
              shopId,
              removed.sizeBytes,
              session
            );
          }
        }
      );

    } catch (error) {
      console.error(
        "Document cleanup pending:",
        document._id.toString(),
        error.message
      );
    }
  }
};

// Validate and store uploaded documents

export const validateUpload = async (req, res, next) => {
  try {
    const shop = req.shop;

    const documents = [];

    let totalSizeBytes = 0;

    // Validate all documents

    for (const file of req.files) {
      const metadata = await validateDocument(file);

      const storageKey = generateStorageKey(
        shop.shopId,
        metadata.extension
      );

      documents.push({
        _id: new mongoose.Types.ObjectId(),

        shop: shop._id,

        originalName: metadata.originalName,

        storageKey,

        mimeType: metadata.mimeType,

        extension: metadata.extension,

        sizeBytes: metadata.sizeBytes,

        pageCount: null,

        status: "pending",

        expiresAt: new Date(
          Date.now() +
          shop.retentionHours * 60 * 60 * 1000
        ),
      });

      totalSizeBytes += metadata.sizeBytes;
    }

    // Reserve storage and create pending records

    await mongoose.connection.transaction(
      async (session) => {
        await reserveStorage(
          shop._id,
          totalSizeBytes,
          session
        );

        await Document.insertMany(
          documents,
          { session }
        );
      }
    );

    // Upload documents to Cloudflare R2

    try {
      for (let i = 0; i < documents.length; i++) {
        const document = documents[i];

        await uploadToR2(
          shop.shopId,
          req.files[i].buffer,
          document.mimeType,
          document.extension,
          document.storageKey
        );
      }

    } catch (error) {
      await cleanupFailedUpload(
        shop._id,
        documents
      );

      console.error("R2 upload failed:", error.message);

      return res.status(502).json({
        success: false,
        message: "Document upload failed. Please try again.",
      });
    }

    // Mark documents as successfully uploaded

    const documentIds = documents.map(
      (document) => document._id
    );

    await mongoose.connection.transaction(
      async (session) => {
        const result = await Document.updateMany(
          {
            _id: { $in: documentIds },
            shop: shop._id,
            status: "pending",
          },

          {
            $set: {
              status: "uploaded",
            },
          },

          { session }
        );

        if (result.matchedCount !== documents.length) {
          throw new Error(
            "Unable to finalize all document records."
          );
        }
      }
    );

    // Return successful response

    return res.status(201).json({
      success: true,

      message: "Documents uploaded successfully.",

      data: {
        shopId: shop.shopId,

        shopName: shop.shopName,

        documentCount: documents.length,

        totalSizeBytes,

        stored: true,

        documents: documents.map((document) => ({
          documentId: document._id,

          originalName: document.originalName,

          extension: document.extension,

          sizeBytes: document.sizeBytes,

          status: "uploaded",

          expiresAt: document.expiresAt,
        })),
      },
    });

  } catch (error) {
    next(error);
  }
};