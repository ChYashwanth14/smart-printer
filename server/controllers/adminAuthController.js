import Administrator from "../models/Administrator.js";
import { verifyPassword } from "../utils/password.js";

const run = (session, method) => new Promise((resolve, reject) =>
  session[method]((error) => error ? reject(error) : resolve()));

export async function adminLogin(req, res) {
  const { username, password } = req.body ?? {};
  if (typeof username !== "string" || username.length > 80 ||
      typeof password !== "string" || !password || password.length > 128) {
    return res.status(400).json({ message: "Enter your administrator username and password." });
  }
  const administrator = await Administrator.findOne({
    username: username.trim().toLowerCase(),
  }).select("+passwordHash +passwordSalt");

  const valid = await verifyPassword(
    password,
    administrator?.passwordHash ?? "0".repeat(128),
    administrator?.passwordSalt ?? "0".repeat(64)
  );
  if (!valid || !administrator?.isActive) {
    return res.status(401).json({ message: "Invalid administrator credentials." });
  }

  await run(req.session, "regenerate");
  await Administrator.updateOne(
    { _id: administrator._id },
    { $set: { lastLoginAt: new Date() } }
  );
  req.session.administratorId = String(administrator._id);
  req.session.passwordChangedAt = administrator.passwordChangedAt.getTime();
  await run(req.session, "save");
  res.json({ username: administrator.username });
}

export async function adminLogout(req, res) {
  await run(req.session, "destroy");
  res.clearCookie("printnear.admin.sid", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  res.json({ success: true });
}

export function adminMe(req, res) {
  res.json({ username: req.administrator.username });
}
