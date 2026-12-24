# Local Shop Marketplace

A multi-vendor hyperlocal commerce platform with geospatial discovery, inventory-safe checkout and role-based business management.

> **Release Status (`v1.0.0-rc.1`):** Release Candidate for portfolio evaluation and continued testing. Local development, automated security/concurrency tests, and public browser regressions are verified. External Firebase Auth / Stripe CLI webhook / Cloudinary upload acceptance tests and cloud deployment are deferred (see [External Acceptance Checklist](docs/EXTERNAL_ACCEPTANCE_CHECKLIST.md)).

---

## Overview

### Problem Statement
Neighborhood stores often lack lightweight digital storefronts that preserve local pickup convenience, map-based discovery, and accurate live inventory. Conversely, naive marketplace prototypes suffer from race conditions during limited-stock checkouts, hardcoded client-side pricing, single-shop order assumptions when customers buy across multiple stores, and weak tenant authorization boundaries.

### Solution
**Local Shop Marketplace** pairs a customer-first storefront with atomic inventory reservations, backend-authoritative integer pricing, multi-vendor order splitting, seller operations workspaces, and administrator governance controls built on the MERN stack with Firebase Authentication and Stripe Checkout integration.

---

## Key Features

### Customer Experience
- **Geospatial & Directory Discovery:** Discover nearby verified storefronts via Leaflet + OpenStreetMap interactive maps (`2dsphere` GeoJSON `[longitude, latitude]` queries clamped to `[100m, 50km]`) and mobile List/Map toggling.
- **Catalog Filtering & Storefronts:** Search products, filter independently by product category, shop category, and price range, inspect modal details with accessible keyboard/Escape handling, and visit individual shop pages.
- **Multi-Shop Cart & Saved Addresses:** Persistent carts grouped visually by vendor, quantity and availability validation, wishlist management, and CRUD shipping addresses stored as immutable snapshots on checkout.
- **Multi-Vendor Checkout & Order Tracking:** Single parent Stripe Checkout paying for items from multiple shops, creating independent per-shop child orders tracked through `placed → processing → shipped → out-for-delivery → delivered` with explicit cancellation-request states.

### Seller Experience
- **Structured Shop Onboarding & Pin-Drop Picker:** Collect business metadata, contact details, opening hours, pickup/delivery toggles, and validated coordinates on an interactive Leaflet pin-drop map (blocking `[0, 0]` submissions).
- **Inventory & Image Management:** Full search/filter/sort/pagination workspace distinguishing available, reserved, and fulfilled stock; non-destructive soft archival when referenced by historical orders; magic-byte validated development image upload adapter.
- **Order Fulfilment & Analytics:** Tenant-isolated order queue with search and status filters, strict transition enforcement blocking unpaid fulfilment, and backend-computed sales trends (Recharts) separating gross paid value, refunds, and pending refunds.

### Administrator Experience
- **6-Tab Operations Console:** Platform overview, user moderation (search, role updates, account suspension blocking self/last-admin lockout), shop approval/rejection/suspension workflows, product moderation, payment conflict oversight, and read-only audit log inspection.

---

## Technology Stack

- **Frontend:** React 19, Vite 7, Bootstrap 5 / React-Bootstrap, React Router DOM 7, Axios, Leaflet / React-Leaflet, Recharts, Lucide Icons, Firebase Web SDK 12 (route-level lazy loading + manual vendor chunk splitting).
- **Backend:** Node.js, Express 5, Mongoose 9, MongoDB 7, Firebase Admin SDK 13, Stripe Node SDK 20, Helmet, CORS, Multer 2.
- **Testing & CI:** Node.js built-in test runner (`node --test`), ESLint, Vite production build checks, GitHub Actions CI with containerized MongoDB 7.

---

## System Architecture

```mermaid
flowchart LR
    Client["React + Vite Client\n(Customer / Seller / Admin)"] -->|Bearer Firebase ID Token| API["Express 5 REST API\n(Security, Rate Limits, Validation)"]
    Client -->|Sign In / Sign Up| Firebase["Firebase Authentication\n(or Test Mocks in CI)"]
    API -->|Verify Token| Firebase
    API -->|Mongoose 9 / Atomic Ops| Mongo["MongoDB 7\n(Shops, Products, Checkouts,\nOrders, AuditLogs, SystemLocks)"]
    API -->|Create Session / Verify Webhook| Stripe["Stripe Test Mode\n(/api/orders/webhook Raw Body)"]
    API -->|Dev Local Storage / Cloudinary| Storage["Asset Storage\n(Magic-Byte Validated)"]
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for sequence diagrams covering authentication, checkout reservations, crash recovery, webhooks, refunds, and authorization boundaries.

---

## Repository Structure

```text
CapstoneProject/
├── .github/workflows/ci.yml        # GitHub Actions backend, frontend & audit gate
├── client/                         # React + Vite frontend
│   ├── public/demo/                # Local demo fallback SVGs & catalog images
│   ├── src/
│   │   ├── components/             # Navbar, Footer, ShopMap, ShopLocationPicker, ProductDetailModal
│   │   ├── context/                # AuthContext, CartContext, WishlistContext
│   │   ├── pages/                  # Home, ShopDetails, Cart, Checkout, Orders, Dashboard, AdminPanel
│   │   ├── services/               # Axios API client & admin API helpers
│   │   └── utils/                  # GeoJSON, ownership & image fallback helpers
│   ├── tests/utils.test.mjs        # Frontend helper unit tests
│   └── vercel.json                 # Existing SPA rewrite rule (deployment deferred)
├── server/                         # Express 5 + Mongoose 9 backend
│   ├── config/                     # Safe DB connection guard & Firebase Admin init
│   ├── controllers/                # Auth, Shop, Product, Cart, Checkout/Order, Address, Review, Admin
│   ├── middleware/                 # Auth protect/authorize, NoSQL guard, rate limiters
│   ├── models/                     # User, Shop, Product, Cart, Address, Checkout, Order, WebhookEvent, AuditLog, SystemLock
│   ├── routes/                     # Modular API routers + magic-byte upload routes
│   ├── services/                   # Inventory locking, Checkout orchestration, Pricing, Migration, Audit, Storage
│   └── tests/                      # Automated suites (milestone3, milestone4, milestone5)
├── docs/                           # Architecture, API, Schema, Setup, Career & Release documentation
│   └── screenshots/                # Verified desktop, tablet & mobile screenshots
└── README.md
```

---

## Local Development Setup

Complete step-by-step Windows PowerShell setup instructions are documented in [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md).

### Quick Start
1. **Start isolated local MongoDB 7 (`localshop_dev`):**
   ```powershell
   docker start localshop-mongo-dev
   ```
2. **Backend (`server/`, Node.js 22 recommended, `>=20` required):**
   ```powershell
   cd server
   npm ci
   Copy-Item .env.example .env  # Fill local test/dev values; keep MONGO_URI=mongodb://127.0.0.1:27017/localshop_dev
   node services/migrationService.js
   npm start
   ```
3. **Frontend (`client/`):**
   ```powershell
   cd client
   npm ci
   Copy-Item .env.example .env  # Set VITE_API_URL=http://localhost:5000/api and Firebase test config
   npm run dev
   ```

### Database Safety & Environment Configuration
- Local startup (`server/config/db.js`) refuses to connect to `mongodb+srv://` / `.mongodb.net` URIs in non-production environments unless `ALLOW_ATLAS_DEV=true` is explicitly set.
- `NODE_ENV=production` rejects `FIREBASE_AUTH_EMULATOR_HOST`, rejects `UPLOAD_STORAGE_PROVIDER=local`, and enforces `CRON_SECRET` (`>=16` chars).

---

## Automated Tests & Verification Commands

| Check | Command | Latest Verified Result |
|---|---|---|
| Backend suite (`localshop_test`) | `cd server; npm test` | **20/20 passed** (`milestone3`, `milestone4`, `milestone5`) |
| Frontend unit tests | `cd client; node --test tests/utils.test.mjs` | **3/3 passed** |
| Frontend ESLint | `cd client; npm run lint` | **0 errors, 0 warnings** |
| Frontend build | `cd client; npm run build` | **Passed** (`2,787` modules, `8.72s`) |

---

## Application Screenshots

> Verified screenshots captured against the running local stack using the seeded public catalog (`6 shops`, `12 products`). Authenticated seller and administrator dashboards are verified through automated API tests and remain pending external Firebase test-account browser capture.

| Desktop Homepage | Shop Directory & Filters |
|---|---|
| ![Homepage](docs/screenshots/homepage.png) | ![Shop Discovery](docs/screenshots/shop-discovery.png) |

| Interactive Leaflet Map | Product Catalog |
|---|---|
| ![Storefront Map](docs/screenshots/map.png) | ![Product Catalog](docs/screenshots/product-catalog.png) |

| Product Details Dialog | Shop Storefront |
|---|---|
| ![Product Details](docs/screenshots/product-details.png) | ![Shop Storefront](docs/screenshots/shop-storefront.png) |

| Sign In | Mobile Homepage & Map |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Mobile Homepage](docs/screenshots/mobile-homepage.png) |

---

## Security & Reliability Highlights

- **NoSQL Injection & Input Bounds:** Middleware rejects `$`-prefixed, dotted, or bracketed query operators (`category[$ne]`) and prototype pollution keys with HTTP `400`; validates all MongoDB `ObjectId` route/body params, bounds payload sizes (`256kb` JSON, `512kb` raw webhook), and validates image URL schemes.
- **Role & Tenant Isolation:** Roles (`customer`, `shop-owner`, `admin`) are immutable after initial registration via `/api/auth/sync`; sellers and admins are strictly isolated to authorized resources; suspended users and unapproved/paused shops are blocked across discovery, carts, and checkout.
- **Integer Pricing & Idempotent Checkouts:** Authoritative paise calculations ignore client-supplied totals; checkout idempotency keys bind to a SHA-256 `idempotencyRequestHash` returning `409` on payload mismatch.
- **Inventory Reservation & Crash Recovery:** Pre-checkout state persistence plus single-document `Product.pendingReservations` ledgers prevent negative stock and overselling across standalone MongoDB operations and recover interrupted states idempotently (`reconcileExpiredCheckouts`).
- **Fenced Stripe Webhooks & Monotonic Refunds:** Raw-body signature checks exempt from rate limiting, persistent `WebhookEvent` state with UUID `processingToken` stale-lock fencing, and incremental child-order refund allocation preventing double-counting or full-refund misreporting on partial refunds.
- **Auditability & Upload Safety:** Pre-write fail-closed critical `AuditLog` entries with secret redaction, atomic `SystemLock` guards protecting the last active admin, binary magic-byte + structural header checks, and path-traversal protection.

---

## Known Limitations & Release Status

- **Deployment Deferred (`v1.0.0-rc.1`):** Not deployed to Vercel or production cloud hosting; any historical preview deployment URL from prior commits is superseded and unverified for `v1.0.0-rc.1`.
- **External Integration Acceptance Pending:** Live Firebase Auth UI flows, external Stripe Checkout / webhook delivery, and live Cloudinary asset uploads are currently verified with controlled Firebase Auth mocks, Stripe SDK HMAC test signatures, and local temporary dev storage.
- **Standalone MongoDB Consistency:** Multi-document ACID transactions are not supported on the local standalone MongoDB 7 container; production launches should use a MongoDB replica set (e.g., Atlas), distributed Redis rate limiting, and external cron triggers to `POST /api/internal/reconcile-checkouts`.
- **Out of Scope in RC1:** Seller payout settlement / Stripe Connect and automated Stripe refund API initiation (`charge.refunded` reconciliation and manual `refund_pending` workflows are implemented).
- **Remaining Advisories (`npm audit --omit=dev`):** `0` critical advisories on server and client; `3` high + `8` moderate transitive advisories on server and `4` high transitive advisories on client require future semver-major dependency upgrades (see [Milestone 5.5 Remediation Report](docs/MILESTONE_5_5_DEPENDENCY_REMEDIATION.md)).

---

## Documentation Index

- [Architecture & Workflows](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API_REFERENCE.md)
- [Database Schema & Indexes](docs/DATABASE_SCHEMA.md)
- [Local Windows Setup Guide](docs/LOCAL_SETUP.md)
- [Security & Reliability Report](docs/SECURITY_AND_RELIABILITY_REPORT.md)
- [Dependency Remediation Report](docs/MILESTONE_5_5_DEPENDENCY_REMEDIATION.md)
- [External Acceptance Checklist](docs/EXTERNAL_ACCEPTANCE_CHECKLIST.md)
- [Release Notes (`v1.0.0-rc.1`)](docs/RELEASE_NOTES_v1.0.0-rc.1.md)
- [Project Interview Guide](docs/PROJECT_INTERVIEW_GUIDE.md)
- [Resume Descriptions](docs/RESUME_DESCRIPTION.md)
- [4-Minute Demo Script](docs/DEMO_SCRIPT.md)
