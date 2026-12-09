import "./instrument.js";
import * as Sentry from "@sentry/node";
import mongoose from "mongoose";
import app from "./app.js";
import connectDB from "./config/db.js";
import { startAutoCancel } from "./utils/autoCancel.js";
import { startOverdueReminder } from "./utils/overdueReminder.js";
import { closeRealtime, initRealtime } from "./utils/realtime.js";

process.on("unhandledRejection", (reason) => {
  console.error("❌ Unhandled promise rejection:", reason);
  Sentry.captureException(reason);
});

const PORT = Number(process.env.PORT) || 5000;

const startServer = async () => {
  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });

  initRealtime(server);
  startAutoCancel();
  startOverdueReminder();

  // ---------- Clean shutdown (deploys / restarts) ----------

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`🛑 ${signal} received, shutting down…`);

    // Never hang: if something is stuck, exit after 10 s anyway
    setTimeout(() => {
      console.error("⏱️ Shutdown took too long, forcing exit");
      process.exit(1);
    }, 10_000).unref();

    closeRealtime(server, async () => {
      await mongoose.disconnect().catch(() => {});
      await Sentry.close(2000).catch(() => false);
      console.log("👋 Shut down cleanly");
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

startServer();
