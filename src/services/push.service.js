import fetch from "node-fetch";

/**
 * Sends via Expo Push Service → FCM / APNs. Token must be `ExponentPushToken[...]` from the device.
 * @param {string} token - Expo push token
 * @param {string} body
 * @param {Record<string, string>} data
 * @param {string} [title]
 */
export async function sendPushNotification(token, body, data = {}, title = "Friend Radar") {
  if (!token || typeof token !== "string") {
    console.warn("[push] skip: missing token");
    return { ok: false, reason: "bad_token" };
  }
  if (!/^ExponentPushToken\[/.test(token.trim())) {
    console.warn("[push] skip: token does not look like an Expo push token", token.slice(0, 40));
    return { ok: false, reason: "bad_token" };
  }

  const message = {
    to: token.trim(),
    title,
    body,
    data,
    sound: "default",
    priority: "high",
    channelId: "default",
  };

  try {
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
    });

    const json = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error("[push] Expo HTTP", res.status, JSON.stringify(json));
      return { ok: false, reason: "http", status: res.status, json };
    }

    const ticket = Array.isArray(json.data) ? json.data[0] : json.data;
    if (ticket?.status === "error") {
      console.error("[push] Expo ticket error:", ticket.message, ticket.details || "");
      return { ok: false, reason: "ticket", ticket };
    }

    if (json.errors?.length) {
      console.error("[push] Expo errors:", JSON.stringify(json.errors));
    }

    return { ok: true, ticket };
  } catch (err) {
    console.error("[push] fetch error:", err.message);
    return { ok: false, reason: "network", error: err.message };
  }
}
