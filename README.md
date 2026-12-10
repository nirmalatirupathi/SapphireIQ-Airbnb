# SapphireIQ Stays

A premium, full-stack accommodation booking marketplace inspired by Airbnb, with guest, host, and admin functionality.

## Tech Stack

**Frontend:** React, Vite, Tailwind CSS, React Router, Axios, Lucide Icons, React Hot Toast
**Backend:** Node.js, Express.js, MongoDB (Mongoose), JWT, bcrypt
**Integrations:** Stripe (payments), Cloudinary (images), Google Maps, Nodemailer (email)

## Project Structure

```
ai_agent_platform/
├── client/              # React + Vite frontend
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── assets/
│   ├── index.html
│   ├── vite.config.js
│   ├── tailwind.config.js
│   └── package.json
├── server/              # Node.js + Express backend
│   ├── config/
│   ├── controllers/
│   ├── models/
│   ├── middleware/
│   ├── routes/
│   ├── utils/
│   ├── services/
│   └── server.js
└── shared/
```

## Installation

### Prerequisites
- Node.js v18+
- MongoDB Atlas account
- Stripe account
- Cloudinary account
- SMTP email provider

### 1. Install dependencies

```bash
# Backend
cd server
npm install

# Frontend
cd ../client
npm install
```

### 2. Environment variables

Copy the example files and fill in your credentials:

```powershell
Copy-Item .\server\.env.example .\server\.env
Copy-Item .\client\.env.example .\client\.env
```

Edit the local files with the values required for your setup. Never commit or share real credentials. The backend requires a MongoDB URI and JWT secret. Stripe is optional for non-payment demonstrations; to enable it, set `STRIPE_ENABLED=true` and provide valid Stripe secret and webhook keys. Missing or invalid Stripe configuration must not be treated as a successful payment setup.

### 3. Database setup

Create a MongoDB Atlas cluster, get your connection string, and set `MONGODB_URI` in `server/.env`.

Before starting the backend on a database, run the required review-booking index migration. The migration commands require `MONGODB_URI` to be securely available in the process environment; the scripts do not load `.env` themselves. Do not paste credentials into shared logs or commit them.

```powershell
Set-Location .\server
node .\scripts\migrateReviewBookingIndex.js
node .\scripts\migrateAdminQueryIndexes.js
```

The review index is required by backend startup. The admin query-index migration is additive and supports dashboard analytics/admin queues. Review the migration output and use the deployment database-change process for hosted environments.

### 4. Run the project

```powershell
# Terminal 1 - Backend
Set-Location .\server
npm run dev

# Terminal 2 - Frontend
Set-Location .\client
npm run dev
```

Backend: `http://localhost:5000`
Frontend: `http://localhost:5173`

The Vite development server proxies `/api` requests to `http://localhost:5000`. Check backend liveness at `http://localhost:5000/health` and database readiness at `http://localhost:5000/ready`; readiness returns HTTP 503 when MongoDB is disconnected.

### 5. Seed an admin user

Create your first admin user via the database or register normally then update the role in MongoDB to `admin`.

## Stripe Checkout and Webhooks

Stripe is explicitly enabled with `STRIPE_ENABLED=true`. Configure `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the server's private `.env`; use the safe placeholder examples in `server/.env.example` only as a template. Never commit or share real credentials.

The webhook endpoint is:

```text
POST /api/payment/webhook
```

In local development, forward Stripe test events with the Stripe CLI:

```bash
stripe listen --forward-to localhost:5000/api/payment/webhook --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,payment_intent.payment_failed,payment_intent.canceled,charge.refunded
```

The CLI displays a signing secret beginning with `whsec_`; place it in `STRIPE_WEBHOOK_SECRET` locally without publishing it. In production, register the endpoint URL in the Stripe Dashboard and subscribe it to the same event types. The server verifies each event signature using the original request body.

Only a verified webhook can confirm a booking as paid. The browser return page reads the authenticated booking state and is not proof of payment. Payment verification requires both the booking ID and its stored Checkout Session ID.

### Payment availability

When Stripe is not configured — `STRIPE_ENABLED` is not `true`, or `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` are missing or fail the required format — checkout creation, payment verification, and webhook handling return HTTP 503 with "Payments are currently unavailable". No booking is created and no payment is simulated in that case; the frontend surfaces the message instead of falling back to a successful payment. Stripe test mode is supported when valid `sk_test_`/`rk_test_` credentials are configured. Live payment behavior (real credentials, dashboard webhook registration, test-mode charges) has not been verified by the automated suite and requires real Stripe credentials.

## Features

- Guest: registration/login, profile, search & filters, property details, image gallery, booking, Stripe payment, booking history, cancellation, wishlist, reviews
- Host: host activation, dashboard, create/edit/delete listings, image upload, manage reservations, earnings
- Admin: dashboard analytics, user/host management, listing lifecycle moderation, read-only booking/payment oversight, review moderation, and audited state changes
- Security: JWT auth, bcrypt, role-based authorization, CORS, rate limiting, input sanitization

## Currency display and pricing

Hosts select a listing's original currency when creating or editing it. INR, USD, EUR, GBP, AED, CAD, and AUD are supported. Existing listings without a currency field continue to be interpreted as USD. Booking totals are calculated by the backend from the saved listing price and fees; client-submitted prices are not authoritative. Nightly subtotal, cleaning fee, service fee, and total are calculated at minor-unit precision. Taxes are not currently calculated.

The navigation currency selector is a display preference. Display conversions use ExchangeRate-API's open USD-based latest-rates endpoint and are cached in the browser until the provider's next update (capped at 26 hours). On provider failure, the app can use its validated cached rate; if no usable rate exists, it shows the original amount and currency with a notice. Converted values never change the listing's stored amount or the booking charge. Checkout identifies the listing/charge currency separately from any converted display estimate.

Stripe Checkout uses the listing's native currency and backend-calculated total. Payment creation is available only when `STRIPE_ENABLED=true` and valid `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` values are configured; Stripe must also support the chosen currency and amount. Missing or invalid setup results in an unavailable-payment response, never a successful-payment fallback. Payment ownership checks and signed webhook verification remain required. Live payment behavior has not been verified using Stripe test mode.

Host earnings show gross paid booking value grouped by currency, not net payouts; payout amounts are not separately tracked. Admin totals are not combined across currencies.

## Testing

```powershell
Set-Location .\server
npm test
Set-Location ..\client
npm test
npm run build
```

Backend integration tests use MongoDB Memory Server; Stripe and Cloudinary provider calls are mocked. Passing automated tests do not verify live MongoDB deployment, Stripe credentials/webhooks or test-mode charges, Cloudinary, email delivery, exchange-rate provider availability, or production hosting.