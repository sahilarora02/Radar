import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { updateLocation } from "../services/location.service.js";

const router = express.Router();

router.post("/update", requireAuth, async (req, res) => {
  try {
    const { lat, lng } = req.body || {};
    const result = await updateLocation(req.userId, lat, lng);
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
