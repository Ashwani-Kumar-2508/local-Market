# Local Shop Marketplace — Milestone 5 Verification Report

## 1. Confirmed Security Issues & Fixes
See [SECURITY_AND_RELIABILITY_REPORT.md](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/docs/SECURITY_AND_RELIABILITY_REPORT.md) for the complete matrix. Key confirmed vulnerabilities fixed in Milestone 5:
- Prevented post-signup customer-to-seller role switching and suspended-account updates in `POST /api/auth/sync` ([authController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/authController.js)).
- Added `rejectNoSqlInjection` in [security.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/middleware/security.js) blocking MongoDB `$` operators, dotted paths, `[$` query keys (Express 5 `simple` query parser), and prototype pollution keys (`400`).
- Added `ObjectId` format validation (`400`) across [reviewController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/reviewController.js) and [wishlistController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/wishlistController.js), derived review `shop` strictly from verified `order.shop`, and verified active product existence in wishlist.
- Bounded request bodies (`256kb` JSON/form, `512kb` raw webhook), configured 30s timeouts, mapped malformed JSON (`400`) and oversized payloads (`413`), suppressed production stack traces, added endpoint-specific HTTP `429` rate limiters while exempting `/api/orders/webhook`, clamped geo radii `[100..50000]m` & catalog limits `<= 100`, validated image asset URLs (`isSafeAssetUrl`), and fixed concurrent duplicate checkout E11000 races.

## 2. Inventory Crash-Recovery Guarantees & Limitations
- **Standalone MongoDB 7 (`localshop-mongo-dev`):** Multi-document transactions are not available without a replica set.
- **Compensating Guarantees ([inventoryService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/inventoryService.js), [checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js)):** `Checkout` is persisted in `reserving` *before* stock decrements; `Product.pendingReservations` tracks per-checkout reservations atomically within each `Product` write; two-phase transitions (`reserving`/`releasing`/`committing`) recover deterministically via `reconcileExpiredCheckouts()` across mid-reservation, pre-save, mid-release, and mid-commit crashes with zero stock leaks or duplicate releases/commits.
- **Production Recommendation:** Deploy MongoDB as a replica set (e.g., Atlas) for multi-document ACID transactions.

## 3. Webhook Retry & Idempotency Verification
- [WebhookEvent.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/WebhookEvent.js) + [orderController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/orderController.js) track `received` → `processing` → `processed`/`ignored`/`failed` with `attemptCount`, `processingStartedAt`, and `lastError`.
- Failed events and stale `processing` locks (>60s default) are reclaimed atomically on retry rather than falsely acknowledged as `duplicate: true`.
- Verified via `milestone5.test.js` #4 and concurrent bursts (`5x`/`10x`/`20x`: `1x 200`, `4/9/19x 409 retryable: true`, single `WebhookEvent`, exact inventory).

## 4. Refund & Cancellation Integrity
- `handleStripeRefund` ([checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js)) uses integer paise (`refundedAmountPaise`), deduplicates Stripe `refundId`/`eventId` in `Checkout.refundRecords`, transitions partial refunds to `partially_refunded` without falsely marking sibling orders refunded, rejects refunds exceeding `totalAmountPaise` (`refund_exceeds_payment`), reconciles `netPaidOrderValuePaise` in seller analytics, and preserves catalog stock on post-commit refunds.

## 5. Database Migration & Index Verification
- Created idempotent [migrationService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/migrationService.js) backfilling legacy `User`, `Shop`, `Product`, and `Order` defaults and syncing all 11 model indexes.
- Verified idempotency against pre-M3/M4 legacy test documents (`run1`: 1 each updated; `run2`: 0 updated) and verified `IXSCAN` plans on `Product` and `Order` queries in `milestone5.test.js` #8.
- Executed non-destructively on `localshop_dev`: `{"usersUpdated":2,"shopsUpdated":6,"productsUpdated":12,"ordersUpdated":0,"indexesSynced":["User","Shop","Product","Order","Checkout","Cart","Address","WebhookEvent","AuditLog","Wishlist","Review"]}` preserving all 2 users, 6 shops, and 12 products.

## 6. Upload Security
- Enforced 5 MB / 5-file limits, per-user upload rate limiting, UUID filenames outside Git (`os.tmpdir()`), binary magic-byte + structural header checks, rejection of double extensions (`shell.php.png`), extension/content mismatches (`spoof.jpg`), SVG/HTML/PHP/MZ/ELF/shebang payloads, path containment, owner/admin deletion checks, `X-Content-Type-Options: nosniff`, and production startup rejection of `local` storage. Cloudinary remains unverified pending test credentials.

## 7. Administrative Authorization
- Verified public `/api/auth/sync` cannot create admins or escalate existing users after signup; sellers cannot approve/unsuspend shops; suspended users receive `403`; last active admin cannot be suspended, demoted, or deleted; sensitive fields are redacted in `AuditLog`; critical audit failures fail closed (`500`).

## 8. Automated Test Results
- **Backend (`npm test` against `localshop_test`, 3 suites):** **19/19 passed (`exit 0`, 0 failures, `23585.45 ms`)**:
  - `milestone3.test.js`: 6/6 passed
  - `milestone4.test.js`: 5/5 passed
  - `milestone5.test.js`: 8/8 passed
- **Frontend unit (`node --test tests/utils.test.mjs`):** **3/3 passed (`exit 0`)**.

## 9. Concurrency Measurements (`localshop_test`, 5 / 10 / 20 Simultaneous Requests)

| Endpoint / Flow | 5 Concurrent | 10 Concurrent | 20 Concurrent | Consistency Outcome |
|---|---|---|---|---|
| Product Search (`GET /api/products/search`) | `5x 200` (avg `46.42 ms`, p95 `55.30 ms`) | `10x 200` (avg `39.05 ms`, p95 `39.44 ms`) | `20x 200` (avg `61.94 ms`, p95 `63.11 ms`) | `0` failures |
| Geo Shop Discovery (`GET /api/shops?lat&lng`) | `5x 200` (avg `16.14 ms`, p95 `17.15 ms`) | `10x 200` (avg `22.90 ms`, p95 `24.80 ms`) | `20x 200` (avg `36.28 ms`, p95 `38.20 ms`) | `0` failures (`2dsphere` index) |
| Cart Updates (`POST /api/cart`, stock=5) | `5x 200` (avg `59.87 ms`, p95 `60.85 ms`) | `5x 200`, `5x 409` (avg `65.28 ms`, p95 `70.72 ms`) | `5x 200`, `15x 409` (avg `104.20 ms`, p95 `112.19 ms`) | `finalCartQty = 5`, `0` unexpected errors |
| Limited-Stock Checkout (`stock=5`) | `5x 201` (avg `84.05 ms`, p95 `84.16 ms`) | `5x 201`, `5x 409` (avg `124.20 ms`, p95 `127.50 ms`) | `5x 201`, `15x 409` (avg `216.50 ms`, p95 `220.59 ms`) | `remainingStock=0`, `reservedStock=5`, `ordersCreated=5`, `oversold=false` |
| Duplicate Checkout (`Idempotency-Key`) | `1x 201`, `4x 200` (avg `89.60 ms`, p95 `98.71 ms`) | `1x 201`, `9x 200` (avg `139.76 ms`, p95 `145.99 ms`) | `1x 201`, `19x 200` (avg `224.49 ms`, p95 `228.87 ms`) | `checkoutsCreated=1`, `ordersCreated=1`, `0` 500s |
| Concurrent Duplicate Webhook (`POST /api/orders/webhook`) | `1x 200`, `4x 409` (avg `20.09 ms`, p95 `25.40 ms`) | `1x 200`, `9x 409` (avg `29.23 ms`, p95 `35.36 ms`) | `1x 200`, `19x 409` (avg `50.90 ms`, p95 `51.21 ms`) | `webhookRecords=1`, `finalStock=4`, `finalReserved=0` |

## 10. Dependency Audit (`npm audit --omit=dev`)
No automated dependency upgrades or `--force` fixes were executed (per dependency freeze rule).
- **Server (`server/`):** **39 vulnerabilities** (1 low, 17 moderate, 15 high, 6 critical) across transitive dependencies including `mongoose`/`mongodb`, `cloudinary`/`multer`, `firebase-admin`/`@grpc/grpc-js`/`protobufjs`, `nodemailer`, `axios`, `express` transitives (`qs`, `body-parser`, `path-to-regexp`, `proxy-addr`). Note: server-side `axios` is unused directly in custom backend controllers; `multer` uploads enforce strict limits & binary validation; remaining advisories require controlled post-milestone major/minor version upgrade regression testing.
- **Client (`client/`):** **11 vulnerabilities** (2 moderate, 7 high, 2 critical) involving `react-router-dom`/`react-router`, `axios`, `lodash`, `firebase` transitives (`@grpc/grpc-js`, `protobufjs`, `websocket-driver`, `follow-redirects`, `form-data`), and `recharts` (`es-toolkit`). Recommended remediation before production release: coordinated lockfile upgrade of `react-router-dom`, `axios`, and `firebase` SDK with regression checks.

## 11. Secret Audit
- Tracked files check (`git ls-files`) found zero `.env`, `.bak`, `.pem`, `.key`, credential dumps, or upload directories in Git tracking (`server/.env.example` contains placeholders only; verified `FIREBASE_PRIVATE_KEY` in `7dcfea3c0910f1fb37357e5efff9f22da29e6ce3:server/.env.example` is a 63-char placeholder).
- Full `git log --all` pattern scan across MongoDB credential URIs, PEM private key blocks, Stripe secret/webhook keys, Cloudinary URLs, and Google API keys found **zero exposed real credentials in Git history**.
- `.gitignore` and `server/.gitignore` cover `.env`, `.env.local`, `.env.*.local`, `*.bak`, `*.env.bak`, `uploads/`, and `scratch/`.
- `server/.env` presence check (values never printed): `MONGO_URI`, `JWT_SECRET`, `STRIPE_SECRET`, `FIREBASE_PROJECT_ID`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL`, `FRONTEND_URL` are present; `CLOUDINARY_*` keys have length `0` and `STRIPE_WEBHOOK_SECRET` is unset.

## 12. Backup & Restore Verification
- Confirmed `mongodump` and `mongorestore` are installed inside `localshop-mongo-dev`.
- Dumped `localshop_dev`, restored into isolated temporary DB `localshop_restore_verify`, verified matching counts (`users: src=2, restored=2`, `shops: src=6, restored=6`, `products: src=12, restored=12`, `orders/checkouts/carts/addresses: src=0, restored=0`) and cross-collection reference (`relationship_verified: true`), then dropped `localshop_restore_verify` and deleted temporary container files without altering `localshop_dev`.

## 13. Frontend Lint & Build
- `npm run lint`: **Passed (0 errors, 0 warnings, exit 0)**.
- `npm run build`: **Passed in 8.96s (2,853 modules)**; main entry `index-_SsrxKA9.js` `179.62 kB` (`62.89 kB` gzip); lazy chunks intact (`Dashboard` `36.77 kB`, `AdminPanel` `20.80 kB`, `ShopLocationPicker` `3.33 kB`, `ShopMap` `4.93 kB`, `charts-vendor` `352.48 kB`).

## 14. Browser Regression (`http://localhost:5173/`, AUIT `f6ea12b1-60ad-4f9e-a373-9de3f64c38a9`)
- **Desktop (`1440x900`):** Homepage rendered `6 shops available`, `6 Mappable Shops`, `6` Leaflet markers, `12 Results`, `30/30` loaded images, `0` overflow (`1424.8px <= 1440px`), `0` console errors, `0` failed requests; `Spices` filter (`1 Result`) + `Clear Filters` (`12 Results`) + `ProductDetailModal` Escape close + `Organic Roots India` storefront (`3 products available`, `4/4` images) + `/login`, `/signup`, and protected redirects (`/cart`, `/checkout`, `/orders`, `/wishlist`, `/dashboard`, `/admin` → `/login`) all passed.
- **Mobile (`390x844`):** List/Map toggle switched cleanly with `0` horizontal overflow (`375.2px <= 390px`), `0` console errors, `0` failed requests.
- Host-verified screenshot: [final_step_14.png](file:///C:/Users/ashwa/.gemini/antigravity/brain/eb7e29ac-60ad-4f9e-a373-9de3f64c38a9/browser_evidence/f6ea12b1-60ad-4f9e-a373-9de3f64c38a9/final_step_14.png).

## 15. Production Architecture Constraints
- Replace in-process `setInterval(reconcileExpiredCheckouts, 60000)` in serverless environments with scheduled external calls to `POST /api/internal/reconcile-checkouts` authenticated with `CRON_SECRET`.
- Replace per-process in-memory rate limiters in [security.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/middleware/security.js) with Redis/edge rate limiting before scaling horizontally across multiple instances.
- Use MongoDB Atlas replica-set deployment for multi-document ACID transactions.

## 16. Remaining Release Blockers
See [EXTERNAL_ACCEPTANCE_CHECKLIST.md](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/docs/EXTERNAL_ACCEPTANCE_CHECKLIST.md): external Firebase Auth / emulator acceptance, live Stripe test Checkout & `STRIPE_WEBHOOK_SECRET` webhook delivery, Cloudinary upload verification, and live authenticated Seller/Admin browser walkthroughs remain pending authorized credentials/infrastructure.

## 17. Files Modified (Milestone 5)
- **Server:** [security.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/middleware/security.js), [migrationService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/migrationService.js), [db.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/config/db.js), [index.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/index.js), [Product.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/Product.js), [Checkout.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/Checkout.js), [Order.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/Order.js), [WebhookEvent.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/WebhookEvent.js), [AuditLog.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/AuditLog.js), [inventoryService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/inventoryService.js), [checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js), [auditService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/auditService.js), [storageService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/storageService.js), [authController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/authController.js), [orderController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/orderController.js), [shopController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/shopController.js), [productController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/productController.js), [adminController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/adminController.js), [cartController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/cartController.js), [reviewController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/reviewController.js), [wishlistController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/wishlistController.js), [authRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/authRoutes.js), [shopRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/shopRoutes.js), [productRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/productRoutes.js), [orderRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/orderRoutes.js), [adminRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/adminRoutes.js), [uploadRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/uploadRoutes.js), [package.json](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/package.json), [milestone5.test.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/tests/milestone5.test.js).
- **Client:** [api.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/client/src/services/api.js), [Orders.jsx](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/client/src/pages/Orders.jsx).
- **Docs:** [MILESTONE_5_VERIFICATION_REPORT.md](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/docs/MILESTONE_5_VERIFICATION_REPORT.md), [SECURITY_AND_RELIABILITY_REPORT.md](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/docs/SECURITY_AND_RELIABILITY_REPORT.md), [EXTERNAL_ACCEPTANCE_CHECKLIST.md](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/docs/EXTERNAL_ACCEPTANCE_CHECKLIST.md).
