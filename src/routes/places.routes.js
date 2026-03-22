import express from "express";
import fetch from "node-fetch";
import { requireAuth } from "../middleware/auth.js";
import { getNearbyPlaces } from "../services/places.service.js";

const router = express.Router();

/** Proxies Google Place Photos (auth required). Client sends ?ref=photo_reference */
router.get("/photo", requireAuth, async (req, res) => {
  const ref = typeof req.query.ref === "string" ? req.query.ref.trim() : "";
  if (!ref || ref.length > 600) {
    return res.status(400).json({ error: "Invalid photo ref" });
  }
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) {
    return res.status(503).json({ error: "Place photos need GOOGLE_PLACES_API_KEY on the server" });
  }
  try {
    const u = new URL("https://maps.googleapis.com/maps/api/place/photo");
    u.searchParams.set("maxwidth", "800");
    u.searchParams.set("photo_reference", ref);
    u.searchParams.set("key", key);
    const r = await fetch(u.toString(), { redirect: "follow" });
    if (!r.ok) {
      return res.status(404).end();
    }
    const ct = r.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader("Content-Type", ct);
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(buf);
  } catch (e) {
    console.warn("place photo:", e.message);
    return res.status(500).json({ error: "Photo failed" });
  }
});

router.get("/nearby", requireAuth, async (req, res) => {
  try {
    const { lat, lng, radius } = req.query;
    const places = await getNearbyPlaces(lat, lng, radius ? Number(radius) : undefined);
    const food = places.filter((p) => p.category === "food");
    const fun = places.filter((p) => p.category === "fun");
    res.json({
      places,
      food,
      fun,
      source: process.env.GOOGLE_PLACES_API_KEY ? "google" : "openstreetmap",
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
