import { parsePhoneNumberFromString } from "libphonenumber-js";

/**
 * Use the signed-in user's phone country so contact numbers without +country parse correctly
 * (e.g. Indian contacts stored as 10 digits when the user is +91).
 */
export function defaultRegionForUser(phoneE164) {
  if (!phoneE164 || typeof phoneE164 !== "string") {
    return process.env.PHONE_DEFAULT_REGION || "US";
  }
  const parsed = parsePhoneNumberFromString(phoneE164.trim());
  return parsed?.country || process.env.PHONE_DEFAULT_REGION || "US";
}

/**
 * Normalize to E.164. Client may send local format; defaultRegion from env (e.g. IN, US).
 */
export function toE164(raw, defaultRegion = process.env.PHONE_DEFAULT_REGION || "US") {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const parsed = parsePhoneNumberFromString(trimmed, defaultRegion);
  if (parsed?.isValid()) return parsed.number;
  const withPlus = trimmed.startsWith("+") ? trimmed : `+${trimmed.replace(/\D/g, "")}`;
  const again = parsePhoneNumberFromString(withPlus);
  return again?.isValid() ? again.number : null;
}
