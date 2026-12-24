# Project Interview Preparation Guide — Local Shop Marketplace

36 project-specific interview questions with answers grounded strictly in the implemented `v1.0.0-rc.1` architecture and verified behavior.

---

### Architecture, Frontend & API Design

**1. What problem motivated Local Shop Marketplace, and what makes it harder than a single-vendor store?**
Neighborhood shops want online visibility and local pickup without complex ERP tools, while customers want to buy from multiple nearby merchants in one cart. Technically, multi-vendor commerce introduces tenant isolation, per-shop order splitting, aggregate payment reconciliation (`parent Checkout` vs. `child Orders`), and limited-stock concurrency across independent merchants.

**2. Why did you split the backend into controllers, middleware, services, and models?**
Express route handlers in `server/controllers/` stay thin and HTTP-focused, `server/middleware/security.js` & `auth.js` enforce uniform cross-cutting checks (`rejectNoSqlInjection`, `protect`, `authorize`, rate limiters), and critical domain state machines live in reusable services (`checkoutService.js`, `inventoryService.js`, `pricingService.js`, `auditService.js`, `storageService.js`) so integration tests can inject failures and exercise business logic directly.

**3. How is React state divided across contexts vs. page components?**
Global cross-cutting session, cart, and wishlist states use React Context (`AuthContext.jsx`, `CartContext.jsx`, `WishlistContext.jsx`), whereas page-specific operational state (shop filters, modal visibility, seller pagination, admin confirmation dialogs) stays local to the page component (`Home.jsx`, `Dashboard.jsx`, `AdminPanel.jsx`).

**4. How did you optimize the production frontend bundle (`vite.config.js` & `App.jsx`)?**
`App.jsx` lazy-loads heavy routes (`Dashboard`, `AdminPanel`, `ShopDetails`, `Checkout`, `Orders`, `Login`, `Signup`, `Cart`, `Wishlist`) via `React.lazy` and `Suspense`. `vite.config.js` defines manual vendor chunks (`react-vendor`, `firebase-vendor`, `charts-vendor` for Recharts/D3, `map-vendor` for Leaflet) so public homepage visitors do not download admin tables or dashboard charts upfront.

**5. Why does `App.jsx` have both `SmartHome` and `/marketplace`?**
Logged-in `shop-owner` or `admin` users hitting `/` are routed cleanly to `/dashboard` or `/admin` by `SmartHome`, keeping seller/admin tools separate from the public shopping feed, while `/marketplace` explicitly renders `Home.jsx`.

**6. How did you prevent a race condition between Firebase `onAuthStateChanged` and `/api/auth/sync` on signup?**
Previously, `createUserWithEmailAndPassword` triggered `onAuthStateChanged`, which called `syncWithBackend(user)` without a role while `Signup.jsx` simultaneously called `syncWithBackend(user, role, name)`. In `AuthContext.jsx`, `signup()` sets `suppressAutoSyncRef.current = true` until `syncWithBackend(user, role, name)` completes, eliminating race conditions cleanly so `authController.js` can forbid *any* post-creation role switching without needing a time-based grace window.

**7. How do `protect` and `authorize` in `server/middleware/auth.js` work together?**
`protect` extracts the `Bearer` header, calls `admin.auth().verifyIdToken(token)`, loads the corresponding `User` document via `firebaseId`, rejects `status === 'suspended'` (`403` except read-only `GET /api/orders/my*`), and attaches `req.user`. `authorize(...roles)` then verifies `roles.includes(req.user.role)` and returns `403` otherwise.

**8. How is multi-tenant isolation enforced for shop owners?**
Every seller mutation and private read (`PUT /api/shops/:id`, `POST /api/products`, `PUT /api/products/:id`, `GET /api/orders/shop/:shopId`, `GET /api/shops/analytics/summary`, `DELETE /api/upload/local/:ownerId/:filename`) fetches the resource from MongoDB and verifies `shop.owner.toString() === req.user._id.toString()` (or explicit `ownerId` ownership for uploads) rather than relying on frontend UI hiding.

---

### MongoDB Schema, Geospatial Queries & Migrations

**9. What coordinate order does MongoDB GeoJSON require, and how did you fix the map bug?**
MongoDB `2dsphere` GeoJSON indexes require `[longitude, latitude]`, whereas Leaflet expects `[latitude, longitude]`. Initially `ShopMap.jsx` read `shop.location` and passed GeoJSON coordinates unswapped, while shop onboarding defaulted new shops to `[0, 0]`. We normalized `shop.address.location.coordinates` in `parseGeoCoords` (`[lng, lat] -> [lat, lng]` for Leaflet), added `ShopLocationPicker.jsx` with click/drag pin placement, and rejected `[0, 0]` on submitted shop applications.

**10. How did you protect geospatial search (`GET /api/shops`) from abuse?**
`getShops` validates finite numeric bounds (`lat` in `[-90, 90]`, `lng` in `[-180, 180]`), clamps `radius` between `100` and `50,000` meters, applies `PUBLIC_SHOP_FILTER` (`isActive != false`, `isPaused != true`, `registrationStatus: 'approved'`), caps results at `100`, and applies `geoLimiter` (`90/min`).

**11. What indexes exist on `Product`, `Order`, `Checkout`, `WebhookEvent`, and `AuditLog`?**
`Shop` has `2dsphere` (`address.location`) and `{ owner: 1, registrationStatus: 1 }`; `Product` has `{ isActive: 1, category: 1, price: 1 }`, `{ shop: 1, isActive: 1 }`, and `{ 'pendingReservations.checkoutId': 1 }`; `Checkout` has unique `checkoutId` and partial unique `{ user: 1, idempotencyKey: 1 }`; `Order` has `{ user: 1, createdAt: -1 }`, `{ shop: 1, createdAt: -1 }`, and `paymentId`; `WebhookEvent` has unique `eventId` and `{ status: 1, processingStartedAt: 1 }`; `AuditLog` has descending `createdAt` indexes.

**12. Why don't Mongoose schema defaults fix legacy MongoDB documents during filtered queries?**
Mongoose applies `default` values in Node when constructing new models or hydrating returned documents—it does **not** rewrite stored BSON in MongoDB. If a legacy `Shop` document lacks `registrationStatus`, querying `{ registrationStatus: 'approved' }` misses it completely. We solved this two ways: backward-compatible `$or` / `$ne` runtime filters (`PUBLIC_SHOP_FILTER`) and an idempotent backfill script (`server/services/migrationService.js`).

**13. Why is `autoIndex` disabled when `NODE_ENV === 'production'` in `server/config/db.js`?**
Building indexes automatically on cold starts adds startup latency and table-scan overhead in production/serverless environments. Instead, indexes are synced explicitly via `migrationService.js` during deployment preparation.

---

### Cart Concurrency, Pricing & Multi-Vendor Checkout

**14. How does `cartController.js` prevent duplicate cart items and stock overflow under concurrent `POST /api/cart` requests?**
It uses conditional single-document MongoDB updates: first attempting an atomic `$inc` with `$elemMatch: { product, quantity: { $lte: stock - qty } }`; if absent, inserting only when `'items.product': { $ne: product._id }`; and retrying the bounded `$inc` once if another request inserted concurrently—rejecting overflows cleanly with `409`.

**15. Why doesn't adding to cart decrement `Product.stock`?**
Carts are abandoned frequently; reserving inventory on cart additions would let unauthenticated or idle shoppers lock out stock indefinitely. Instead, `formatCartResponse` explicitly communicates that stock is revalidated and reserved only when checkout begins.

**16. How does `pricingService.js` avoid floating-point rounding bugs and client tampering?**
Catalog rupee prices are converted to integer minor units (`toPaise = Math.round(price * 100)`) on the server using persisted `Product.price` values. Client-supplied totals, item prices, or temporary tax estimates are ignored completely; totals are persisted as `pricingSnapshot` on the parent `Checkout`.

**17. How do you model a single customer purchase across multiple shops?**
A parent `Checkout` record owns the aggregate Stripe Checkout Session, `totalAmountPaise`, `pricingSnapshot`, `shippingAddressSnapshot`, and `reservedItems`. One independent child `Order` is created per participating `Shop` referencing `checkout._id`, with `sum(order.totalAmountPaise) === checkout.totalAmountPaise`. Sellers query only their own shop's child orders.

**18. Why store `shippingAddressSnapshot` directly inside `Checkout` and `Order` instead of only referencing `Address._id`?**
If a customer edits or deletes a saved address later, historical orders and delivery records must preserve the exact recipient name, contact number, and destination shipped at checkout time.

**19. How does checkout idempotency work (`Idempotency-Key` + `idempotencyRequestHash`)?**
The unique partial index `{ user: 1, idempotencyKey: 1 }` scopes keys strictly per customer. We persist a SHA-256 hash (`idempotencyRequestHash`) of canonical sorted items and the normalized shipping address. Exact retries return `200 reused: true` (including simultaneous E11000 races), whereas reusing a key with a modified cart or address returns `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.

---

### Inventory Reservations, Crash Recovery & Distributed Locks

**20. Why can't you use MongoDB multi-document transactions locally?**
`localshop-mongo-dev` runs MongoDB 7 in standalone mode, which has no replica set oplog. Multi-document transactions throw errors on standalone servers, so relying on them would give a false sense of security without replica-set infrastructure.

**21. How did you make multi-item stock reservation crash-safe on standalone MongoDB?**
`checkoutService.js` persists `Checkout` in `reservationStatus: 'reserving'` *before* decrementing any product. `reserveItemsAtomically` sorts products deterministically to avoid deadlocks and runs conditional `Product.findOneAndUpdate({ stock: { $gte: qty }, 'pendingReservations.checkoutId': { $ne: checkoutId } }, { $inc: { stock: -qty, reservedStock: qty }, $push: { pendingReservations: { checkoutId, quantity } } })`. Storing `pendingReservations` atomically on `Product` ensures crashes between items are deterministically recoverable without guessing from raw stock counts.

**22. What happens if the process crashes midway through releasing or committing a multi-item checkout?**
`Checkout` uses explicit intermediate states (`releasing` and `committing`). On recovery (`reconcileExpiredCheckouts`), `releaseReservedItems` and `commitReservedItems` filter by `'pendingReservations.checkoutId': checkoutId`. Already-processed products no longer match that ledger entry, so retrying is 100% idempotent and never double-releases stock or drives `reservedStock` below `0`.

**23. What if a customer pays on Stripe after the 15-minute reservation TTL expired?**
When `checkout.session.completed` arrives and `reservationStatus` is already `'expired'`, `handleStripePaymentSuccess` tries `reserveItemsAtomically` once to re-secure inventory. If stock is now exhausted, it **does not oversell**—it marks `Checkout` as `'conflict_refund_required'` and child orders as `'refund_pending'` / `'cancelled'` for operator review.

---

### Stripe Webhooks, Partial Refunds & Auditing

**24. How are Stripe webhook signatures verified cleanly alongside Express 5 JSON parsing?**
`app.post('/api/orders/webhook', express.raw({ type: 'application/json', limit: '512kb' }), handleStripeWebhook)` is mounted in `server/index.js` *before* `app.use(express.json())` and outside all rate limiters so Stripe's exact raw byte payload passes cleanly to `stripe.webhooks.constructEvent`.

**25. What bug did recording `WebhookEvent.eventId` immediately cause, and how did you fix it?**
Simply catching MongoDB `11000` on `eventId` and returning `200 duplicate: true` caused failed or crashed webhooks to be permanently skipped on Stripe retries. We added lifecycle states (`received`, `processing`, `processed`, `ignored`, `failed`), `attemptCount`, stale-lock timeout takeover (`processingStartedAt <= cutoff`), and a UUID fencing `processingToken` verified on final `findOneAndUpdate` so resumed stale workers cannot overwrite reclaiming workers.

**26. How do partial refunds reconcile across multi-shop checkouts without double-counting?**
`handleStripeRefund` uses integer paise, deduplicates by `refundId` / `eventId` in `Checkout.refundRecords`, rejects cumulative refunds exceeding `totalAmountPaise` (`refund_exceeds_payment`), sets `partially_refunded` when `0 < refundedAmountPaise < totalAmountPaise`, and allocates only the new `deltaRecordedPaise` monotonically atop each child order's `refundedAmountPaise`.

**27. Why don't paid post-checkout refunds automatically add units back into `Product.stock`?**
Unlike unpaid reservation cancellations, a paid order may already be packed, shipped, or returned damaged. Automatically restocking on refund webhooks could expose unsellable inventory for repurchase.

**28. How do you ensure failed critical `AuditLog` writes don't leave phantom admin mutations committed?**
In `adminController.js`, critical `AuditLog` documents (user suspension/role change/deletion, shop approval/rejection/suspension, product moderation) are persisted *before* saving the mutated entity (with sensitive keys redacted by `sanitizeAuditChanges`). If `AuditLog.create` throws, the request aborts with HTTP `500` and the target document remains unchanged.

**29. How do you prevent two concurrent requests from suspending the last two administrators simultaneously?**
`SystemLock.js` (`acquireSystemLock('admin_roster_mutation', 10000)`) provides an exclusive lease lock in MongoDB with TTL expiry around admin role/status changes, serializing concurrent roster updates so at least one active administrator always remains.

---

### Security Hardening, Uploads, Testing & Deployment

**30. How did Express 5 affect NoSQL injection defense?**
Express 5 uses the `simple` query parser by default, turning `?category[$ne]=Groceries` into flat key `'category[$ne]'` instead of `{ category: { $ne: ... } }`. `rejectNoSqlInjection` checks keys recursively for `$` prefixes, `.`, `[$` bracketed operators, and prototype pollution keys (`__proto__`, `constructor`, `prototype`), rejecting them with HTTP `400`.

**31. What checks does the local upload adapter run, and what is its limitation?**
`storageService.js` enforces 5 MB / 5 files via Multer memory storage, checks original filename extensions and rejects double extensions (`shell.php.png`), detects JPEG/PNG/GIF/WebP magic bytes + header structures (`IHDR`, `VP8`, GIF dimensions), scans for polyglot markers (`<svg`, `<script`, `<?php`, `MZ`, `ELF`, `#!`), writes UUID filenames outside Git (`os.tmpdir()`), sets `X-Content-Type-Options: nosniff`, and is blocked if `NODE_ENV=production`. Limitation: header checks mitigate spoofing but do not re-encode pixel buffers, and `os.tmpdir()` is dev-only.

**32. How do automated tests stay isolated from live external accounts and `localshop_dev`?**
All 20 integration tests target `localshop_test`, stub `admin.auth().verifyIdToken` with deterministic role tokens, sign authentic Stripe webhook payloads with `stripe.webhooks.generateTestHeaderString`, and assert safety guards (`assertSafeDatabaseUri`, `assertSafeAuthConfig`, `assertSafeStorageConfig`, `assertSafeSchedulerConfig`).

**33. What did your controlled concurrency benchmark measure?**
Testing 5, 10, and 20 simultaneous requests against `localshop_test` showed `0` HTTP `500` responses: 20 buyers racing for `stock=5` produced `5` checkouts (`201`) and `15` clean rejections (`409`) with `oversold: false`; 20 duplicate requests with the same `Idempotency-Key` produced `1` checkout and `1` order; 20 concurrent duplicate webhooks produced `1` `200`, `19` `409 retryable: true`, and `1` `WebhookEvent`.

**34. How did you verify database backups non-destructively?**
Using `mongodump` and `mongorestore` inside `localshop-mongo-dev`, we dumped `localshop_dev`, restored into a separate temporary database (`localshop_restore_verify`), verified matching collection counts (`2` users, `6` shops, `12` products) and foreign-key integrity, and dropped the temporary database without touching `localshop_dev`.

**35. Why didn't Milestone 5.5 upgrade remaining high advisories in `cloudinary`, `nodemailer`, and `firebase`?**
Those remaining findings (`cloudinary@1.41.3`, `nodemailer@8.0.11`, transitive `uuid` in `firebase-admin@13`, transitive unused `@grpc/grpc-js` inside `@firebase/firestore` on the client) require semver-major library migrations (`cloudinary@^2.7.0` incompatible with `multer-storage-cloudinary`, `nodemailer@^11.1.0`, `firebase-admin@^14.7.0` requiring Node `>=22`, `firebase@^13.5.1`). Compatible upgrades plus removing unused `axios`/`bcryptjs`/`jsonwebtoken`/`lodash` eliminated all 8 critical advisories (`0` criticals remain) without unverified breaking migrations.

**36. Why is background `setInterval` insufficient in serverless production environments?**
Vercel Functions and serverless runtimes freeze after sending HTTP responses, so `setInterval(reconcileExpiredCheckouts, 60000)` never fires reliably. Instead, production deployments must configure an external scheduler (such as Vercel Cron) to invoke `POST /api/internal/reconcile-checkouts` with a mandatory `CRON_SECRET` header (`timingSafeEqual` + `SystemLock`).
