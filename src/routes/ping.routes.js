import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { sendPing } from "../services/ping.service.js";

const router = express.Router();

router.post("/send", requireAuth, async (req, res) => {
  try {
    const { friendId, message } = req.body || {};
    const result = await sendPing(req.userId, friendId, message);
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
