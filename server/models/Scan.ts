import mongoose, { Schema } from "mongoose";

const ScanSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
  crop: String,
  diagnosis: String,
  status: { type: String, enum: ["healthy", "possible_disease", "uncertain"], default: "uncertain" },
  confidence: { type: Number, min: 0, max: 100 },
  language: { type: String, default: "en" },
  result: { type: Schema.Types.Mixed, required: true }
}, { timestamps: true });

export default mongoose.model("Scan", ScanSchema);