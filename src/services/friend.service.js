import { pool } from "../config/db.js";

export async function addFriend(userId, friendUserId) {
  const fid = Number(friendUserId);
  if (!fid || fid === userId) {
    const err = new Error("Invalid friend");
    err.status = 400;
    throw err;
  }

  const exists = await pool.query(`SELECT 1 FROM users WHERE id = $1`, [fid]);
  if (!exists.rowCount) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }

  const existing = await pool.query(
    `SELECT status, initiated_by FROM friendships WHERE user_id = $1 AND friend_id = $2`,
    [userId, fid]
  );
  const rev = await pool.query(
    `SELECT status, initiated_by FROM friendships WHERE user_id = $1 AND friend_id = $2`,
    [fid, userId]
  );

  const mine = existing.rows[0];
  const theirs = rev.rows[0];

  if (mine?.status === "accepted" || theirs?.status === "accepted") {
    await ensureSymmetricAccepted(userId, fid);
    return { status: "accepted", alreadyFriends: true };
  }

  // pg often returns BIGINT as string — strict === misses and leaves both stuck on "pending"
  const initiator = theirs?.initiated_by != null ? Number(theirs.initiated_by) : null;

  // Both tapped Add around the same time → two pending rows; merge to accepted
  if (mine?.status === "pending" && theirs?.status === "pending") {
    await pool.query(
      `
      UPDATE friendships
      SET status = 'accepted', updated_at = NOW()
      WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)
      `,
      [userId, fid]
    );
    await ensureSymmetricAccepted(userId, fid);
    return { status: "accepted", mutual: true };
  }

  // They already have a pending row toward you (e.g. they added you first) — accept
  if (theirs?.status === "pending" && initiator === fid) {
    await pool.query(
      `UPDATE friendships SET status = 'accepted', updated_at = NOW()
       WHERE user_id = $1 AND friend_id = $2`,
      [fid, userId]
    );
    await pool.query(
      `
      INSERT INTO friendships (user_id, friend_id, status, initiated_by)
      VALUES ($1, $2, 'accepted', $3)
      ON CONFLICT (user_id, friend_id) DO UPDATE SET
        status = 'accepted',
        updated_at = NOW()
      `,
      [userId, fid, fid]
    );
    return { status: "accepted" };
  }

  if (mine?.status === "pending") {
    return { status: "pending", message: "Request already sent" };
  }

  await pool.query(
    `
    INSERT INTO friendships (user_id, friend_id, status, initiated_by)
    VALUES ($1, $2, 'pending', $1)
    ON CONFLICT (user_id, friend_id) DO UPDATE SET
      status = 'pending',
      initiated_by = $1,
      updated_at = NOW()
    `,
    [userId, fid]
  );

  return { status: "pending" };
}

async function ensureSymmetricAccepted(a, b) {
  await pool.query(
    `
    INSERT INTO friendships (user_id, friend_id, status, initiated_by)
    VALUES ($1, $2, 'accepted', $1)
    ON CONFLICT (user_id, friend_id) DO UPDATE SET status = 'accepted', updated_at = NOW()
    `,
    [a, b]
  );
  await pool.query(
    `
    INSERT INTO friendships (user_id, friend_id, status, initiated_by)
    VALUES ($1, $2, 'accepted', $1)
    ON CONFLICT (user_id, friend_id) DO UPDATE SET status = 'accepted', updated_at = NOW()
    `,
    [b, a]
  );
}

export async function toggleFriendAlert(userId, friendId, nearbyAlertEnabled, shareLocation) {
  const fid = Number(friendId);
  const res = await pool.query(
    `SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2 AND status = 'accepted'`,
    [userId, fid]
  );
  if (!res.rowCount) {
    const err = new Error("Friendship not found or not accepted");
    err.status = 404;
    throw err;
  }

  const fields = [];
  const vals = [];
  let i = 1;
  if (typeof nearbyAlertEnabled === "boolean") {
    fields.push(`nearby_alert_enabled = $${i++}`);
    vals.push(nearbyAlertEnabled);
  }
  if (typeof shareLocation === "boolean") {
    fields.push(`share_location = $${i++}`);
    vals.push(shareLocation);
  }
  if (!fields.length) {
    const err = new Error("Provide nearbyAlertEnabled and/or shareLocation");
    err.status = 400;
    throw err;
  }

  vals.push(userId, fid);
  await pool.query(
    `UPDATE friendships SET ${fields.join(", ")}, updated_at = NOW()
     WHERE user_id = $${i++} AND friend_id = $${i}`,
    vals
  );
  return { ok: true };
}

export async function listFriends(userId) {
  const { rows } = await pool.query(
    `
    SELECT
      f.friend_id AS id,
      u.name,
      u.phone_e164,
      f.status,
      f.initiated_by,
      f.nearby_alert_enabled,
      f.share_location
    FROM friendships f
    JOIN users u ON u.id = f.friend_id
    WHERE f.user_id = $1
    ORDER BY f.status, u.name
    `,
    [userId]
  );
  return rows;
}
