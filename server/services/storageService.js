// E:\smartprinter\server\services\storageService.js

import Shop from "../models/Shop.js";

export const reserveStorage = async (
  shopId,
  sizeBytes,
  session = null
) => {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new Error("Invalid storage reservation size.");
  }

  const shop = await Shop.findOneAndUpdate(
    {
      _id: shopId,
      isActive: true,

      $expr: {
        $lte: [
          {
            $add: ["$storageUsedBytes", sizeBytes],
          },
          "$storageLimitBytes",
        ],
      },
    },

    {
      $inc: {
        storageUsedBytes: sizeBytes,
      },
    },

    {
      returnDocument: "after",
      session,
    }
  );

  if (!shop) {
    const error = new Error(
      "Shop unavailable or insufficient storage."
    );

    error.status = 409;

    throw error;
  }

  return shop;
};

export const releaseStorage = async (
  shopId,
  sizeBytes,
  session = null
) => {
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new Error("Invalid storage release size.");
  }

  const shop = await Shop.findOneAndUpdate(
    {
      _id: shopId,

      storageUsedBytes: {
        $gte: sizeBytes,
      },
    },

    {
      $inc: {
        storageUsedBytes: -sizeBytes,
      },
    },

    {
      returnDocument: "after",
      session,
    }
  );

  if (!shop) {
    throw new Error(
      "Unable to release reserved storage."
    );
  }

  return shop;
};