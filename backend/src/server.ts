import "./instrument.js";
import * as Sentry from "@sentry/node";
import app from "./app.js";
import connectDB from "./config/db.js";
import { startAutoCancel } from "./utils/autoCancel.js";
import { startOverdueReminder } from "./utils/overdueReminder.js";
import { initRealtime } from "./utils/realtime.js";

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
};

startServer();
