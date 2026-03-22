import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { addFriend, toggleFriendAlert, listFriends } from "../services/friend.service.js";

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  try {
    const friends = await listFriends(req.userId);
    res.json({ friends });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post("/add", requireAuth, async (req, res) => {
  try {
    const { friendUserId } = req.body || {};
    const result = await addFriend(req.userId, friendUserId);
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post("/toggle-alert", requireAuth, async (req, res) => {
  try {
    const { friendId, enabled, shareLocation } = req.body || {};
    const result = await toggleFriendAlert(
      req.userId,
      friendId,
      typeof enabled === "boolean" ? enabled : undefined,
      typeof shareLocation === "boolean" ? shareLocation : undefined
    );
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
