import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import authRoutes from "./routes/auth.js";
import scannerRoutes from "./routes/scanner.js";

const app = express();
const port = Number(process.env.PORT || 3000);
const origin = process.env.CLIENT_ORIGIN;
app.use(cors({ origin: origin ? origin.split(",").map(s => s.trim()) : true }));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "Smart Farmer Assistance API" }));
app.use("/api/auth", authRoutes);
app.use("/api", scannerRoutes);

const mongoUri = process.env.MONGODB_URI?.trim();
if (mongoUri) {
  mongoose.connect(mongoUri)
    .then(() => console.log("MongoDB connected"))
    .catch(err => console.error("MongoDB connection failed:", err.message));
} else {
  console.warn("MONGODB_URI is not set. Authentication and scan history will not persist.");
}

if (process.env.NODE_ENV === "production") {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const distPath = path.resolve(here, "../dist");
  app.use(express.static(distPath));
  app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
}

app.listen(port, () => console.log(`Smart Farmer Assistance API running on port ${port}`));