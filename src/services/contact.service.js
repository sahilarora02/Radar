import { pool } from "../config/db.js";
import { toE164 } from "../utils/phone.js";

/**
 * Upsert contacts and return registered users on this app that match (excluding self).
 * @param {{ defaultRegion?: string }} [opts] — from signed-in user's phone (e.g. IN for +91 users).
 */
export async function syncContacts(userId, contacts, opts = {}) {
  if (!Array.isArray(contacts)) {
    const err = new Error("contacts must be an array");
    err.status = 400;
    throw err;
  }

  const defaultRegion = opts.defaultRegion || process.env.PHONE_DEFAULT_REGION || "US";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM user_contacts WHERE user_id = $1`, [userId]);

    let skippedInvalid = 0;
    const normalized = [];
    for (const c of contacts) {
      const raw = c.phone || c.number || "";
      const phone = toE164(raw, defaultRegion);
      if (!phone) {
        skippedInvalid++;
        continue;
      }
      normalized.push({
        phone_e164: phone,
        name: (c.name && String(c.name).slice(0, 200)) || null,
      });
    }

    console.log(
      "[contacts/sync] user",
      userId,
      "region",
      defaultRegion,
      "raw phones",
      contacts.length,
      "parsed",
      normalized.length,
      "skipped invalid",
      skippedInvalid
    );

    for (const row of normalized) {
      await client.query(
        `
        INSERT INTO user_contacts (user_id, phone_e164, name)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_id, phone_e164) DO UPDATE SET name = EXCLUDED.name
        `,
        [userId, row.phone_e164, row.name]
      );
    }

    const phones = normalized.map((n) => n.phone_e164);
    if (phones.length === 0) {
      await client.query("COMMIT");
      return {
        synced: 0,
        matches: [],
        skippedInvalid,
        rawCount: contacts.length,
      };
    }

    const matchResult = await client.query(
      `
      SELECT u.id, u.phone_e164, u.name
      FROM users u
      WHERE u.phone_e164 = ANY($1::text[])
        AND u.id <> $2
      `,
      [phones, userId]
    );

    await client.query("COMMIT");
    return {
      synced: normalized.length,
      matches: matchResult.rows,
      skippedInvalid,
      rawCount: contacts.length,
    };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
