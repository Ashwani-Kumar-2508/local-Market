# Local Shop Marketplace — Security & Reliability Report (Milestone 5)

## 1. Confirmed Security Audit Findings & Fixes

| # | Severity | Finding (Confirmed in Code) | Remediation Implemented | Verified In |
|---|---|---|---|---|
| 1 | High | `POST /api/auth/sync` allowed post-creation role switching (`shop-owner`) within 60s and allowed suspended accounts to invoke sync updates. | [authController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/authController.js) & [AuthContext.jsx](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/client/src/context/AuthContext.jsx) coordinate initial registration cleanly so `onAuthStateChanged` skips racing during signup; backend rejects suspended accounts (`403`) and forbids any role switching after user creation (`403`) with zero elapsed-time window. | `milestone3.test.js` #1, `milestone5.test.js` #1, #9 |
| 2 | High | NoSQL operator injection possible in query/body parameters (e.g. `GET /api/products/search?category[$ne]=Groceries`, `POST /api/cart` with `{ $ne: null }`). Notice Express 5's `simple` query parser surfaces bracketed keys (`category[$ne]`) rather than nested objects. | Added `rejectNoSqlInjection` in [security.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/middleware/security.js) rejecting keys starting with `$`, containing `.`, containing `[$`, or prototype pollution keys (`__proto__`, `constructor`, `prototype`) with HTTP `400`. | `milestone5.test.js` #1 |
| 3 | Medium | Unvalidated `ObjectId` params in [reviewController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/reviewController.js) (`orderId`, `shopId`) and [wishlistController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/wishlistController.js) (`productId`) caused CastError HTTP `500` responses; `addReview` trusted client-supplied `shopId`. | Added `mongoose.Types.ObjectId.isValid` checks (`400`), validated rating `[1..5]` and bounded comment `[2..1000]` chars, forced `shop` derivation from verified `order.shop`, and verified active product existence in wishlist. | `milestone5.test.js` #1 |
| 4 | Medium | Global error handler converted malformed JSON (`SyntaxError`) and oversized payloads into HTTP `500` instead of `400`/`413`. | Updated [index.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/index.js) with explicit payload limits (`256kb` JSON/urlencoded, `512kb` raw webhook), `400 MALFORMED_JSON`, `413 PAYLOAD_TOO_LARGE`, 30s request timeout (`REQUEST_TIMEOUT_MS`), and production stack suppression. | `milestone5.test.js` #1 |
| 5 | Medium | Missing image URL scheme validation on shop/product writes allowed `javascript:` or unsafe URI strings to be stored. | Added `isSafeAssetUrl` validation (`http(s)://`, `/demo/`, `/api/upload/local/`) across [shopController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/shopController.js) and [productController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/productController.js). | `milestone5.test.js` #1 |
| 6 | Medium | Missing rate limiting, unbounded catalog/geo search queries, and unbounded `search` regex lengths. | Added endpoint-specific limiters (`authSyncLimiter`, `checkoutLimiter`, `searchLimiter`, `geoLimiter`, `uploadLimiter`, `adminMutationLimiter`, `analyticsLimiter`), exempted `/api/orders/webhook`, clamped geospatial radius `[100..50000]m` + lat/lng bounds, capped query limits (`<= 100`), and trimmed `search` strings (`<= 100`). | `milestone5.test.js` #2 |
| 7 | Medium | `orderController.js` logged `previousStatus` after overwriting `order.orderStatus`, critical `AuditLog` writes ran after entity saves (allowing phantom mutations if audit store failed), and mutual admin suspension lacked locking. | Fixed `previousStatus` capture; moved critical `AuditLog` writes *before* entity saves (marking `outcome: 'failure'` on save failure); redacted sensitive fields; serialized admin roster mutations & scheduled reconciliation via atomic MongoDB [SystemLock.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/SystemLock.js). | `milestone5.test.js` #7, #9 |
| 8 | High | Concurrent duplicate `POST /api/orders/create-checkout-session` with identical `Idempotency-Key` hit E11000 (`500`) after stock reservation churn, and reused keys did not validate payload consistency. | Persisted `Checkout` + `idempotencyRequestHash` (SHA-256 of canonical cart & address) before reservation; handled `11000` concurrency cleanly (`200 reused: true`); rejected payload mismatches with `409 IDEMPOTENCY_PAYLOAD_MISMATCH`. | Concurrency benchmark (`20x` -> `1x 201`, `19x 200`), `milestone5.test.js` #9 |

### Theoretical / Scope-Bounded Security Notes
- **XSS / HTML Rendering:** Scan of `client/src` confirmed zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, or `document.write`.
- **CSRF / Token Handling:** API uses stateless `Authorization: Bearer <Firebase ID Token>` headers verified server-side by `firebase-admin` (no cookie-based session auth).
- **Rate Limiter Deployment Constraint:** Built-in rate limiting in [security.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/middleware/security.js) uses per-process in-memory `Map` stores (bounded to 10,000 keys per limiter). In horizontally scaled containers or Vercel serverless functions, counters are per-instance and reset on cold starts; Redis or edge rate limiting is recommended before production multi-instance scaling.
- **Audit Log Immutability Constraint:** Application-level audit controls prevent ordinary customers/sellers and admin HTTP routes from editing/deleting `AuditLog` entries, which does not protect against privileged direct MongoDB database administrator writes.

---

## 2. Inventory Crash Recovery Architecture & Constraints

### Standalone MongoDB Guarantees vs. Replica Set Boundaries
- The local container (`localshop-mongo-dev`, MongoDB 7) runs in standalone mode and **does not support multi-document ACID transactions**.
- Therefore, [inventoryService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/inventoryService.js) and [checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js) strengthen the compensating workflow using:
  1. **Pre-Reservation Checkout Persistence:** `Checkout` is created (`reservationStatus: 'reserving'`, `operationStage: 'reserving_stock'`) *before* any `Product.stock` document is decremented.
  2. **Per-Document Reservation Ledger (`Product.pendingReservations`):** Every conditional `Product.findOneAndUpdate({ stock: { $gte: qty }, 'pendingReservations.checkoutId': { $ne: checkoutId } }, ...)` atomically decrements `stock`, increments `reservedStock`, and pushes `{ checkoutId, quantity }` in a single atomic document write.
  3. **Two-Phase State Transitions:** Releases transition `reserved -> releasing -> released/expired` (`failReleaseAfterCount` crash recovery safe); payment commits transition `reserved -> committing -> committed` (`failCommitAfterCount` crash recovery safe).
  4. **Deterministic Reconciliation (`reconcileExpiredCheckouts`):** Recovers stale `'reserving'`, interrupted `'releasing'`, interrupted `'committing'`, and TTL-expired `'reserved'` checkouts idempotently without guessing from raw stock counts and without ever driving `stock` or `reservedStock` negative.
  5. **Replica Set Recommendation:** Full cross-collection single-transaction commit guarantees across `Product`, `Checkout`, `Order`, and `Cart` require deploying MongoDB as a replica set (or MongoDB Atlas cluster, which provides replica-set transactions by default).

---

## 3. Webhook Processing Lifecycle & Partial Refund Integrity

- **Webhook Retry Lifecycle ([WebhookEvent.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/models/WebhookEvent.js), [orderController.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/controllers/orderController.js)):**
  - Events track `received` → `processing` → `processed` / `ignored` / `failed` with `attemptCount`, `processingStartedAt`, monotonic fencing `processingToken`, and `lastError`.
  - Failed events and stale `'processing'` locks (older than `WEBHOOK_PROCESSING_STALE_MS`, default 60s) are atomically reclaimed (`findOneAndUpdate`) with a fresh `processingToken`; finalization requires matching `{ _id, processingToken }` so resumed stale workers cannot overwrite newer workers.
  - Concurrent duplicate deliveries for an actively in-flight event receive HTTP `409 retryable: true` instead of premature `200`, while already `'processed'` duplicates return `200 { duplicate: true }`.
  - Stripe signature verification (`stripe.webhooks.constructEvent`) uses the raw `application/json` request buffer and is explicitly exempt from rate limiting.
- **Partial & Full Refund Reconciliation ([checkoutService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/checkoutService.js)):**
  - Integer paise math (`totalAmountPaise`, `refundedAmountPaise`) deduplicated by Stripe `refundId`/`eventId` in `Checkout.refundRecords`.
  - Sequential partial refunds allocate strictly `deltaRecordedPaise` monotonically across child shop orders (prioritizing `refund_pending`/`cancelled` orders first without shifting previously recorded shop totals), keeping `sum(order.refundedAmountPaise) === checkout.refundedAmountPaise`.
  - Cumulative refunds exceeding `totalAmountPaise` return `refund_exceeds_payment` cleanly.
  - Seller analytics (`GET /api/shops/analytics/summary`) calculate `grossPaidOrderValuePaise`, `refundPendingValuePaise`, `refundedValuePaise` (accounting for partial refunds), and `netPaidOrderValuePaise`.
  - Paid post-checkout refunds preserve catalog `stock` rather than auto-restocking potentially shipped items without merchant inspection.

> **Standalone Consistency Constraint:** Pre-write audit logging and `SystemLock` lease locks narrow race windows on standalone MongoDB without multi-document ACID transactions; full multi-document atomicity requires replica-set MongoDB (or Atlas).

---

## 4. Upload Security Boundaries

- [storageService.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/services/storageService.js) & [uploadRoutes.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/routes/uploadRoutes.js) enforce:
  - 5 MB per-file and 5-files-per-request `multer` limits + per-user `uploadLimiter` (`429`).
  - Binary magic bytes + structural header validation (JPEG `FFD8FF`, PNG `IHDR`, GIF dimensions > 0, WebP `VP8`), rejecting `<svg`, `<script`, `<?php`, `<!doctype`, `<html`, `MZ` PE executables, `#!` shebangs, ELF headers, double extensions (`shell.php.png`), and extension/signature mismatches (`spoof.jpg`).
  - **Scope Note:** Magic-byte + header inspection mitigates trivial polyglots and spoofing but does not re-encode/sanitize pixel payloads.
  - Safe UUID filenames written to `os.tmpdir()/localshop-dev-uploads/<ownerId>/` (development-only storage; subject to OS temp cleanup and non-persistent across serverless/ephemeral hosts).
  - Path traversal protection (`SAFE_ID_REGEX`, `SAFE_FILENAME_REGEX`, `path.resolve` prefix check), owner/admin deletion checks (`403`), and `X-Content-Type-Options: nosniff`.
  - Startup guard `assertSafeStorageConfig()` throws if `NODE_ENV === 'production'` and `UPLOAD_STORAGE_PROVIDER === 'local'`.

---

## 5. Production Readiness & Serverless Reconciliation Constraints

- **Database Connection & Indexes:** [db.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/config/db.js) caches the Mongoose connection promise for warm serverless reuse, keeps `assertSafeDatabaseUri` active in development, and sets `autoIndex: process.env.NODE_ENV !== 'production'` so production/serverless cold starts never trigger background index builds (`migrationService.js` runs out-of-band).
- **Graceful Shutdown & Timeouts:** [index.js](file:///C:/Users/ashwa/Desktop/Project/CapstoneProject/server/index.js) stops accepting connections, clears the reconciliation interval, and closes Mongoose cleanly on `SIGINT`/`SIGTERM` in persistent process mode; enforces 30s request timeouts and `assertSafeSchedulerConfig()` (mandatory `CRON_SECRET >= 16` chars in production).
- **Background Reconciliation in Serverless:** The 60-second `setInterval(reconcileExpiredCheckouts, 60000)` does **not** run reliably in Vercel/AWS Lambda serverless functions because processes freeze between requests. Configure an external scheduler calling `POST /api/internal/reconcile-checkouts` with header `x-cron-secret: <CRON_SECRET>` (timing-safe checked, single-flight locked with `SystemLock`, returning only `{ ok, skippedIfRunning, reconciledCount, timestamp }` with zero private checkout exposure).

## 6. External Verification & Scope Clarifications

- **Firebase Authentication:** Automated tests verify middleware with controlled `verifyIdToken` mocks; live Firebase Auth browser acceptance remains pending isolated external credentials.
- **Stripe Payments & Payouts:** Webhook signatures are verified in automated tests via official `stripe.webhooks.generateTestHeaderString` and `constructEvent`; live external Checkout / webhook delivery remains pending, and merchant payout settlement / Stripe Connect is not implemented.
- **Cloudinary & Authenticated Browser Checks:** Cloudinary uploads remain unverified pending test credentials; authenticated customer, seller, and administrator browser walkthroughs remain pending isolated test auth provisioning.
- **Audits vs. Complete Security:** Zero critical findings in `npm audit` does not imply complete security (`3` high / `8` moderate on server and `4` high unused Firestore transitive findings on client remain documented for major upgrades).
