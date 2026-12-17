

import { readFile } from "node:fs/promises";

import {
  uploadToR2,
  getFromR2,
  deleteFromR2,
} from "../services/r2Service.js";

import { r2Client } from "../config/r2.js";

const testUpload = async () => {
  let storageKey;

  try {
    const buffer = await readFile(
      "E:/smartprinter/test.pdf"
    );

    console.log("PDF loaded successfully.");

    storageKey = await uploadToR2(
      "TEST",
      buffer,
      "application/pdf",
      "pdf"
    );

    console.log("Upload successful!");
    console.log("Storage key:", storageKey);

    const body = await getFromR2(storageKey);

    const downloaded = Buffer.from(
      await body.transformToByteArray()
    );

    if (!buffer.equals(downloaded)) {
      throw new Error("File verification failed.");
    }

    console.log("Download successful!");
    console.log("File integrity verified!");

  } catch (error) {
    console.error("R2 test failed:", error.message);
    process.exitCode = 1;

  } finally {
    try {
      if (storageKey) {
        await deleteFromR2(storageKey);
        console.log("Test file deleted successfully!");
      }
    } catch (error) {
      console.error("Cleanup failed:", error.message);
      process.exitCode = 1;
    }

    r2Client.destroy();
  }
};

testUpload();