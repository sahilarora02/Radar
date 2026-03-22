import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { pool } from "../config/db.js";
import { getNearbyFriends } from "../services/location.service.js";
import { sendPushNotification } from "../services/push.service.js";

const router = express.Router();

router.get("/me", requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, phone_e164, name, onboarding_done, created_at FROM users WHERE id = $1`,
      [req.userId]
    );
    if (!rows[0]) return res.status(404).json({ error: "User not found" });
    res.json({ user: rows[0] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/nearby", requireAuth, async (req, res) => {
  try {
    const { lat, lng } = req.query;
    const nearby = await getNearbyFriends(req.userId, lat, lng);
    res.json({ nearby });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post("/push-token", requireAuth, async (req, res) => {
  try {
    const raw = req.body?.token;
    const token = typeof raw === "string" ? raw.trim() : "";
    if (!token) return res.status(400).json({ error: "token required" });
    await pool.query(`UPDATE users SET expo_push_token = $1 WHERE id = $2`, [
      token,
      req.userId,
    ]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/** Confirms Expo push pipeline (device must allow notifications + valid EAS projectId). */
router.post("/push-test", requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT expo_push_token FROM users WHERE id = $1`, [req.userId]);
    const expoToken = rows[0]?.expo_push_token;
    if (!expoToken) {
      return res.status(400).json({
        error:
          "No Expo push token saved. On a physical phone: allow notifications, set EAS projectId (eas init), reopen Radar tab.",
      });
    }
    const result = await sendPushNotification(
      expoToken,
      "If you see this notification, Friend Radar push is working.",
      { type: "push_test" },
      "Friend Radar — test"
    );
    if (!result.ok) {
      return res.status(502).json({ error: "Expo push rejected", detail: result });
    }
    res.json({ ok: true, message: "Push sent via Expo. Check this device (try backgrounding the app)." });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch("/onboarding", requireAuth, async (req, res) => {
  try {
    const { done } = req.body || {};
    await pool.query(`UPDATE users SET onboarding_done = $1 WHERE id = $2`, [
      Boolean(done),
      req.userId,
    ]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch("/me", requireAuth, async (req, res) => {
  try {
    const { name } = req.body || {};
    if (name != null && typeof name === "string") {
      await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [
        name.trim().slice(0, 120),
        req.userId,
      ]);
    }
    const { rows } = await pool.query(
      `SELECT id, phone_e164, name, onboarding_done FROM users WHERE id = $1`,
      [req.userId]
    );
    res.json({ user: rows[0] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
