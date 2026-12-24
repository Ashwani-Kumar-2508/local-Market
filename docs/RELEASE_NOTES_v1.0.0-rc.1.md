# Release Notes — Local Shop Marketplace `v1.0.0-rc.1`

**Release Classification:** Release Candidate (`v1.0.0-rc.1`) for portfolio evaluation and continued integration testing. **This release candidate is not a production-approved commercial launch.**

---

## Highlights Across Milestones 0–5.5

### Core Commerce & UI/UX Features (Milestones 1–3)
- **Design System & Storefront UX:** Responsive forest-green visual system built on React 19, Vite 7, and Bootstrap 5 across desktop, tablet, and mobile viewports with fallback asset handling and route-level lazy loading (`React.lazy` + manual vendor chunks).
- **Geospatial Shop Discovery:** Corrected GeoJSON `[longitude, latitude]` mapping (`shop.address.location.coordinates`), Leaflet + OpenStreetMap rendering, bounds validation, clamped `[100m, 50km]` radius queries, and mobile List/Map switching.
- **Product Discovery & Ownership Detection:** Separated product categories from shop categories, fixed header readability contrast, implemented `ObjectId`/populated ownership helpers, and added accessible keyboard/Escape `ProductDetailModal`.
- **Multi-Vendor Cart & Checkout:** Persistent shop-grouped carts, saved customer address CRUD persisted as immutable order snapshots, backend integer-paise `pricingService`, parent `Checkout` + per-shop child `Order` splitting, full order status progression (`placed → processing → shipped → out-for-delivery → delivered`), and cancellation-request tracking.

### Seller Onboarding, Inventory & Administration (Milestone 4)
- **Shop Onboarding & Moderation:** Draft/pending/approved/rejected/suspended registration workflow paired with lazy-loaded `ShopLocationPicker.jsx` blocking `[0, 0]` submitted locations; seller temporary pause toggles (`isPaused`); `shopVisibility.js` blocking purchases from inactive/paused/unapproved stores while keeping historical orders readable.
- **Inventory Management & Soft Archival:** Search/filter/sort/pagination workspace distinguishing available, reserved, and fulfilled inventory; non-destructive soft archival when referenced by historical orders/checkouts.
- **Development Upload Adapter:** Magic-byte and header validation rejecting SVGs/executables/polyglots/double extensions and enforcing owner/admin asset deletion; production startup rejects `local` storage.
- **Seller Analytics & 6-Tab Admin Console:** Real backend analytics with Recharts trend charts (`grossPaid`, `refundPending`, `refunded`, `netPaid`, settlement notice) plus admin moderation for users, shops, products, payment conflicts, and `AuditLog` inspection.

### Security, Reliability & Dependency Hardening (Milestones 5–5.5)
- **Security Audit Fixes:** Eliminated post-registration role switching on `/api/auth/sync`; added `rejectNoSqlInjection` handling Express 5 bracketed operators (`category[$ne]`); enforced `ObjectId` checks, payload size bounds (`256kb`/`512kb`), request timeouts, asset URL validation, `15s` client Axios timeouts, and HTTP `429` rate limits (exempting webhooks).
- **Crash Recovery & Fenced Webhooks:** Added pre-reservation `Checkout` persistence, single-document `Product.pendingReservations` ledgers, two-phase recovery (`reconcileExpiredCheckouts`), UUID `processingToken` webhook stale-lock fencing, SHA-256 `idempotencyRequestHash` payload checks (`409` mismatch), and monotonic incremental partial-refund allocation.
- **Admin Atomicity & Migration:** Pre-write fail-closed `AuditLog` persistence, sensitive-key redaction, atomic `SystemLock` lease serialization for admin roster changes and cron reconciliation triggers, `autoIndex: false` in production, and idempotent `migrationService.js`.
- **Dependency Remediation (`npm audit --omit=dev`):** Removed unused packages (`axios`/`bcryptjs`/`jsonwebtoken` on server, `lodash` on client) and applied compatible security updates (`mongoose 9.13.6`, `multer 2.5.0`, `firebase-admin 13.10.0`, `axios 1.23.0`, `react-router-dom 7.18.8`, `vite 7.3.8`, `react 19.2.4`), eliminating all critical advisories (`Server: 39 -> 11`; `Client: 11 -> 4`).

---

## Automated Verification & Backup Summary
- **Backend Automated Tests (`server/` `npm test` on `localshop_test`):** **20/20 passed** (controlled Firebase Auth mocks + real MongoDB 7 + official Stripe SDK webhook signatures).
- **Frontend Checks (`client/`):** Utility unit tests **3/3 passed**; ESLint **0 errors, 0 warnings**; Vite production build **passed (`2,787` modules, `8.72s`)**.
- **Concurrency Checks (`localshop_test`, 5 / 10 / 20 requests):** Zero `500` errors across limited-stock checkouts (`0` oversells), duplicate `Idempotency-Key` submissions (`1` checkout/order created), concurrent webhooks, cart updates, and geo/product queries.
- **Backup & Restore Verification:** Non-destructive `mongodump`/`mongorestore` test into isolated `localshop_restore_verify` verified exact record counts (`2` users, `6` shops, `12` products) and shop-product relationships.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Automated MongoDB 7 backend test job, frontend test/lint/build job, and production audit gate failing on critical or unbudgeted high advisories.

---

## Known Limitations, Remaining Advisories & Deferred Acceptance Checks
- **External Acceptance Pending:** Live Firebase Auth browser login/signup, live Stripe Checkout + webhook CLI delivery (`STRIPE_WEBHOOK_SECRET` unset in local `.env`), live Cloudinary asset uploads (`CLOUDINARY_*` empty in local `.env`), and authenticated Seller/Admin browser walkthroughs remain pending (see [EXTERNAL_ACCEPTANCE_CHECKLIST.md](EXTERNAL_ACCEPTANCE_CHECKLIST.md)).
- **Architecture Limitations:** Standalone MongoDB lacks multi-document ACID transactions (production requires replica-set MongoDB); in-process rate limiters and `setInterval` require distributed Redis rate limiting and external cron invocation (`CRON_SECRET`) in multi-instance/serverless hosting; Stripe Connect / merchant payouts and automated `stripe.refunds.create` are deferred.
- **Remaining Security Advisories (`npm audit --omit=dev`):** `0` critical advisories on server and client; `3` high + `8` moderate on server (`cloudinary < 2.7.0` / `multer-storage-cloudinary`, `nodemailer <= 10.1.3`, transitive `uuid < 11.1.1` under `firebase-admin@13`) and `4` high on client (unused transitive `@grpc/grpc-js` under `@firebase/firestore`) remain documented in [MILESTONE_5_5_DEPENDENCY_REMEDIATION.md](MILESTONE_5_5_DEPENDENCY_REMEDIATION.md).
- **Deployment Status:** Deferred (not deployed to Vercel or production cloud hosting).
