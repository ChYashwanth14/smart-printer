// E:\smartprinter\server\services\r2Service.js

import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

import { randomUUID } from "node:crypto";

import {
  r2Client,
  R2_BUCKET_NAME,
} from "../config/r2.js";

export const generateStorageKey = (
  shopId,
  extension
) => {
  return `shops/${shopId}/${randomUUID()}.${extension}`;
};

export const uploadToR2 = async (
  shopId,
  buffer,
  mimeType,
  extension,
  storageKey = generateStorageKey(shopId, extension)
) => {
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: storageKey,
    Body: buffer,
    ContentType: mimeType,
    ContentLength: buffer.length,
  });

  await r2Client.send(command);

  return storageKey;
};

export const getFromR2 = async (storageKey) => {
  const command = new GetObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: storageKey,
  });

  const response = await r2Client.send(command);

  return response.Body;
};

export const deleteFromR2 = async (storageKey) => {
  const command = new DeleteObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: storageKey,
  });

  await r2Client.send(command);
};