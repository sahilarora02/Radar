import fetch from "node-fetch";

/**
 * Twilio Programmable SMS — server generates OTP, stores in DB, sends this message.
 * https://www.twilio.com/docs/sms
 */
export async function sendOtpSms(toE164, code) {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();

  if (!sid || !authToken || !from) {
    console.log("[sms] skipped — missing SID, token, or TWILIO_FROM_NUMBER; To:", toE164?.slice(-4));
    return { sent: false };
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`;
  console.log("[sms] POST Messages.json", {
    to: `***${toE164?.slice(-4)}`,
    from: `***${from.slice(-4)}`,
    accountSidPrefix: `${sid.slice(0, 6)}…`,
  });

  const body = new URLSearchParams({
    To: toE164,
    From: from,
    Body: `Friend Radar: ${code} is your login code. Expires in 10 minutes.`,
  });

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const json = await res.json().catch(() => ({}));
  console.log("[sms] Twilio HTTP", res.status, res.ok ? "OK" : "ERROR", res.ok ? { sid: json.sid, status: json.status } : {});

  if (!res.ok) {
    const msg = json.message || json.error?.message || JSON.stringify(json);
    console.error("[sms] Twilio error body:", {
      code: json.code,
      message: json.message,
      status: json.status,
      more_info: json.more_info,
      raw: !json.message ? json : undefined,
    });
    const err = new Error(msg || "SMS send failed");
    err.status = 502;
    throw err;
  }

  console.log("[sms] sent Message sid=", json.sid, "Twilio status=", json.status);
  return { sent: true, sid: json.sid };
}
