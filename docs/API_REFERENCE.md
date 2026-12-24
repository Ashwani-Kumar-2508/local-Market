# REST API Reference

Base URL (local development): `http://localhost:5000`
Protected routes require header `Authorization: Bearer <Firebase ID Token>`. Suspended accounts receive `HTTP 403` on all mutations and non-order reads.

---

## 1. Health & Internal Reconciliation

| Method | Endpoint | Auth / Role | Description & Response |
|---|---|---|---|
| `GET` | `/` | Public | Plain-text health string confirming Express process startup. |
| `GET` | `/health`, `/api/health` | Public | Returns `200 { status: "ok", database: "connected", uptime, timestamp }` or `503` if MongoDB is disconnected. |
| `POST` | `/api/internal/reconcile-checkouts` | `x-cron-secret` header (`timingSafeEqual`) | Runs single-flight `reconcileExpiredCheckouts()` via `SystemLock`. Returns `200 { ok, skippedIfRunning, reconciledCount, timestamp }`, `401` on invalid secret, `503` if `CRON_SECRET` is unset. Never exposes checkout payloads. |

---

## 2. Authentication (`/api/auth`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `POST` | `/api/auth/sync` | Valid Firebase Bearer Token (rate-limited: `40/15m`) | Creates or syncs local MongoDB `User`. On creation accepts `role` in `["customer", "shop-owner"]` (explicit `"admin"` downgraded to `"customer"`). Existing accounts receive `403` if suspended, `403` if attempting to switch `role` post-registration, and `401` on missing/invalid token. |

---

## 3. Shops & Analytics (`/api/shops`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `GET` | `/api/shops` | Public (`geoLimiter: 90/m` when `lat`/`lng` present) | Lists approved, active, unpaused shops (`limit 100`). Optional `?lat=&lng=&radius=` queries GeoJSON `[lng, lat]` (`2dsphere`), validating `lat [-90..90]`, `lng [-180..180]`, clamping `radius` to `[100..50000]m` (`400` on invalid bounds). |
| `GET` | `/api/shops/:id` | Public (Owner/Admin can preview hidden shops) | Validates ObjectId (`400`). Returns storefront details if publicly visible or owned by caller; `404` otherwise. |
| `GET` | `/api/shops/mine` | `protect` + `shop-owner` | Returns all shops owned by `req.user._id` across all `registrationStatus` states. |
| `GET` | `/api/shops/analytics/summary` | `protect` + `shop-owner` + `analyticsLimiter (50/5m)` | Optional `?shopId=&startDate=&endDate=`. Validates shop ownership (`403`). Returns backend-derived inventory counts, order totals, `grossPaidOrderValuePaise`, `refundPendingValuePaise`, `refundedValuePaise`, `netPaidOrderValuePaise`, Recharts `salesTrend`, and `bestSellingProducts`, plus settlement disclaimer. |
| `POST` | `/api/shops` | `protect` + `shop-owner` | Registers draft (`isDraft: true`) or `pending` shop. Non-draft submissions require name, desc (`>=10`), category, contact phone/email, full address, opening hours, fulfilment option, safe image URL, and non-zero valid `[longitude, latitude]` coordinates (`400`). Sellers cannot set `approved`. |
| `PUT` | `/api/shops/:id` | `protect` + `shop-owner` (owner only) | Enforces `shop.owner === req.user._id` (`403`). Supports updating info/location, toggling `isPaused` (for `approved` shops only; blocked if `suspended` `403`), or resubmitting rejected/draft shops (`pending`). |

---

## 4. Products & Inventory (`/api/products`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `GET` | `/api/products/categories` | Public | Distinct categories across active products in publicly visible shops. |
| `GET` | `/api/products/search` | Public (`searchLimiter: 120/m`) | Query: `search` (`<=100` chars), `category`, `shopCategory`, `minPrice` (`>=0`), `maxPrice` (`>=0`), `limit` (`<=100`). Rejects NoSQL keys (`400`). Filters strictly by active products in visible shops. |
| `GET` | `/api/products/recommended` | Public | Sampled up to 6 in-stock active products from visible shops. |
| `GET` | `/api/products/shop/:shopId` | Public | Active products for a visible shop (`400` invalid ObjectId; `[]` if shop hidden/suspended). |
| `GET` | `/api/products/mine` | `protect` + `shop-owner` | Owned inventory workspace supporting `shopId`, `search`, `category`, `availability` (`in-stock`/`low-stock`/`out-of-stock`/`archived`), `sort`, `page`, `limit` (`<=50`), returning summary + `availableStock`, `reservedStock`, `fulfilledUnits`. |
| `POST` | `/api/products` | `protect` + `shop-owner` (shop owner only) | Creates product; validates `price >= 0`, integer `stock >= 0`, safe `image`/`images` URLs (`400`), ownership (`403`). |
| `PUT` | `/api/products/:id` | `protect` + `shop-owner` (shop owner only) | Updates whitelisted product fields; never allows direct client overwrite of `reservedStock`. Records `product.inventory_adjusted` audit log on stock changes. |
| `PATCH` | `/api/products/:id/archive` | `protect` + `shop-owner` (owner only) | Sets `isActive: false`, `archivedAt`, `archiveReason`; preserves historical order references & reservations. |
| `PATCH` | `/api/products/:id/restore` | `protect` + `shop-owner` (owner only) | Restores archived product (`isActive: true`). |
| `DELETE` | `/api/products/:id` | `protect` + `shop-owner` (owner only) | Automatically soft-archives if referenced by any `Order`, `Checkout`, or active `reservedStock > 0`; hard-deletes only when unreferenced. |

---

## 5. Cart & Wishlist (`/api/cart`, `/api/wishlist`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `GET` | `/api/cart` | `protect` | Returns `items`, `groupedByShop`, `itemCount`, `hasUnavailableItems`, authoritative `pricing` preview, and reservation stock note. |
| `POST` | `/api/cart` | `protect` | Body: `{ productId, quantity }`. Validates ObjectId (`400`), integer `quantity >= 1` (`400`), active product & visible shop (`404`/`400`), `stock >= newTotalQty` (`409`). Uses atomic array guards against race duplicates. Never reads client price. |
| `PUT` | `/api/cart/:productId` | `protect` | Sets exact integer `quantity >= 1` validated against stock (`409`). |
| `DELETE` | `/api/cart/:productId` | `protect` | Removes one line item (`400` invalid ObjectId). |
| `DELETE` | `/api/cart` | `protect` | Empties customer's cart. |
| `GET` / `POST` / `DELETE` | `/api/wishlist` (`/api/wishlist/:productId`) | `protect` | Manages saved active products (`400` invalid ObjectId, `404` unavailable product, `limit 100`). |

---

## 6. Saved Addresses (`/api/addresses`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `GET` | `/api/addresses` | `protect` | Returns caller's saved addresses (`isDefault` sorted first). |
| `POST` | `/api/addresses` | `protect` | Validates recipient, 7–15 digit phone, address lines, city, state, postal code, country (`400`). |
| `PUT` | `/api/addresses/:id` | `protect` (owner only) | Validates ObjectId (`400`) & ownership (`403`). Historical orders retain their immutable checkout snapshot. |
| `DELETE` | `/api/addresses/:id` | `protect` (owner only) | Ownership-enforced delete (`403`). |

---

## 7. Checkout, Stripe Webhooks & Orders (`/api/orders`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `POST` | `/api/orders/quote` | `protect` + `customer` + `checkoutLimiter (30/10m)` | Reconciles expired checkouts and computes backend integer paise multi-shop quote (`409` if any cart item exceeds stock). |
| `POST` | `/api/orders/create-checkout-session` | `protect` + `customer` + `checkoutLimiter` | Supports `Idempotency-Key` header scoped to `user._id` + SHA-256 `idempotencyRequestHash` (`409` on payload mismatch, `200` on exact replay). Persists `Checkout`, atomically reserves stock (`409` on insufficient stock), creates child `Order`s, and creates Stripe test Checkout Session (`201`). |
| `POST` | `/api/orders/webhook` | Public + `Stripe-Signature` HMAC (**exempt from rate limits**) | Raw `express.raw` body (`512kb`). Uses UUID `processingToken` locking on `WebhookEvent` (`200 duplicate` if finished, `409 retryable` if active in-flight, `400` invalid signature, `500` transient error). Reconciles `checkout.session.*`, `payment_intent.*`, `charge.refunded`, `refund.created`, and `refund.updated`. |
| `GET` | `/api/orders/checkout/:checkoutId` | `protect` (owner or `admin`) | Retrieves parent checkout + populated child shop orders (`403` for unrelated users). |
| `POST` | `/api/orders/checkout/:checkoutId/cancel` | `protect` + `customer` (owner only) | Idempotently releases unpaid pending reservation once (`400` if already paid). |
| `GET` | `/api/orders/myorders` / `/mycheckouts` | `protect` | Caller's shop orders or parent checkouts (`limit 100`). |
| `GET` | `/api/orders/:id` | `protect` (customer, owning shop-owner, or admin) | Returns detailed order (`403` otherwise). |
| `POST` | `/api/orders/:id/cancel` | `protect` + `customer` (owner only) | Releases unpaid checkout or moves placed/processing paid order to `cancellation-requested` with `pending_manual_review`. |
| `GET` | `/api/orders/shop/:shopId` | `protect` + `shop-owner` (shop owner only) | Supports `search`, `paymentStatus`, `orderStatus`, `startDate`, `endDate` (`limit 100`, customer `email` omitted). |
| `PUT` | `/api/orders/:id/status` | `protect` + `shop-owner` (shop owner only) | Enforces valid transitions (`placed -> processing -> shipped -> out-for-delivery -> delivered`), blocks fulfilment while unpaid (`400`), sets `refund_pending` on merchant cancellation of paid order, and logs `order.status_updated`. |

---

## 8. Reviews & Uploads (`/api/reviews`, `/api/upload`)

| Method | Endpoint | Auth / Role | Description, Validation & Errors |
|---|---|---|---|
| `GET` | `/api/reviews/shop/:shopId` | Public | Validates `shopId` (`400`), returns up to `100` reviews and computed average. |
| `POST` | `/api/reviews` | `protect` | Requires delivered `orderId` owned by caller; derives `shop` solely from `order.shop`; enforces integer rating `1..5`, bounded comment, and 1 review per order (`400`/`403`). |
| `POST` | `/api/upload` | `protect` + `shop-owner`/`admin` + `uploadLimiter (30/15m)` | Accepts up to 5 images (`<=5 MB` each). In dev (`local`), validates binary magic bytes, headers, extensions, and polyglot signatures before writing UUID files outside Git; production rejects `local`. |
| `GET` | `/api/upload/local/:ownerId/:filename` | Public (`NODE_ENV !== 'production'`) | Strictly validates ObjectId + UUID filename regex & path containment; serves with `X-Content-Type-Options: nosniff`. |
| `DELETE` | `/api/upload/local/:ownerId/:filename` | `protect` + `shop-owner`/`admin` (owner or admin) | Rejects deleting another seller's assets (`403`). |

---

## 9. Administration (`/api/admin` — All routes require `protect`, `authorize('admin')`, `adminMutationLimiter`)

| Method | Endpoint | Description & Safeguards |
|---|---|---|
| `GET` | `/api/admin/stats` | Analytics (`analyticsLimiter`): counts users, shops, active/archived products, orders, paid revenue, refund pending, payment conflicts, and recent audit activity. |
| `GET` | `/api/admin/users` | Search/filter users by `role` and `status` (`limit 100`). |
| `PUT` | `/api/admin/users/:id` | Update `name`, `role`, or `status` (`suspended`/`active`). Serialized with `SystemLock('admin_roster_mutation')` blocking self-suspension, self-demotion, or last-active-admin removal; writes critical `AuditLog` before committing save. |
| `DELETE` | `/api/admin/users/:id` | Deletes user (`400` on self or last active admin) with pre-written critical audit log. |
| `GET` | `/api/admin/shops` | Lists shops with aggregated product & order summaries (`limit 100`). |
| `PUT` | `/api/admin/shops/:id/review` | `approve`, `reject` (reason required), `suspend` (reason required), `reactivate` with critical pre-write audit log. |
| `PATCH` | `/api/admin/products/:id/moderate` | Archive/restore product (`archive: boolean`, `reason`) with critical pre-write audit log. |
| `GET` | `/api/admin/orders` | Orders (`limit 100`) and unresolved `conflictCheckouts` (`conflict_refund_required`). |
| `GET` | `/api/admin/audit-logs` | Read-only immutable audit feed (`limit 100`) filterable by `resourceType` and `action`. |
