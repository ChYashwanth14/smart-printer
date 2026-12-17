import mongoose from "mongoose";

const administratorSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 80,
  },
  passwordHash: { type: String, required: true, select: false },
  passwordSalt: { type: String, required: true, select: false },
  isActive: { type: Boolean, default: true },
  lastLoginAt: { type: Date, default: null },
  passwordChangedAt: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.model("Administrator", administratorSchema);
