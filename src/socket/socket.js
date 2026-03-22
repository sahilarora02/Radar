import jwt from "jsonwebtoken";
import { updateLocation } from "../services/location.service.js";

let ioRef = null;

/** For routes/services that need to emit (e.g. ping) without circular imports via server.js */
export function getIo() {
  return ioRef;
}

export function initSocket(io) {
  ioRef = io;
  io.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "");
      if (!token) {
        return next(new Error("Unauthorized"));
      }
      const secret = process.env.JWT_SECRET;
      if (!secret) return next(new Error("Server misconfigured"));
      const payload = jwt.verify(token, secret);
      const userId = Number(payload.sub);
      if (!userId) return next(new Error("Unauthorized"));
      socket.data.userId = userId;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId;
    socket.join(`user:${userId}`);

    socket.on("locationUpdate", async (data, cb) => {
      try {
        const { lat, lng } = data || {};
        await updateLocation(userId, lat, lng);
        io.to(`user:${userId}`).emit("nearby:refresh", { at: Date.now() });
        cb?.({ ok: true });
      } catch (e) {
        cb?.({ ok: false, error: e.message });
      }
    });

    socket.on("disconnect", () => {
      /* noop */
    });
  });
}
