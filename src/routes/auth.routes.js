import express from "express";
import { sendOtp, verifyOtp } from "../services/auth.service.js";

const router = express.Router();

router.post("/send-otp", async (req, res) => {
  try {
    const { phone } = req.body || {};
    const result = await sendOtp(phone);
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post("/verify-otp", async (req, res) => {
  try {
    const { phone, code, name } = req.body || {};
    const result = await verifyOtp(phone, code, name);
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
