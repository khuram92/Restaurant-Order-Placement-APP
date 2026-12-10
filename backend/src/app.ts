import * as Sentry from "@sentry/node";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import { privacyPolicyHtml } from "./pages/privacyPolicy.js";
import adminRoutes from "./routes/admin.routes.js";
import assistantRoutes from "./routes/assistant.routes.js";
import authRoutes from "./routes/auth.routes.js";
import managerRoutes from "./routes/manager.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import orderRoutes from "./routes/order.routes.js";
import restaurantRoutes from "./routes/restaurant.routes.js";

const app = express();
if (process.env.TRUST_PROXY)
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
if (process.env.NODE_ENV !== "production") {
  app.use((req, res, next) => {
    const start = performance.now();
    res.on("finish", () => {
      const ms = Math.round(performance.now() - start);
      console.log(
        `⏱️ ${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`,
      );
    });
    next();
  });
}
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.API_RATE_LIMIT) || 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many requests. Please wait a few minutes and try again.",
    },
  }),
);
// API answers must always be fresh: no ETag / 304, no stored copies on the phone
app.set("etag", false);
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/privacy", (_req: Request, res: Response) => {
  res.type("html").send(privacyPolicyHtml);
});
// Routes
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/assistant", assistantRoutes);

// 404 handler
app.use((req: Request, res: Response) => {
  res
    .status(404)
    .json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Error handler (Express 5 sends errors from async handlers here)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  // Mongoose validation (e.g. "Enable at least one service")
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ message: first?.message ?? "Invalid data" });
  }
  // Bad ObjectId etc.
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: `Invalid ${err.path}` });
  }
  // Duplicate key (unique index)
  if (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: number }).code === 11000
  ) {
    const field =
      Object.keys((err as { keyValue?: object }).keyValue ?? {})[0] ?? "value";
    return res.status(409).json({ message: `This ${field} is already in use` });
  }
  // Invalid JSON body
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ message: "Invalid JSON in request body" });
  }

  console.error(err);
  Sentry.withScope((scope) => {
    scope.setTag("route", `${_req.method} ${_req.route?.path ?? _req.path}`);
    if (_req.user) scope.setUser({ id: String(_req.user._id) });
    Sentry.captureException(err);
  });
  res.status(500).json({ message: "Internal Server Error" });
});

export default app;
