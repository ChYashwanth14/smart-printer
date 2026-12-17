import {
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";

import {
  r2Client,
  R2_BUCKET_NAME,
} from "../config/r2.js";

const testR2 = async () => {
  try {
    const response = await r2Client.send(
      new ListObjectsV2Command({
        Bucket: R2_BUCKET_NAME,
        MaxKeys: 1,
      })
    );

    console.log("--------------------------------");
    console.log("Cloudflare R2 connected successfully!");
    console.log(`Bucket: ${R2_BUCKET_NAME}`);
    console.log(`Objects returned: ${response.KeyCount}`);
    console.log("--------------------------------");

  } catch (error) {
    console.error(
      "Cloudflare R2 connection failed:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    r2Client.destroy();
  }
};

testR2();