import nodemailer from "nodemailer";

/**
 * Gmail (sahil.reachme@gmail.com or any Google account):
 * 1. Google Account → Security → enable 2-Step Verification.
 * 2. Security → App passwords → create "Mail" / "Other" → copy the 16-char password (not your Gmail password).
 * 3. backend/.env:
 *    SMTP_HOST=smtp.gmail.com
 *    SMTP_PORT=587
 *    SMTP_USER=sahil.reachme@gmail.com
 *    SMTP_PASS=xxxx xxxx xxxx xxxx   (app password, spaces optional)
 *    SMTP_FROM="Friend Radar <sahil.reachme@gmail.com>"
 *    OTP_EMAIL_FALLBACK=sahil.reachme@gmail.com   (where OTP emails go when SMS is not configured)
 */
export async function sendOtpEmail(to, code) {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || user;

  if (!host || !user || !pass || !from) {
    console.log(
      `[email skipped — set SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM in backend/.env] To: ${to} Code: ${code}`
    );
    return { sent: false };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to,
    subject: "Friend Radar — your login code",
    text: `Your code is: ${code}\n\nIt expires in 10 minutes.`,
    html: `<p>Your Friend Radar login code is:</p><p style="font-size:22px;font-weight:bold;">${code}</p><p>It expires in 10 minutes.</p>`,
  });

  return { sent: true };
}
