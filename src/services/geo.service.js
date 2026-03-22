import { pool } from "../config/db.js";
import { sendPushNotification } from "./push.service.js";
import { sendPing } from "./ping.service.js";

const COOLDOWN_MS = 1 * 60 * 1000;

const parsedAutoPingMs = Number(process.env.AUTO_PING_COOLDOWN_MS);
/** Default 5 min between auto-pings per friendship edge; override via AUTO_PING_COOLDOWN_MS (ms), min 30s */
const AUTO_PING_COOLDOWN_MS =
  Number.isFinite(parsedAutoPingMs) && parsedAutoPingMs >= 30_000
    ? parsedAutoPingMs
    : 5 * 60 * 1000;

function pick(lines) {
  return lines[Math.floor(Math.random() * lines.length)];
}

function pickNearbyLineForYou(friendName) {
  const n = friendName || "They";
  return pick([
    `Plot twist: ${n} is basically next door. The universe booked you a hangout.`,
    `${n} just lit up your radar — coffee, walk, or chaos? Your call.`,
    `Your crew’s close: ${n} is in the 500m bubble right now.`,
    `🛰️ Ping: ${n} surfaced nearby. Don’t let the moment evaporate.`,
    `${n} is roaming your orbit. Say hi before the vibe times out.`,
    `Hot take: ${n} is near you and daylight is wasting.`,
    `Radar says ${n} is in range — link up while it’s easy.`,
    `Someone fun (${n}) is super close. Make it count.`,
  ]);
}

function pickNearbyLineForFriend(yourName) {
  const n = yourName || "A friend";
  return pick([
    `${n} drifted into your bubble — Friend Radar says go say hi.`,
    `Heads up: ${n} is near you. Good vibes only ☕`,
    `${n} is on your block right now. Serendipity mode: ON.`,
    `🛰️ ${n} entered your 500m zone — perfect excuse to sync up.`,
    `Someone you know (${n}) is close. Don’t leave them on read IRL.`,
    `${n} is around the corner (literally). Radar approves this message.`,
    `Bubble alert: ${n} is nearby. The group chat can wait.`,
    `${n} is in range — spontaneous plans welcome.`,
  ]);
}

function nearbyPushTitle() {
  return pick([
    "📍 Friend Radar",
    "🛰️ Close range",
    "✨ Bubble alert",
    "☕ Someone’s close",
    "🎯 Radar hit",
  ]);
}

function autoPingMessage(fromName) {
  const f = (fromName || "Friend").trim() || "Friend";
  return pick([
    `${f} is within 500m — Friend Radar auto-ping. Open the app. ☕`,
    `Auto-ping: ${f} is in your bubble. Meet halfway?`,
    `Radar nudge: ${f} slipped into range — don’t miss the window.`,
    `${f} is basically next door. Tap in and make plans.`,
    `500m magic: ${f} is close. Spontaneous hangout unlocked.`,
    `${f} is local right now. Time for a real-life side quest.`,
  ]);
}

function autoPingTitle() {
  return pick(["📍 Auto ping", "☕ Radar nudge", "🛰️ Close ping", "✨ Meet-up ping", "🎯 In range"]);
}

/**
 * When userId reports (lat, lng), find accepted friends whose stored location is within 500m.
 * Bidirectional nearby pushes + auto-ping (each throttled; default 1 min between sends per edge).
 */
export async function checkNearbyFriendsForUser(userId, lat, lng) {
  const selfRes = await pool.query(
    `SELECT expo_push_token, name FROM users WHERE id = $1`,
    [userId]
  );
  const self = selfRes.rows[0];
  const myToken = self?.expo_push_token;
  const myName = (self?.name || "Friend").trim() || "Friend";

  const { rows } = await pool.query(
    `
    SELECT
      u.id AS friend_id,
      u.name AS friend_name,
      u.expo_push_token AS friend_push_token,
      f_uf.last_notified_at AS last_you_about_friend,
      f_fu.last_notified_at AS last_friend_about_you,
      f_uf.last_auto_ping_at AS last_auto_ping,
      (rev.share_location IS TRUE AND f_uf.nearby_alert_enabled IS TRUE) AS can_notify_you,
      (f_uf.share_location IS TRUE AND f_fu.nearby_alert_enabled IS TRUE) AS can_notify_friend
    FROM friendships f_uf
    JOIN users u ON u.id = f_uf.friend_id
    JOIN friendships rev ON rev.user_id = u.id AND rev.friend_id = $1
    JOIN friendships f_fu ON f_fu.user_id = u.id AND f_fu.friend_id = $1
    WHERE f_uf.user_id = $1
      AND f_uf.status = 'accepted'
      AND rev.status = 'accepted'
      AND f_fu.status = 'accepted'
      AND u.location IS NOT NULL
      AND ST_DWithin(
        u.location::geography,
        ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
        500
      )
    `,
    [userId, lng, lat]
  );

  const now = Date.now();

  for (const row of rows) {
    const friendId = Number(row.friend_id);
    const canYou = row.can_notify_you === true;
    const canFriend = row.can_notify_friend === true;

    if (canYou && myToken) {
      const last = row.last_you_about_friend ? new Date(row.last_you_about_friend).getTime() : 0;
      if (!last || now - last >= COOLDOWN_MS) {
        const body = pickNearbyLineForYou(row.friend_name);
        await sendPushNotification(
          myToken,
          body,
          { type: "nearby", friendId: String(friendId) },
          nearbyPushTitle()
        );
        await pool.query(
          `
          UPDATE friendships
          SET last_notified_at = NOW(), updated_at = NOW()
          WHERE user_id = $1 AND friend_id = $2
          `,
          [userId, friendId]
        );
      }
    }

    if (canFriend && row.friend_push_token) {
      const last = row.last_friend_about_you ? new Date(row.last_friend_about_you).getTime() : 0;
      if (!last || now - last >= COOLDOWN_MS) {
        const body = pickNearbyLineForFriend(myName);
        await sendPushNotification(
          row.friend_push_token,
          body,
          { type: "nearby", friendId: String(userId) },
          nearbyPushTitle()
        );
        await pool.query(
          `
          UPDATE friendships
          SET last_notified_at = NOW(), updated_at = NOW()
          WHERE user_id = $1 AND friend_id = $2
          `,
          [friendId, userId]
        );
      }
    }

    const lastAp = row.last_auto_ping ? new Date(row.last_auto_ping).getTime() : 0;
    if (!lastAp || now - lastAp >= AUTO_PING_COOLDOWN_MS) {
      try {
        const msg = autoPingMessage(myName);
        await sendPing(userId, friendId, msg, {
          push: true,
          pushTitle: autoPingTitle(),
        });
        await pool.query(
          `
          UPDATE friendships
          SET last_auto_ping_at = NOW(), updated_at = NOW()
          WHERE user_id = $1 AND friend_id = $2
          `,
          [userId, friendId]
        );
      } catch (e) {
        console.warn("auto ping skipped:", e.message);
      }
    }
  }
}
