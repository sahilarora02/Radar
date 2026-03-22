import express from "express";
import { pool } from "../config/db.js";

const router = express.Router();

// Add friend (bidirectional)
router.post("/add", async (req, res) => {
  const { userId, friendId } = req.body;

  await pool.query(
    `
    INSERT INTO friends (user_id, friend_id)
    VALUES ($1, $2), ($2, $1)
    `,
    [userId, friendId]
  );

  res.json({ success: true });
});

// Toggle nearby alert
router.post("/toggle-alert", async (req, res) => {
  const { userId, friendId, enabled } = req.body;

  await pool.query(
    `
    UPDATE friends
    SET nearby_alert_enabled = $1
    WHERE user_id = $2 AND friend_id = $3
    `,
    [enabled, userId, friendId]
  );

  res.json({ success: true });
});


export default router;