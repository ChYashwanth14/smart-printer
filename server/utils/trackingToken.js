import { createHash, randomBytes } from "node:crypto";

export function createTrackingToken() {
  return randomBytes(32).toString("base64url");
}

export function hashTrackingToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) {
    return null;
  }
  return createHash("sha256").update(token).digest("hex");
}
