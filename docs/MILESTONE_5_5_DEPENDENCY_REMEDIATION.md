# Local Shop Marketplace — Milestone 5.5 Dependency Remediation & Final Security Verification

## 1. Before-and-After Vulnerability Summary (`npm audit --omit=dev`)

| Scope | Before (Baseline M5) | After (M5.5 Compatible Remediation) | Reduction |
|---|---|---|---|
| **Server (`server/`)** | **39** (`6` critical, `15` high, `17` moderate, `1` low) | **11** (`0` critical, `3` high, `8` moderate, `0` low) | **-28 vulnerabilities** (All 6 critical, 12 high, 9 moderate, 1 low resolved) |
| **Client (`client/`, prod & full)** | **11** (`2` critical, `7` high, `2` moderate, `0` low) | **4** (`0` critical, `4` high, `0` moderate, `0` low) | **-7 vulnerabilities** (All 2 critical, 3 high, 2 moderate resolved; `0` dev/build vulnerabilities) |

> **Honest Scope Note:** Zero reported criticals in `npm audit` does not imply the absence of undiscovered software bugs or unconfigured external service risks.

---

## 2. Packages Removed, Upgraded & Compatibility Decisions

### Unused Direct Dependencies Removed
- **`server/package.json`:** Removed unused `axios` (`1.13.6`), `bcryptjs`, and `jsonwebtoken` (verified `0` imports across `server/` application source outside `node_modules`).
- **`client/package.json`:** Removed unused `lodash` (`4.17.23`, `0` imports across `client/src` and `client/tests`).

### Compatible Security Upgrades Applied (Without `--force`)
- **Server (`server/`):**
  - `mongoose`: `9.2.4` → **`9.13.6`** (resolved `mongodb` critical/high/moderate & `bson` advisories)
  - `multer`: `2.1.1` → **`2.5.0`** (resolved high/moderate/low multipart DoS advisories)
  - `firebase-admin`: `13.7.0` → **`13.10.0`**
  - `morgan`: `1.10.1` → **`1.12.1`**
  - `nodemailer`: `8.0.2` → **`8.0.11`**
  - Transitive Express/network patches updated cleanly in `package-lock.json`: `body-parser` `2.2.2 → 2.4.0`, `qs` `6.15.0 → 6.17.2`, `path-to-regexp` `8.3.0 → 8.4.2`, `proxy-addr` `2.0.7 → 2.0.8`, `websocket-driver` `0.7.4 → 0.8.3`, `@fastify/busboy` `3.2.0 → 3.2.7`, `protobufjs` `7.5.4 → 7.6.6`, `@grpc/grpc-js` `1.14.3 → 1.14.7`, `fast-xml-parser` `5.4.2 → 5.12.2`, `fast-xml-builder` `1.0.0 → 1.3.4`, `follow-redirects` `1.15.11 → 1.16.3`, plus pruned obsolete transitive packages (`rimraf`, `glob`, `cross-spawn`, `node-forge`, `brace-expansion`).
- **Client (`client/`):**
  - `axios`: `1.13.6` → **`1.23.0`**
  - `react-router-dom`: `7.13.1` → **`7.18.8`** (updates `react-router` past all XSS/open-redirect/DoS advisories)
  - `react` / `react-dom`: `19.2.0` → **`19.2.4`**
  - `vite`: `7.3.1` → **`7.3.8`** (resolving dev/build `vite` advisories)
  - Transitive updates cleanly resolved `es-toolkit`, `protobufjs`, `websocket-driver`, `follow-redirects`, `form-data`, `semver`, `source-map-js`, and `zod`.

### Deliberate Non-Upgrades (Semver-Major / Compatibility Preserved)
- `cloudinary` (`1.41.3`), `multer-storage-cloudinary` (`4.0.0`), `nodemailer` (`8.0.11`), `firebase-admin` (`13.10.0`), and `firebase` (`12.10.0`) were intentionally kept within their current major lines rather than forcing semver-major migrations (`cloudinary@2.x`, `nodemailer@11.x`, `firebase-admin@14.7.0` requiring Node `>=22`, `firebase@13.5.1`). Detailed risk analysis is listed in Section 4 below.

---

## 3. Targeted Final Security Hardening (Milestone 5.5)

1. **Eliminated Elapsed-Time Registration Boundary ([authController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/authController.js), [AuthContext.jsx](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/client/src/context/AuthContext.jsx)):** Removed the 60-second role-switch window. Client `signup()` suppresses premature `onAuthStateChanged` auto-sync until `Signup.jsx` completes its authoritative `POST /api/auth/sync` registration request, and backend rejects any post-creation role change (`403`) regardless of elapsed time.
2. **Checkout Idempotency Payload Binding ([Checkout.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/Checkout.js), [checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js)):** Persists SHA-256 `idempotencyRequestHash` of canonical cart items + normalized shipping address; reusing an `Idempotency-Key` with a different cart or address now rejects cleanly with `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.
3. **Webhook Stale-Lock Fencing ([WebhookEvent.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/WebhookEvent.js), [orderController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/orderController.js)):** Added monotonic UUID `processingToken` checks on every webhook completion/failure write so a stalled worker resuming late cannot overwrite a reclaiming worker's state.
4. **Monotonic Partial Refund Allocation ([checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js)):** Fixed sequential partial refunds to allocate only incremental `deltaRecordedPaise` atop each child order's existing `refundedAmountPaise`, ensuring `sum(order.refundedAmountPaise) === checkout.refundedAmountPaise` without shifting earlier shop allocations.
5. **Pre-Write Critical Audit Persistence & Concurrent Last-Admin Lock ([adminController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/adminController.js), [SystemLock.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/SystemLock.js)):** Writes critical `AuditLog` entries *before* entity mutations (fixing phantom mutations if audit persistence fails; marking `outcome: 'failure'` if entity save fails) and serializes admin demotion/suspension/deletion via atomic MongoDB `SystemLock('admin_roster_mutation')`.
6. **Production Scheduler & Startup Index Safety ([index.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/index.js), [db.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/config/db.js)):** Enforced `assertSafeSchedulerConfig()` (`CRON_SECRET >= 16` chars in production), single-flight `SystemLock('cron_reconcile_checkouts')` on `/api/internal/reconcile-checkouts` returning zero private checkout fields, and disabled runtime `autoIndex` in production (`NODE_ENV === 'production'`).

---

## 4. Remaining Dependency Vulnerabilities (Full Disclosure)

| Package | Severity | Direct / Chain | Advisory ID(s) | Reason Blocked | Runtime Exposure | Current Mitigation | Required Future Upgrade |
|---|---|---|---|---|---|---|---|
| `cloudinary` (`<2.7.0`) via `multer-storage-cloudinary` (`>=3.0.0`) | High | Direct (`cloudinary@1.41.3`, `multer-storage-cloudinary@4.0.0`) | `GHSA-g4mf-96x5-5m2c` | `multer-storage-cloudinary` requires `cloudinary@^1.21.0`; `cloudinary@2.12.0` is semver-major and live Cloudinary creds are unset so uploads cannot be live-tested. | **None currently** (`CLOUDINARY_*` env vars are empty; dev uses `local` magic-byte adapter). | `local` adapter active in dev; production startup blocks misconfigured providers. | Remove `multer-storage-cloudinary`, upgrade `cloudinary@>=2.7.0`, and use `cloudinary.uploader.upload_stream` post buffer validation once test creds are available. |
| `nodemailer` (`<=10.1.3`) | High | Direct (`nodemailer@8.0.11`) | `GHSA-p6gq-j5cr-w38f`, `GHSA-2x7j-588g-ccc2`, `GHSA-v53p-9fqp-m79j` (+12 moderate advisories) | Patched only in semver-major `nodemailer@11.1.0` (3 major versions ahead). | **Low** (used in `sendEmail.js` only for server-generated order notifications to stored user emails; no raw user HTML/file paths passed). | Strict server-generated HTML templates, `EMAIL_USER` optional in dev (`ethereal`). | Upgrade to `nodemailer@^11.1.0` and verify SMTP test mail delivery in staging. |
| `uuid` (`<11.1.1`) via `firebase-admin` / `gaxios` / `google-gax` / `teeny-request` / `retry-request` / `@google-cloud/firestore` / `@google-cloud/storage` | Moderate (x8 nodes in single tree) | Transitive under `firebase-admin@13.10.0` | `GHSA-w5hq-g745-h8pq` | Requires semver-major `firebase-admin@14.7.0` (`engines: node >= 22`). | **Negligible** (server only calls `admin.auth().verifyIdToken`; buffer-mode `uuid.v3/v5/v6` is unused). | Standard `firebase-admin` ID token verification only. | Upgrade `firebase-admin@^14.7.0` when targeting Node 22+ runtime. |
| `@grpc/grpc-js` (`<=1.13.5`) via `@firebase/firestore` / `@firebase/firestore-compat` under `firebase` (`12.10.0`) | High (x4 nodes in single tree) | Transitive under `firebase@12.10.0` (client) | `GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4` | Patched only in semver-major `firebase@13.5.1`. | **None** (`client/` imports `firebase/app` and `firebase/auth` only; Firestore is never imported or bundled — verify with `vite build`). | Unused tree-shaken Firestore module; auth uses REST/Identity Toolkit. | Upgrade `firebase@^13.5.1` alongside isolated Firebase Auth acceptance testing. |

---

## 5. Verification Results After Final Remediation

- **Backend Automated Suite (`server/` `npm test` against `localshop_test`):** **20/20 passed (`exit 0`, 0 failures, `25497.34 ms`)** across [milestone3.test.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/tests/milestone3.test.js) (6 tests), [milestone4.test.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/tests/milestone4.test.js) (5 tests), and [milestone5.test.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/tests/milestone5.test.js) (9 tests including Test #9 covering all 6 M5.5 security edge fixes).
- **Frontend Unit Tests (`client/` `node --test tests/utils.test.mjs`):** **3/3 passed (`exit 0`)**.
- **Frontend ESLint (`client/` `npm run lint`):** **0 errors, 0 warnings (`exit 0`)**.
- **Production Build (`client/` `npm run build` with Vite 7.3.8):** **Passed in 8.72s** (`2,787` modules; main entry `index-BurJ9I_w.js` `207.29 kB` / `72.03 kB` gzip; lazy `Dashboard` `36.77 kB`, `AdminPanel` `20.80 kB`, `ShopLocationPicker` `3.33 kB`).
- **Concurrency Checks (`localshop_test`, 5 / 10 / 20 simultaneous requests post-upgrade):** Zero `500` errors; limited-stock checkout (`stock=5`): `5x 201` + `0/5/15x 409`, `remainingStock=0, reservedStock=5, ordersCreated=5, oversold=false` (20-req p95 `372.11 ms`); duplicate checkout (`Idempotency-Key`): `1x 201` + `4/9/19x 200`, `checkoutsCreated=1, ordersCreated=1` (20-req p95 `302.86 ms`); concurrent webhook: `1x 200` + `4/9/19x 409` (`webhookRecords=1`, `finalStock=4`, `finalReserved=0`).
- **Browser Regression (`http://localhost:5173/`, AUIT `01bed0a3-9cb9-45ec-876d-ec406b64003b`):** Desktop (`1440x900`) and Mobile (`390x844`) verified (`6` shops, `6` markers, `12` products, `Spices` -> `1` filter, `ProductDetailModal` Escape close, `Organic Roots India` storefront, `/login`, `/signup`, `/dashboard` → `/login`, mobile List/Map toggle, `0` horizontal overflow `375.2px <= 390px`, `0` console errors, `0` failed requests). Host-verified screenshot: [final_step_14.png](file:///C:/Users/ashwa/.gemini/antigravity/brain/eb7e29ac-60ad-4f9e-a373-9de3f64c38a9/browser_evidence/01bed0a3-9cb9-45ec-876d-ec406b64003b/final_step_14.png).

## 6. External Acceptance Blockers
Refer to [EXTERNAL_ACCEPTANCE_CHECKLIST.md](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/docs/EXTERNAL_ACCEPTANCE_CHECKLIST.md) for remaining external Firebase Auth, live Stripe Checkout/webhook delivery, live Cloudinary upload verification, and semver-major dependency migration tracking before production release.
