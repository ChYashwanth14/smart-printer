import Administrator from "../models/Administrator.js";

export async function requireAdministrator(req, res, next) {
  const { administratorId, passwordChangedAt } = req.session;
  if (!administratorId) {
    return res.status(401).json({ message: "Administrator sign-in required." });
  }
  const administrator = await Administrator.findOne({
    _id: administratorId,
    isActive: true,
  });
  if (!administrator ||
      administrator.passwordChangedAt.getTime() !== passwordChangedAt) {
    return res.status(401).json({ message: "Please sign in again." });
  }
  req.administrator = administrator;
  next();
}
