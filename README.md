# DailyBrew ☕

Mobile ordering app for **DailyBrew**, a coffee shop with several branches. Customers order for dine-in, takeaway or delivery and follow the order live. Branch managers run the kitchen from their phones, and a Super Admin manages the whole brand.

> **Naming note:** in the code, a branch is called a **restaurant** (`Restaurant` model, `/api/restaurants`, `restaurantId`).

---

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [API overview](#api-overview)
- [Order flow](#order-flow)
- [Building the Android app](#building-the-android-app)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)

---

## Features

### Customer
- Passwordless login with a 6-digit email code (sessions last 90 days and renew automatically)
- Browse branches, sorted by distance, with open/closed status
- Branch menu by category, item details, favorites
- Cart (kept on the device for 24 hours), checkout for **dine-in**, **takeaway** or **delivery**, cash payment
- Saved delivery addresses
- Live order tracking with ready-time estimates, cancel while pending, reorder
- Reviews and ratings after an order
- In-app notifications and push notifications
- AI assistant (Google Gemini) with a daily usage limit

### Branch manager
- Order board with **New / In progress / Past** tabs and real-time updates
- New orders are held behind a "N new orders · Tap to show" banner, so the list doesn't jump while working
- App-wide alert bar for **waiting**, **due soon** (5 min or less) and **late** orders, with vibration
- Accept / reject, move orders through the kitchen, add a delay
- Edit the branch menu, item availability and images, branch info and hours; close the branch temporarily
- Reply to reviews; dashboard stats

### Super Admin
- Create and manage branches (details, images, status)
- Create and manage manager accounts, reset passwords
- Brand menu: preview and apply one menu to branches
- Broadcast push notifications to customers (daily limit)
- See all orders across branches; dashboard stats

### Security
- Staff log in with email and password and must change it on first login
- JWT auth (customers 90 days, staff 7 days), "log out of all devices"
- OTP rate limits per identifier and per IP, attempt limits, login lockout
- API rate limiting, Helmet, input validation with zod
- Idempotent order creation (`clientRequestId`) and a limit on active orders per customer
- Crash reporting with Sentry (app and backend)

---

## Tech stack

| | |
|---|---|
| **App** | Expo SDK 58, React Native 0.88, expo-router (typed routes), NativeWind (Tailwind), Reanimated 4, React Compiler, Socket.IO client, Sentry |
| **Backend** | Node.js 22, Express 5, TypeScript (ESM), MongoDB + Mongoose 9, zod v4, Socket.IO, JWT |
| **Services** | MongoDB Atlas, Brevo (email), Cloudinary (images), Expo Push + Firebase Cloud Messaging, Google Gemini, Sentry |

---

## Project structure

```
.
├── src/                        # Mobile app
│   ├── app/                    # Screens (expo-router, file-based)
│   │   ├── (auth)/             #   login, staff-login, verify-otp
│   │   ├── (onboarding)/       #   complete-profile
│   │   ├── (setup)/            #   change-password (staff first login)
│   │   ├── (customer)/         #   tabs (home, bookings, profile), branch, cart, checkout, order…
│   │   ├── (manager)/manager/  #   dashboard, orders, menu, restaurant, reviews, notifications
│   │   └── (admin)/admin/      #   dashboard, restaurants, managers, brand-menu, broadcasts, orders
│   ├── components/             # Shared and role-specific UI
│   ├── context/                # AuthContext
│   ├── lib/                    # API client, realtime (socket), screen cache, storage
│   ├── services/               # API calls per feature
│   ├── constants/              # Theme and colours
│   └── hooks/ types/ utils/
├── assets/                     # App icons, splash, images
├── backend/
│   └── src/
│       ├── server.ts           # Entry point — `import "./instrument.js"` must stay first
│       ├── instrument.ts       # Sentry setup
│       ├── app.ts              # Express app and route mounting
│       ├── routes/             # Route definitions
│       ├── controllers/        # Request handlers
│       ├── models/             # Mongoose models
│       ├── validators/         # zod schemas
│       ├── middleware/         # Auth, roles, errors
│       ├── utils/              # Mailer, SMS, push, realtime, etc.
│       ├── pages/              # Privacy policy page (/privacy)
│       └── scripts/            # seed:admin, sync:indexes
├── app.json                    # Expo config
└── eas.json                    # EAS Build profiles
```

---

## Getting started

### Requirements
- Node.js 22+
- A MongoDB Atlas cluster
- Android Studio with an emulator, or an Android phone with USB debugging
- Accounts for Brevo and Cloudinary (Gemini, Sentry and push are optional)

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env        # fill in the values (see below)
npm run seed:admin          # creates the first Super Admin from SUPERADMIN_* in .env
npm run sync:indexes        # creates the database indexes
npm run dev                 # http://localhost:5000
```

Check it's running: open `http://localhost:5000/api/health`.

### 2. App

```bash
# from the project root
npm install
cp .env.example .env        # set EXPO_PUBLIC_API_URL
npm run android             # builds the development app and installs it
```

After the first build, `npm start` is enough to start Metro.

### 3. First login
- **Admin:** open **Staff login** and use `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD`. You'll be asked to set a new password.
- **Customer:** enter any email on the main login screen and use the code sent to it.

---

## Environment variables

### App (`.env` in the project root)

| Variable | Description |
|---|---|
| `EXPO_PUBLIC_API_URL` | Backend URL ending in `/api` (see below) |
| `EXPO_PUBLIC_SENTRY_DSN` | Optional, app crash reporting |

`EXPO_PUBLIC_API_URL` values:
- **Emulator, or phone on USB** with `adb reverse tcp:5000 tcp:5000`: `http://localhost:5000/api`
- **Phone on the same Wi-Fi:** `http://<your-computer-ip>:5000/api`
- **Production:** `https://<api-domain>/api`. It must be **https**, because release builds block plain http.

### Backend (`backend/.env`)

See `backend/.env.example` for the full list with comments. The main groups are:

| Group | Variables |
|---|---|
| Server | `PORT`, `NODE_ENV`, `TRUST_PROXY` |
| Database | `MONGO_URI` |
| Auth | `JWT_SECRET`, `JWT_CUSTOMER_EXPIRES_IN`, `JWT_STAFF_EXPIRES_IN`, `OTP_SECRET` |
| First admin | `SUPERADMIN_NAME`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` |
| Limits | `OTP_*`, `LOGIN_MAX_FAILS`, `LOGIN_LOCK_MINUTES`, `MAX_ACTIVE_ORDERS`, `API_RATE_LIMIT`, `BROADCAST_DAILY_LIMIT`, `NEAREST_MAX_KM` |
| Email | `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` |
| SMS | `TWILIO_*` (not set up yet, see [Notes](#notes)) |
| Images | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| AI assistant | `GEMINI_API_KEY`, `AI_MODEL`, `ASSISTANT_DAILY_LIMIT` |
| Push | `EXPO_ACCESS_TOKEN` (optional) |
| Monitoring | `SENTRY_DSN`, `APP_VERSION` |

Generate `JWT_SECRET` and `OTP_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> **Never commit `.env` files.** Only `.env.example` belongs in git.

---

## Scripts

### App (project root)

| Command | What it does |
|---|---|
| `npm start` | Starts Metro |
| `npm run android` | Builds and runs the app on Android |
| `npm run lint` | ESLint |
| `npm run typecheck` | Type-check only |

### Backend (`backend/`)

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with auto-reload (tsx) |
| `npm run build` | Compiles TypeScript to `dist/` |
| `npm start` | Runs the compiled server (`dist/server.js`) |
| `npm run typecheck` | Type-check only |
| `npm run seed:admin` | Creates the first Super Admin |
| `npm run sync:indexes` | Syncs MongoDB indexes |

---

## API overview

All routes are under `/api`. Protected routes need `Authorization: Bearer <token>`.

| Base path | Who | What |
|---|---|---|
| `/auth` | All | OTP request/verify, staff login, `me`, renew, preferences, addresses, push tokens, log out of all devices |
| `/restaurants` | Customers | Branch list, details, menu, reviews, favorites |
| `/orders` | Customers | Place, list, view, cancel, reorder, review |
| `/notifications` | Signed-in users | List, unread count, mark read, clear |
| `/assistant` | Customers | AI assistant chat |
| `/manager` | Managers | Branch info, temporary close, stats, reviews, `/menu`, `/orders` |
| `/admin` | Super Admin | Stats, branches, managers, brand menu, broadcasts, all orders |

Other endpoints:
- `GET /api/health`: health check
- `GET /privacy`: privacy policy page (used for the Play Store listing)

Real-time order updates go over **Socket.IO** on the same server, using the same JWT.

---

## Order flow

```
pending ──► accepted ──► preparing ──► ready ──► served / outForDelivery ──► completed
   │
   ├──► rejected   (by the branch)
   └──► cancelled  (by the customer while pending, or by the system)
```

Order types: `dineIn`, `takeaway`, `delivery`. Payment: cash.

---

## Building the Android app

**Local release APK** (for testing on a phone):

```bash
SENTRY_DISABLE_AUTO_UPLOAD=true npx expo run:android --variant release
```

**EAS Build** (for the Play Store):

```bash
npm install -g eas-cli
eas login
eas build -p android --profile production
```

Build profiles are in `eas.json` (`development`, `preview`, `production`). Before a production build, set `EXPO_PUBLIC_API_URL` to the https production URL.

---

## Deployment

**Backend (e.g. Render):**
- Root directory: `backend`
- Build command: `npm install --include=dev && npm run build`
- Start command: `npm start`
- Environment: everything from `.env.example`, plus `NODE_ENV=production` and `TRUST_PROXY=1`
- Use **new** secrets in production, never the development ones
- Keep the host and the Atlas cluster in the same region (lower latency)

**Database (MongoDB Atlas):**
- Add the host's outgoing IPs under **Network Access**
- Run once against the production database: `npm run seed:admin` and `npm run sync:indexes`

---

## Troubleshooting

| Problem | Fix |
|---|---|
| App can't reach the backend on a phone | Use `adb reverse tcp:5000 tcp:5000` with `localhost`, or use your computer's Wi-Fi IP; check both are on the same network |
| Release build can't reach the API | The URL must be https |
| Release build fails on Sentry upload | Build with `SENTRY_DISABLE_AUTO_UPLOAD=true` |
| Email code not arriving | Check `BREVO_API_KEY` (must start with `xkeysib-`) and that the sender email is verified in Brevo |
| `MongoDB connection failed` | Check `MONGO_URI` and Atlas Network Access |

---

## Notes

- **Phone/SMS login** exists in the backend (`utils/sms.ts`) but is **hidden in the app** until an SMS provider is set up. Customers use email for now.
- Payments are cash only.
- iOS is not set up yet; the app currently targets Android.