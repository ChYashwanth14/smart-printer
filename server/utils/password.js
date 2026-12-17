// E:\smartprinter\server\utils\password.js

import {
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

const options = {
  N: 131072,
  r: 8,
  p: 1,
  maxmem: 256 * 1024 * 1024,
};

export async function hashPassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  ) {
    throw new Error(
      "Password must contain 12 to 128 characters."
    );
  }

  const passwordSalt = randomBytes(32).toString("hex");

  const derivedKey = await scryptAsync(
    password,
    passwordSalt,
    64,
    options
  );

  return {
    passwordHash: derivedKey.toString("hex"),
    passwordSalt,
  };
}

export async function verifyPassword(
  password,
  passwordHash,
  passwordSalt
) {
  if (
    typeof password !== "string" ||
    password.length > 128 ||
    !/^[a-f0-9]{128}$/.test(passwordHash) ||
    !/^[a-f0-9]{64}$/.test(passwordSalt)
  ) {
    return false;
  }

  const derivedKey = await scryptAsync(
    password,
    passwordSalt,
    64,
    options
  );

  const storedHash = Buffer.from(passwordHash, "hex");

  return timingSafeEqual(derivedKey, storedHash);
}