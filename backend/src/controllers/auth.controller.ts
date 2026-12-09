import type { Request, Response } from "express";
import { z } from "zod";
import { Otp } from "../models/Otp.js";
import { User } from "../models/User.js";
import { uploadAvatarImage } from "../utils/cloudinary.js";
import { tokenFor } from "../utils/jwt.js";
import {
  clearFailures,
  lockMessage,
  recordFailure,
} from "../utils/loginLock.js";
import {
  generateOtp,
  hashOtp,
  otpMatches,
  parseIdentifier,
} from "../utils/otp.js";
import {
  checkOtpLimits,
  clientIp,
  recordOtpRequest,
} from "../utils/otpLimits.js";
import { PASSWORD_REGEX, PASSWORD_RULE_MESSAGE } from "../utils/password.js";
import { sendOtp } from "../utils/sendOtp.js";
import { afterRevoke, revokeSessions } from "../utils/sessions.js";
import { promotionsSchema } from "../validators/broadcast.validators.js";

const OTP_EXPIRES_MINUTES = Number(process.env.OTP_EXPIRES_MINUTES) || 5;
const OTP_RESEND_SECONDS = Number(process.env.OTP_RESEND_SECONDS) || 60;
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5;


// ---------- Schemas ----------
const loginSchema = z.object({
  email: z.email({ error: "Enter a valid email" }).trim().toLowerCase(),
  password: z
    .string({ error: "Password is required" })
    .min(1, "Password is required"),
});

const requestOtpSchema = z.object({
  identifier: z
    .string({ error: "Email or phone is required" })
    .trim()
    .min(1, "Email or phone is required"),
});

const verifyOtpSchema = z.object({
  identifier: z
    .string({ error: "Email or phone is required" })
    .trim()
    .min(1, "Email or phone is required"),
  code: z
    .string({ error: "OTP is required" })
    .regex(/^\d{6}$/, "OTP must be 6 digits"),
});

const nameField = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(40, `${label} is too long`)
    .regex(/^[\p{L}\s'.-]+$/u, `${label} can only contain letters`);

const completeProfileSchema = z.object({
  firstName: nameField("First name"),
  lastName: nameField("Last name"),
  dob: z
    .string({ error: "Date of birth is required" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be YYYY-MM-DD"),
  email: z.string().trim().optional(),
  phone: z.string().trim().optional(),
});
const changePasswordSchema = z.object({
  currentPassword: z
    .string({ error: "Enter your current password" })
    .min(1, "Enter your current password"),
  newPassword: z
    .string({ error: "Enter a new password" })
    .regex(PASSWORD_REGEX, PASSWORD_RULE_MESSAGE),
});
// ---------- Staff ----------

/** POST /api/auth/login: Super Admin & Managers */
export const staffLogin = async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message });
  }

  const { email, password } = parsed.data;

  // Locked after too many wrong passwords? (checked before the password, so guessing stops)
  const locked = await lockMessage(email);
  if (locked) {
    res.set("Retry-After", String(locked.retryAfterSeconds));
    return res.status(423).json(locked);
  }

  const user = await User.findOne({ email }).select("+password");

  if (
    !user ||
    user.role === "customer" ||
    !(await user.comparePassword(password))
  ) {
    // Counted for unknown emails too, so the reply never reveals which emails exist
    const left = await recordFailure(email);
    return res.status(left === 0 ? 423 : 401).json({
      message:
        left === 0
          ? "Too many wrong passwords. This account is locked for 15 minutes."
          : left <= 2
            ? `Invalid email or password. ${left} attempt${left === 1 ? "" : "s"} left.`
            : "Invalid email or password",
    });
  }
  await clearFailures(email);
  if (!user.isActive) {
    return res.status(403).json({ message: "Account is deactivated" });
  }

  const token = tokenFor(user);
  res.json({ token, user });
};

// ---------- Customers (OTP) ----------

/** POST /api/auth/otp/request   { identifier } */
export const requestOtp = async (req: Request, res: Response) => {
  const parsed = requestOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message });
  }

  const result = parseIdentifier(parsed.data.identifier);
  if (!result) {
    return res
      .status(400)
      .json({ message: "Enter a valid email or phone (03XXXXXXXXX)" });
  }
  const { identifier, channel } = result;

  const existing = await User.findOne({ [channel]: identifier });
  if (existing && existing.role !== "customer") {
    return res
      .status(403)
      .json({ message: "Staff must log in with email and password" });
  }
  if (existing && !existing.isActive) {
    return res.status(403).json({ message: "Account is deactivated" });
  }

  // Resend cooldown
  const last = await Otp.findOne({
    identifier,
    purpose: { $nin: ["contact", "delete"] },
  }).sort({ createdAt: -1 });
  if (last) {
    const secondsSince = (Date.now() - last.createdAt.getTime()) / 1000;
    if (secondsSince < OTP_RESEND_SECONDS) {
      const wait = Math.ceil(OTP_RESEND_SECONDS - secondsSince);
      return res
        .status(429)
        .json({ message: `Please wait ${wait}s before requesting a new code` });
    }
  }
  // Hourly / daily limits (per email-phone and per device)
  const ip = clientIp(req);
  const limit = await checkOtpLimits(identifier, ip);
  if (!limit.ok) {
    res.set("Retry-After", String(limit.retryAfterSeconds));
    return res.status(429).json({
      message: limit.message,
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }
  await recordOtpRequest(identifier, ip, "login");
  const code = generateOtp();
  await Otp.deleteMany({
    identifier,
    purpose: { $nin: ["contact", "delete"] },
  }); // only one active code at a time
  await Otp.create({
    identifier,
    channel,
    codeHash: hashOtp(code),
    expiresAt: new Date(Date.now() + OTP_EXPIRES_MINUTES * 60 * 1000),
  });
  try {
    await sendOtp(identifier, channel, code);
  } catch (error) {
    await Otp.deleteMany({ identifier }); // so the user can retry right away
    console.error("❌ OTP send failed:", (error as Error).message);
    return res.status(502).json({
      message: `Couldn't send the code to your ${channel}. Please try again.`,
    });
  }

  res.json({
    message: `OTP sent to your ${channel}`,
    channel,
    isNewUser: !existing, // app shows the "Name" field if true
    expiresInMinutes: OTP_EXPIRES_MINUTES,
    
  });
};

/** POST /api/auth/otp/verify   { identifier, code } */
/** POST /api/auth/otp/verify   { identifier, code } */
export const verifyOtp = async (req: Request, res: Response) => {
  const parsed = verifyOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message });
  }

  const result = parseIdentifier(parsed.data.identifier);
  if (!result) {
    return res
      .status(400)
      .json({ message: "Enter a valid email or phone (03XXXXXXXXX)" });
  }
  const { identifier, channel } = result;
  const { code } = parsed.data;

  // Count this attempt FIRST, in one atomic step, so parallel guesses can't
  // all read "0 attempts" at once: each request gets its own number (1, 2, 3…)
  const otp = await Otp.findOneAndUpdate(
    {
      identifier,
      purpose: { $nin: ["contact", "delete"] },
      attempts: { $lt: OTP_MAX_ATTEMPTS },
      expiresAt: { $gt: new Date() },
    },
    { $inc: { attempts: 1 } },
    { new: true },
  );

  if (!otp) {
    // Either expired / never requested, or out of attempts
    const current = await Otp.findOne({
      identifier,
      purpose: { $nin: ["contact", "delete"] },
    }).select("expiresAt");
    if (current && current.expiresAt > new Date()) {
      await current.deleteOne();
      return res
        .status(429)
        .json({ message: "Too many wrong attempts, request a new code" });
    }
    return res
      .status(400)
      .json({ message: "Code expired, please request a new one" });
  }

  if (!otpMatches(code, otp.codeHash)) {
    const left = OTP_MAX_ATTEMPTS - otp.attempts;
    return res.status(400).json({
      message:
        left > 0
          ? `Incorrect code. ${left} attempt(s) left`
          : "Incorrect code. Request a new one",
    });
  }

  let user = await User.findOne({ [channel]: identifier });
  let isNewUser = false;

  if (!user) {
    // New customer: create with only the verified email/phone.
    // Name, DOB etc. are filled on the "Complete profile" screen.
    user = await User.create({
      [channel]: identifier,
      role: "customer",
      profileCompleted: false,
    });
    isNewUser = true;
  } else if (user.role !== "customer") {
    return res
      .status(403)
      .json({ message: "Staff must log in with email and password" });
  } else if (!user.isActive) {
    return res.status(403).json({ message: "Account is deactivated" });
  }

  await otp.deleteOne(); // one-time use

  const token = tokenFor(user);
  res.status(isNewUser ? 201 : 200).json({ token, user, isNewUser });
};

/** PATCH /api/auth/complete-profile   { firstName, lastName, dob, email?, phone? } */
export const completeProfile = async (req: Request, res: Response) => {
  const parsed = completeProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message });
  }

  const user = req.user!; // set by protect
  const { firstName, lastName, dob, email, phone } = parsed.data;

  // ----- Date of birth: real date, in the past, max 100 years ago -----
  const dobDate = new Date(`${dob}T00:00:00.000Z`);
  const isRealDate =
    !isNaN(dobDate.getTime()) && dobDate.toISOString().slice(0, 10) === dob; // rejects 2000-02-31
  const oldest = new Date();
  oldest.setFullYear(oldest.getFullYear() - 100);

  if (!isRealDate)
    return res.status(400).json({ message: "Enter a valid date of birth" });
  if (dobDate >= new Date())
    return res
      .status(400)
      .json({ message: "Date of birth must be in the past" });
  if (dobDate < oldest)
    return res.status(400).json({ message: "Enter a realistic date of birth" });

  // ----- Second contact (optional). The login contact is locked. -----
  if (email && !user.email) {
    const result = parseIdentifier(email);
    if (!result || result.channel !== "email") {
      return res.status(400).json({ message: "Enter a valid email" });
    }
    const taken = await User.exists({
      email: result.identifier,
      _id: { $ne: user._id },
    });
    if (taken)
      return res
        .status(409)
        .json({ message: "This email is already used by another account" });
    user.email = result.identifier;
  }

  if (phone && !user.phone) {
    const result = parseIdentifier(phone);
    if (!result || result.channel !== "phone") {
      return res
        .status(400)
        .json({ message: "Enter a valid phone number (03XXXXXXXXX)" });
    }
    const taken = await User.exists({
      phone: result.identifier,
      _id: { $ne: user._id },
    });
    if (taken)
      return res.status(409).json({
        message: "This phone number is already used by another account",
      });
    user.phone = result.identifier;
  }

  user.firstName = firstName;
  user.lastName = lastName;
  user.dob = dobDate;
  user.profileCompleted = true;

  await user.save();
  res.json({ user });
};

export const uploadAvatar = async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ message: "Please choose an image" });
  }

  const user = req.user!;

  try {
    const result = await uploadAvatarImage(req.file.buffer, user.id);
    // ?v= forces apps to load the new image instead of a cached old one
    user.avatar = `${result.secure_url}?v=${result.version}`;
    await user.save();
    res.json({ user });
  } catch (error) {
    console.error("❌ Avatar upload failed:", (error as Error).message);
    res
      .status(502)
      .json({ message: "Couldn't upload the image. Please try again." });
  }
};
/**
 * PATCH /api/auth/change-password   { currentPassword, newPassword }
 */
export const changePassword = async (req: Request, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0]?.message });
  }
  const { currentPassword, newPassword } = parsed.data;

  // Same lock for guessing the current password on a stolen, logged-in phone
  const key = `pw:${req.user!._id}`;
  const locked = await lockMessage(key);
  if (locked) {
    res.set("Retry-After", String(locked.retryAfterSeconds));
    return res.status(423).json(locked);
  }

  const user = await User.findById(req.user!._id).select("+password");
  if (!user || !(await user.comparePassword(currentPassword))) {
    const left = await recordFailure(key);
    return res.status(left === 0 ? 423 : 400).json({
      message:
        left === 0
          ? "Too many wrong passwords. Try again in 15 minutes."
          : `Current password is incorrect. ${left} attempt${left === 1 ? "" : "s"} left.`,
    });
  }
  await clearFailures(key);
  if (currentPassword === newPassword) {
    return res
      .status(400)
      .json({ message: "Choose a password different from the current one" });
  }

  user.password = newPassword; // hashed by the model
  user.mustChangePassword = false;
  revokeSessions(user); // other phones are logged out
  await user.save();
  afterRevoke(user);

  // This phone stays logged in with a fresh token
  res.json({ message: "Password changed", user, token: tokenFor(user) });
};

/**
 * POST /api/auth/logout-all   { keepPushToken? }
 * Logs out every other device. This phone gets a fresh token and keeps its notifications.
 */
export const logoutAllDevices = async (req: Request, res: Response) => {
  const keep =
    typeof req.body?.keepPushToken === "string" ? req.body.keepPushToken : null;

  const user = await User.findById(req.user!._id).select("+pushTokens");
  if (!user) return res.status(404).json({ message: "User not found" });

  revokeSessions(user);
  user.pushTokens = keep && user.pushTokens.includes(keep) ? [keep] : [];
  await user.save();
  afterRevoke(user);

  res.json({
    message: "Logged out of all other devices",
    token: tokenFor(user),
  });
};

export const getMe = async (req: Request, res: Response) => {
  res.json({ user: req.user });
};
export const renewSession = async (req: Request, res: Response) => {
  res.json({ token: tokenFor(req.user!) });
};

export const updatePreferences = async (req: Request, res: Response) => {
  const parsed = promotionsSchema.safeParse(req.body ?? {});
  if (!parsed.success)
    return res.status(400).json({ message: parsed.error.issues[0]?.message });

  const user = req.user!;
  user.allowPromotions = parsed.data.allowPromotions;
  await user.save();
  res.json({
    message: user.allowPromotions
      ? "You'll get offers and announcements"
      : "Offers and announcements turned off",
    user,
  });
};
