import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { defaultRegionForUser } from "../utils/phone.js";
import { syncContacts } from "../services/contact.service.js";

const router = express.Router();

router.post("/sync", requireAuth, async (req, res) => {
  try {
    const { contacts } = req.body || {};
    const defaultRegion = defaultRegionForUser(req.phone);
    const result = await syncContacts(req.userId, contacts, { defaultRegion });
    res.json(result);
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
