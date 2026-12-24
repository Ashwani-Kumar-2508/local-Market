# Database Schema & Indexing Reference

Database Engine: **MongoDB 7** (`localshop_dev` for development, `localshop_test` for isolated tests) via **Mongoose 9** (`autoIndex: process.env.NODE_ENV !== 'production'`).

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ SHOP : owns
    USER ||--o{ ADDRESS : saves
    USER ||--o| CART : owns
    USER ||--o{ WISHLIST : saves
    USER ||--o{ CHECKOUT : initiates
    USER ||--o{ ORDER : places
    USER ||--o{ REVIEW : writes
    USER ||--o{ AUDITLOG : performs
    SHOP ||--o{ PRODUCT : lists
    SHOP ||--o{ ORDER : fulfills
    SHOP ||--o{ REVIEW : receives
    CHECKOUT ||--|{ ORDER : splits_into
    ORDER ||--o| REVIEW : reviewed_by
    PRODUCT ||--o{ WISHLIST : bookmarked_in
    CHECKOUT ||--o{ WEBHOOKEVENT : reconciled_by
```

---

## Model Specifications (`server/models/`)

### 1. `User` (`User.js`)
- **Fields:** `firebaseId` (String, required, `unique`), `name`, `email` (`unique`), `role` (`'customer' | 'shop-owner' | 'admin'`, default `'customer'`), `status` (`'active' | 'suspended'`, default `'active'`), `suspensionReason`, `suspendedAt`, `address` (`GeoJSON Point`).
- **Behavior:** `firebaseId` and `email` unique indexes prevent duplicate identities; `status === 'suspended'` enforced in `auth.js` and `authController.js`.

### 2. `Shop` (`Shop.js`)
- **Fields:** `owner` (ObjectId -> `User`), `name`, `description`, `category`, `contactPhone`, `contactEmail`, `openingHours`, `fulfilmentOptions` (`{ pickup, delivery }`), `address` (`street`, `city`, `state`, `zipCode`, `location: { type: 'Point', coordinates: [longitude, latitude] }`), `image`, `isVerified`, `isActive`, `isPaused`, `registrationStatus` (`'draft' | 'pending' | 'approved' | 'rejected' | 'suspended'`, default `'approved'` for legacy compatibility), `rejectionReason`, `suspensionReason`, `reviewedBy`, `reviewedAt`.
- **Indexes:**
  - `{ "address.location": "2dsphere" }`
  - `{ owner: 1, registrationStatus: 1 }`

### 3. `Product` (`Product.js`)
- **Fields:** `shop` (ObjectId -> `Shop`, indexed), `name`, `description`, `price` (`min: 0`), `category`, `stock` (available units, `min: 0`), `reservedStock` (`min: 0`), `pendingReservations` (`[{ checkoutId, quantity, createdAt }]`), `lowStockThreshold` (default `5`), `isActive`, `archivedAt`, `archivedBy`, `archiveReason`, `image`, `images`.
- **Indexes:**
  - `{ isActive: 1, category: 1, price: 1 }`
  - `{ shop: 1, isActive: 1 }`
  - `{ "pendingReservations.checkoutId": 1 }`
- **Inventory Semantics:** Available `stock` represents unreserved purchasable units; `reservedStock` represents units held by active checkouts; `pendingReservations` binds each checkout reservation inside the same single-document atomic write for crash recovery.

### 4. `Cart` (`Cart.js`)
- **Fields:** `user` (ObjectId -> `User`, `unique`), `items` (`[{ product, quantity }]`).
- **Behavior:** Atomic `$elemMatch` & `$ne` conditional updates prevent duplicate product line items and race-condition quantity overflows.

### 5. `Wishlist` (`Wishlist.js`)
- **Fields:** `user` (ObjectId -> `User`), `product` (ObjectId -> `Product`).
- **Index:** `{ user: 1, product: 1 }` (`unique: true`).

### 6. `Address` (`Address.js`)
- **Fields:** `user` (`index: true`), `recipientName`, `contactNumber`, `addressLine1`, `addressLine2`, `city`, `state`, `postalCode`, `country`, `deliveryInstructions`, `isDefault`.

### 7. `Checkout` (`Checkout.js`)
- **Fields:** `checkoutId` (`unique`, `index`), `user` (`index`), `idempotencyKey`, `idempotencyRequestHash`, `currency` (`'inr'`), `pricingSnapshot` (policy mode, `subtotalPaise`, `discountPaise`, `deliveryFeePaise`, `taxPaise`, `totalPaise`, per-shop breakdowns), `totalAmountPaise`, `shippingAddressSnapshot` (embedded immutable copy), `paymentStatus` (`'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'conflict_refund_required' | 'refund_pending' | 'partially_refunded' | 'refunded'`), `refundedAmountPaise`, `refundRecords` (`[{ refundId, amountPaise, eventId, status, createdAt }]`), `reservationStatus` (`'not_started' | 'reserving' | 'reserved' | 'committing' | 'committed' | 'releasing' | 'released' | 'expired' | 'conflict'`), `operationStage`, `reservedItems`, `reservationExpiresAt` (`index`), `stripeSessionId` (`index`), `stripeSessionUrl`, `stripePaymentIntentId` (`index`), `orders` (`[ObjectId -> Order]`), `failureReason`, `paidAt`, `lastRecoveryAttemptAt`.
- **Indexes:**
  - `{ user: 1, idempotencyKey: 1 }` (`unique: true` partial index when `idempotencyKey` is a string).

### 8. `Order` (`Order.js`)
- **Fields:** `checkout` (ObjectId -> `Checkout`, `index`), `checkoutReference` (`index`), `user` (`index`), `shop` (`index`), `items` (`[{ product, name, image, price, unitPricePaise, lineTotalPaise, quantity }]`), `currency`, `subtotalPaise`, `discountPaise`, `deliveryFeePaise`, `taxPaise`, `totalAmountPaise`, `totalAmount`, `paymentStatus`, `refundedAmountPaise`, `orderStatus` (`'placed' | 'processing' | 'shipped' | 'out-for-delivery' | 'delivered' | 'cancellation-requested' | 'cancelled'`), `statusHistory`, `shippingAddress` (immutable snapshot preserving legacy `street`/`zipCode` compatibility), `cancellation`, `paymentId`.
- **Indexes:** `{ user: 1, createdAt: -1 }`, `{ shop: 1, createdAt: -1 }`, `{ paymentId: 1 }`.

### 9. `Review` (`Review.js`)
- **Fields:** `user`, `shop`, `order`, `rating` (`1..5`), `comment`.
- **Index:** `{ user: 1, order: 1 }` (`unique: true`).

### 10. `WebhookEvent` (`WebhookEvent.js`)
- **Fields:** `eventId` (`unique`, `index`), `eventType`, `checkoutId`, `stripeSessionId`, `status` (`'received' | 'processing' | 'processed' | 'ignored' | 'failed'`), `attemptCount`, `processingStartedAt`, `processingToken` (UUID fencing token), `note`, `lastError`, `receivedAt`, `processedAt`.
- **Index:** `{ status: 1, processingStartedAt: 1 }` for stale lock takeover queries.

### 11. `AuditLog` (`AuditLog.js`)
- **Fields:** `actor` (`index`), `actorRole`, `action` (`index`), `resourceType` (`index`), `resourceId`, `changes` (sanitized; credentials/addresses redacted), `outcome` (`'success' | 'failure'`), `createdAt`.
- **Indexes:** `{ createdAt: -1 }`, `{ resourceType: 1, createdAt: -1 }`.

### 12. `SystemLock` (`SystemLock.js`)
- **Fields:** `key` (`unique`), `owner` (UUID), `expiresAt` (lease timestamp).
- **Usage:** Provides exclusive distributed lease locking for concurrent admin roster mutations (`admin_roster_mutation`) and cron reconciliation runs (`cron_reconcile_checkouts`).

---

## Historical Record Compatibility & Migration

Mongoose schema defaults apply automatically on new document creation or query hydration, **not** inside raw MongoDB `$match` / filter queries against legacy documents missing those fields. Both runtime filters (`PUBLIC_SHOP_FILTER`, `isActive: { $ne: false }`) and `server/services/migrationService.js` handle pre-Milestone 3/4 records non-destructively:
- Backfills missing `User.status = 'active'`, `Shop.registrationStatus = 'approved'`, `isActive = true`, `isPaused = false`, `fulfilmentOptions`, `Product.reservedStock = 0`, `pendingReservations = []`, and legacy `Order` paise/currency fields cleanly and idempotently.
