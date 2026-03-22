import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { toE164 } from "../utils/phone.js";
import { sendOtpEmail } from "./email.service.js";
import { sendOtpSms } from "./sms.service.js";

const OTP_TTL_MS = 10 * 60 * 1000;

function randomOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function maskPhone(e164) {
  if (!e164 || e164.length < 5) return "(invalid)";
  return `***${e164.slice(-4)}`;
}

function twilioSmsReady() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );
}

function logTwilioConfig() {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  console.log("[otp] Twilio Programmable SMS env check:", {
    TWILIO_ACCOUNT_SID: sid ? `${sid.slice(0, 6)}…` : "(missing)",
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN?.trim() ? "(set)" : "(missing)",
    TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER?.trim() || "(missing — SMS will not send)",
  });
}

/**
 * Generates a 6-digit code, stores it in otp_codes, then delivers via Twilio SMS (preferred),
 * or OTP_EMAIL_FALLBACK email, or server logs (non-production only).
 */
export async function sendOtp(rawPhone) {
  console.log("[otp] send-otp request raw phone:", JSON.stringify(rawPhone ?? ""));
  const phone_e164 = toE164(rawPhone);
  if (!phone_e164) {
    console.warn("[otp] invalid / non-normalizable phone");
    const err = new Error("Invalid phone number");
    err.status = 400;
    throw err;
  }

  logTwilioConfig();
  const smsReady = twilioSmsReady();
  console.log("[otp] delivery path: Twilio SMS ready =", smsReady, "→", smsReady ? "try Messages API" : "skip SMS");

  const code = randomOtp();
  const expires_at = new Date(Date.now() + OTP_TTL_MS);

  await pool.query(
    `
    INSERT INTO otp_codes (phone_e164, code, expires_at)
    VALUES ($1, $2, $3)
    ON CONFLICT (phone_e164) DO UPDATE SET
      code = EXCLUDED.code,
      expires_at = EXCLUDED.expires_at,
      created_at = NOW()
    `,
    [phone_e164, code, expires_at]
  );
  console.log("[otp] stored in otp_codes for", maskPhone(phone_e164), "expires_at", expires_at.toISOString());

  const email = process.env.OTP_EMAIL_FALLBACK?.trim();

  if (smsReady) {
    await sendOtpSms(phone_e164, code);
    console.log("[otp] response: mode=sms (no devCode in JSON — use SMS only)");
    return {
      ok: true,
      mode: "sms",
      message: "Code sent by SMS.",
    };
  }

  if (email) {
    console.log("[otp] sending via email fallback (OTP_EMAIL_FALLBACK set)");
    await sendOtpEmail(email, code);
    return {
      ok: true,
      mode: "email",
      message: "OTP sent to configured email (not the phone). Add TWILIO_FROM_NUMBER for SMS to this number.",
      devCode: process.env.NODE_ENV !== "production" ? code : undefined,
    };
  }

  if (process.env.NODE_ENV === "production") {
    console.error("[otp] production: no SMS and no OTP_EMAIL_FALLBACK");
    const err = new Error(
      "OTP delivery not configured: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER (or OTP_EMAIL_FALLBACK)"
    );
    err.status = 503;
    throw err;
  }

  console.log(`[otp] dev fallback (no SMS/email): ${maskPhone(phone_e164)} code=${code} — use this in the app or DB`);
  return {
    ok: true,
    mode: "log",
    message: "Dev only: code printed in server logs; configure Twilio SMS for real delivery.",
    devCode: code,
  };
}

async function upsertUserAndToken(phone_e164, name) {
  const displayName = (name && String(name).trim()) || "Friend";

  const userResult = await pool.query(
    `
    INSERT INTO users (phone_e164, name)
    VALUES ($1, $2)
    ON CONFLICT (phone_e164) DO UPDATE SET
      name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name)
    RETURNING id, phone_e164, name, onboarding_done, expo_push_token, created_at
    `,
    [phone_e164, displayName]
  );

  const user = userResult.rows[0];
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    const err = new Error("JWT_SECRET not configured");
    err.status = 500;
    throw err;
  }

  const token = jwt.sign(
    { sub: String(user.id), phone: user.phone_e164 },
    secret,
    { expiresIn: "30d" }
  );

  return { token, user };
}

/** Confirms code against otp_codes (must match sendOtp path that wrote the row). */
export async function verifyOtp(rawPhone, code, name) {
  const phone_e164 = toE164(rawPhone);
  if (!phone_e164 || !code) {
    console.warn("[otp] verify-otp missing phone or code");
    const err = new Error("Phone and code required");
    err.status = 400;
    throw err;
  }

  console.log("[otp] verify-otp for", maskPhone(phone_e164));

  const { rows } = await pool.query(
    `SELECT code, expires_at FROM otp_codes WHERE phone_e164 = $1`,
    [phone_e164]
  );
  const row = rows[0];
  if (!row || row.code !== String(code).trim()) {
    console.warn("[otp] verify failed: no row or code mismatch for", maskPhone(phone_e164), row ? "(row exists)" : "(no row)");
    const err = new Error("Invalid code");
    err.status = 401;
    throw err;
  }
  if (new Date(row.expires_at) < new Date()) {
    console.warn("[otp] verify failed: expired for", maskPhone(phone_e164));
    const err = new Error("Code expired");
    err.status = 401;
    throw err;
  }

  await pool.query(`DELETE FROM otp_codes WHERE phone_e164 = $1`, [phone_e164]);
  console.log("[otp] verify ok, user upsert for", maskPhone(phone_e164));

  return upsertUserAndToken(phone_e164, name);
}
