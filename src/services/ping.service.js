import { pool } from "../config/db.js";
import { sendPushNotification } from "./push.service.js";
import { getIo } from "../socket/socket.js";

/**
 * @param {object} [opts]
 * @param {boolean} [opts.push=true]
 * @param {string} [opts.pushTitle] - Expo notification title (default "☕ Ping")
 */
export async function sendPing(fromUserId, friendUserId, message, opts = {}) {
  const sendPush = opts.push !== false;
  const pushTitle = typeof opts.pushTitle === "string" && opts.pushTitle.trim() ? opts.pushTitle.trim() : "☕ Ping";
  const fid = Number(friendUserId);
  if (!fid || fid === fromUserId) {
    const err = new Error("Invalid friend");
    err.status = 400;
    throw err;
  }

  const { rows } = await pool.query(
    `
    SELECT u.expo_push_token, u.name AS friend_name, me.name AS from_name
    FROM friendships f
    JOIN users u ON u.id = f.friend_id
    JOIN users me ON me.id = $1
    WHERE f.user_id = $1 AND f.friend_id = $2 AND f.status = 'accepted'
    `,
    [fromUserId, fid]
  );
  const row = rows[0];
  if (!row) {
    const err = new Error("Friend not found or not accepted");
    err.status = 404;
    throw err;
  }

  const body =
    message?.trim() ||
    `☕ ${row.from_name} pinged you`;

  let pushSent = false;
  if (sendPush && row.expo_push_token) {
    await sendPushNotification(
      row.expo_push_token,
      body,
      {
        type: "ping",
        fromUserId: String(fromUserId),
      },
      pushTitle
    );
    pushSent = true;
  }

  const io = getIo();
  if (io) {
    io.to(`user:${fid}`).emit("ping:received", {
      fromUserId: String(fromUserId),
      fromName: row.from_name || "Friend",
      body,
    });
  }

  return { ok: true, push: pushSent, socket: Boolean(io) };
}
