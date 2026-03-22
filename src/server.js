import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";

import authRoutes from "./routes/auth.routes.js";
import contactsRoutes from "./routes/contacts.routes.js";
import friendsRoutes from "./routes/friends.routes.js";
import locationRoutes from "./routes/location.routes.js";
import userRoutes from "./routes/user.routes.js";
import pingRoutes from "./routes/ping.routes.js";
import placesRoutes from "./routes/places.routes.js";
import { initSocket } from "./socket/socket.js";

const app = express();
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json());

/**
 * Public liveness probe — no auth, no DB. Use for Render health checks + external cron pings
 * (free tier sleeps after ~15 min idle; hitting this keeps the web process warm).
 */
app.get("/health", (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.status(200).json({
    ok: true,
    service: "friend-radar-api",
    ts: new Date().toISOString(),
  });
});

app.use("/auth", authRoutes);
app.use("/contacts", contactsRoutes);
app.use("/friends", friendsRoutes);
app.use("/location", locationRoutes);
app.use("/user", userRoutes);
app.use("/ping", pingRoutes);
app.use("/places", placesRoutes);

const server = createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
});

initSocket(io);

const port = Number(process.env.PORT) || 8000;
server.listen(port, () => {
  console.log(`Friend Radar API + Socket on port ${port}`);
});

export { io };
