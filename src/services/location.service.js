import { pool } from "../config/db.js";
import { checkNearbyFriendsForUser } from "./geo.service.js";

export async function updateLocation(userId, lat, lng) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) {
    const err = new Error("Invalid coordinates");
    err.status = 400;
    throw err;
  }

  await pool.query(
    `
    UPDATE users
    SET
      location = ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
      location_updated_at = NOW()
    WHERE id = $3
    `,
    [lo, la, userId]
  );

  await checkNearbyFriendsForUser(userId, la, lo);
  return { ok: true };
}

/** Max distance (m) for Radar list — pushes / auto-ping still use a tighter bubble in geo.service */
const NEARBY_LIST_RADIUS_M = 2000;

/**
 * Friends within NEARBY_LIST_RADIUS_M, accepted + they share location + alerts on.
 */
export async function getNearbyFriends(userId, lat, lng) {
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) {
    const err = new Error("Invalid coordinates");
    err.status = 400;
    throw err;
  }

  const { rows } = await pool.query(
    `
    SELECT
      u.id,
      u.name,
      ST_Distance(
        u.location::geography,
        ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
      ) AS distance_m
    FROM users u
    JOIN friendships f ON f.friend_id = u.id AND f.user_id = $3
    JOIN friendships rev ON rev.user_id = u.id AND rev.friend_id = $3
    WHERE f.status = 'accepted'
      AND rev.status = 'accepted'
      AND rev.share_location = TRUE
      AND f.nearby_alert_enabled = TRUE
      AND u.location IS NOT NULL
      AND ST_DWithin(
        u.location::geography,
        ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
        ${NEARBY_LIST_RADIUS_M}
      )
    ORDER BY distance_m ASC
    `,
    [lo, la, userId]
  );

  return rows.map((r) => ({
    id: String(r.id),
    name: r.name,
    distance: Math.round(Number(r.distance_m)),
  }));
}
