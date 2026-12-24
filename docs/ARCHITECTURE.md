# System Architecture — Local Shop Marketplace

This document describes the implemented software architecture of **Local Shop Marketplace (`v1.0.0-rc.1`)**, strictly matching the source modules in `client/` and `server/`.

---

## 1. Overall System Architecture

```mermaid
flowchart TB
    subgraph ClientApp["Frontend (React 19 + Vite 7 + Bootstrap 5)"]
        Router["App.jsx (Route-level React.lazy + ProtectedRoute + SmartHome)"]
        Contexts["AuthContext | CartContext | WishlistContext"]
        MapUI["ShopMap.jsx & ShopLocationPicker.jsx (Leaflet + OSM)"]
        DashUI["Dashboard.jsx (Seller Charts via Recharts) & AdminPanel.jsx"]
        ApiClient["services/api.js (Axios + Firebase Bearer Interceptor + 15s Timeout)"]
    end

    subgraph ExpressAPI["Backend API (Express 5 + Helmet + CORS)"]
        SecMW["security.js (NoSQL Rejector, ObjectId Validator, Per-Endpoint Rate Limiters)"]
        AuthMW["auth.js (protect, authorize, verifyFirebaseBearerToken)"]
        Controllers["Controllers (auth, shop, product, cart, address, order, review, wishlist, admin)"]
        Services["Services (inventoryService, checkoutService, pricingService, auditService, storageService, shopVisibility)"]
    end

    subgraph External["External Services"]
        FirebaseAuth["Firebase Auth (or Controlled Mocks in Test)"]
        StripeAPI["Stripe API & Webhooks (Test Mode)"]
        CloudStorage["Cloudinary (if configured) / Local Dev Adapter"]
    end

    subgraph Persistence["MongoDB 7 (Standalone Container locally / Replica Set recommended in prod)"]
        CoreDB["User | Shop | Product | Cart | Address | Wishlist | Review"]
        LedgerDB["Checkout | Order | WebhookEvent | AuditLog | SystemLock"]
    end

    ClientApp --> ApiClient
    ApiClient -->|HTTPS JSON + Bearer Token| SecMW
    StripeAPI -->|POST /api/orders/webhook raw body| Controllers
    SecMW --> AuthMW --> Controllers --> Services
    AuthMW --> FirebaseAuth
    Services --> StripeAPI
    Services --> CloudStorage
    Services --> CoreDB
    Services --> LedgerDB
```

---

## 2. Customer Authentication & Account Synchronization

```mermaid
sequenceDiagram
    participant U as User Browser
    participant FB as Firebase Auth SDK
    participant AC as AuthContext.jsx
    participant API as POST /api/auth/sync
    participant DB as MongoDB User Collection

    U->>FB: Email/Password Signup (with chosen role) or Login
    Note over AC: signup() sets suppressAutoSyncRef=true so onAuthStateChanged does not race blank role
    FB-->>AC: Firebase User + ID Token
    AC->>API: POST /api/auth/sync (Bearer ID Token, name, role)
    API->>FB: admin.auth().verifyIdToken(token)
    FB-->>API: Decoded UID + email
    alt New User
        API->>DB: User.create({ role: customer or shop-owner; admin downgraded to customer })
        DB-->>API: 201 Created User
    else Existing User
        alt user.status === "suspended"
            API-->>U: 403 Account Suspended
        else requestedRole && requestedRole !== user.role
            API-->>U: 403 Role Switching Forbidden
        else Valid Sync
            API-->>U: 200 Existing User
        end
    end
```

---

## 3. Shop Registration & Administrator Approval

```mermaid
flowchart TD
    SStart["Seller fills Dashboard -> My Shops & Onboarding (with ShopLocationPicker pin)"]
    Draft["Save Draft: registrationStatus = 'draft' (allows incomplete fields)"]
    Pending["Submit for Review: validates name, desc, contact, address, hours, GeoJSON [lng, lat] != [0,0]"]
    Hidden["Hidden from Public Catalog, Map, Cart & Checkout (shopVisibility.js)"]
    Review{"Admin PUT /api/admin/shops/:id/review\n(pre-writes critical AuditLog)"}
    Approved["registrationStatus = 'approved', isVerified = true, isActive = true"]
    Rejected["registrationStatus = 'rejected' (reason required); Seller may edit & resubmit"]
    Suspended["registrationStatus = 'suspended', isActive = false (historical orders remain readable)"]
    PauseToggle["Approved owner may toggle isPaused (blocked if suspended)"]

    SStart --> Draft --> Pending
    SStart --> Pending
    Pending --> Hidden --> Review
    Review -->|approve / reactivate| Approved
    Review -->|reject| Rejected
    Review -->|suspend| Suspended
    Approved --> PauseToggle
```

---

## 4. Product Discovery & Geospatial Queries

```mermaid
sequenceDiagram
    participant C as Customer UI (Home / ShopMap / ProductsDiscovery)
    participant API as Express Routes (/api/shops, /api/products/*)
    participant Vis as shopVisibility.js
    participant Mongo as MongoDB (2dsphere & compound indexes)

    C->>API: GET /api/shops?lat=12.97&lng=77.6&radius=5000
    Note over API: geoLimiter (90/min) + validates lat[-90..90], lng[-180..180], clamps radius [100..50000]m
    API->>Vis: Apply PUBLIC_SHOP_FILTER (isActive!=false, isPaused!=true, registrationStatus='approved')
    API->>Mongo: Shop.find(filter with $near GeoJSON [lng, lat]).limit(100)
    Mongo-->>C: Visible mappable shops

    C->>API: GET /api/products/search?category=...&shopCategory=...&search=...&minPrice=...
    Note over API: rejectNoSqlInjection blocks $/. / [$ + searchLimiter (120/min) + bounds search <=100 chars
    API->>Mongo: Query visible Shop IDs + indexed Product.find({ isActive: { $ne: false }, shop: { $in } }).limit(100)
    Mongo-->>C: Matching active products from visible shops
```

---

## 5. Multi-Vendor Checkout

```mermaid
sequenceDiagram
    participant C as Checkout.jsx
    participant API as POST /api/orders/create-checkout-session
    participant Val as pricingService & addressController
    participant CS as checkoutService.js
    participant Inv as inventoryService.js
    participant Stripe as Stripe Checkout API

    C->>API: Submit (Idempotency-Key header, addressId or shippingAddress)
    API->>CS: reconcileExpiredCheckouts()
    CS->>Val: Resolve owned address snapshot + validate visible shops/products + compute paise quote
    CS->>CS: Compute SHA-256 idempotencyRequestHash
    CS->>DB: Checkout.create({ status: 'reserving', idempotencyKey, idempotencyRequestHash })
    Note over CS: On E11000 duplicate key -> verify requestHash matches (409 on mismatch) & reuse winning session (200)
    CS->>Inv: reserveItemsAtomically(sortedItems, checkoutId)
    CS->>DB: Checkout -> 'reserved' + create independent per-shop Order docs (sum === totalAmountPaise)
    CS->>Stripe: stripe.checkout.sessions.create (server paise line items, metadata.checkoutId)
    Stripe-->>CS: { id, url }
    CS-->>C: 201 { checkoutId, url, orders }
```

---

## 6. Inventory Reservation & Crash Recovery Strategy

```mermaid
stateDiagram-v2
    [*] --> not_started
    not_started --> reserving: Checkout.create before stock mutation
    reserving --> reserved: All products atomically pushed to pendingReservations
    reserving --> releasing: Stale crash recovery (reconcileExpiredCheckouts)
    reserved --> committing: Verified Stripe payment webhook received
    reserved --> releasing: Customer cancel / payment fail / TTL expiry
    committing --> committed: commitReservedItems removes pendingReservations + updates Orders + clears Cart
    releasing --> released: releaseReservedItems restores stock once via pendingReservations guard
    releasing --> expired: Expired TTL release completes
    expired --> conflict: Delayed Stripe payment received after stock hits 0 -> conflict_refund_required
```

---

## 7. Stripe Webhook Processing & Fencing

```mermaid
sequenceDiagram
    participant Stripe as Stripe Servers
    participant WH as POST /api/orders/webhook (express.raw, no rate limit)
    participant Lock as WebhookEvent Collection (unique eventId)
    participant CS as checkoutService.js

    Stripe->>WH: Signed Event (Stripe-Signature)
    WH->>WH: stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)
    WH->>Lock: Acquire or reclaim failed/stale (>60s) lock with fresh UUID processingToken
    alt Already processed or ignored
        WH-->>Stripe: 200 { received: true, duplicate: true }
    else Active worker owns non-stale lock
        WH-->>Stripe: 409 { received: false, retryable: true }
    else Lock Acquired
        WH->>CS: Handle payment success / failure / expiry / refund
        CS-->>WH: Outcome
        WH->>Lock: findOneAndUpdate({ _id, processingToken }) -> processed / failed
        Note over WH,Lock: Stale resumed worker fails token check & cannot overwrite newer worker
        WH-->>Stripe: 200 { received: true, outcome } (or 500 on error for Stripe retry)
    end
```

---

## 8. Refund & Cancellation Lifecycle

```mermaid
flowchart LR
    PendingPay["Unpaid Checkout\n(paymentStatus = 'pending')"] -->|POST /checkout/:id/cancel| Released["paymentStatus = 'cancelled'\nStock restored atomically once"]
    PaidOrder["Paid Shop Order\n(paymentStatus = 'paid')"] -->|Customer POST /orders/:id/cancel| CancelReq["orderStatus = 'cancellation-requested'\nrefundStatus = 'pending_manual_review'"]
    CancelReq -->|Seller approves cancel via PUT /orders/:id/status| RefundPending["orderStatus = 'cancelled'\npaymentStatus = 'refund_pending'"]
    RefundPending -->|Stripe charge.refunded / refund.created| CheckAmount{"Cumulative refund\n<= totalAmountPaise?"}
    PaidOrder -->|Direct Stripe partial refund webhook| CheckAmount
    CheckAmount -->|Partial| PartRefund["paymentStatus = 'partially_refunded'\nMonotonic incremental order allocation\n(Stock NOT auto-restocked)"]
    CheckAmount -->|Full| FullRefund["paymentStatus = 'refunded'\nAll child orders refunded"]
```

---

## 9. Seller & Administrator Authorization Boundaries

```mermaid
flowchart TD
    Req["Incoming Protected Request"] --> Token["verifyFirebaseBearerToken (Firebase Admin SDK)"]
    Token --> UserLookup["Load User by firebaseId + Block status === 'suspended' (403)"]
    UserLookup --> RoleGate{"authorize(...roles)"}
    RoleGate -->|customer| CustOps["Own Cart, Wishlist, Addresses, Checkouts, Orders, Reviews"]
    RoleGate -->|shop-owner| SellerOps["Scoped strictly by shop.owner === req.user._id\n(analytics, my shops, my inventory, shop orders, uploads)"]
    RoleGate -->|admin| AdminLock["SystemLock ('admin_roster_mutation') for admin role/status changes\nPre-write critical AuditLog (fail closed)\nApprove/reject/suspend shops, moderate products, view audit logs"]
```

---

## Component Responsibilities

- **Frontend (`client/src`):**
  - `App.jsx`: Route-level lazy loading (`Login`, `Signup`, `ShopDetails`, `Cart`, `Checkout`, `Orders`, `Wishlist`, `Dashboard`, `AdminPanel`) paired with `ProtectedRoute` and `SmartHome`.
  - `context/AuthContext.jsx`: Manages Firebase session state and synchronizes with `/api/auth/sync` while suppressing premature `onAuthStateChanged` syncs during registration.
  - `pages/Checkout.jsx` & `pages/Orders.jsx`: Consume server-calculated integer paise quotes, manage saved addresses, send persistent `Idempotency-Key` headers, and display webhook-confirmed checkout status.
  - `pages/Dashboard.jsx` & `pages/AdminPanel.jsx`: Role-gated operational workspaces for shop onboarding, pin placement, inventory management, order transitions, and admin governance.
- **Backend (`server/`):**
  - `middleware/security.js`: Rejects NoSQL operators/dotted keys (`400`), validates ObjectIds (`400`), validates asset URLs, and applies per-route in-memory rate limits while exempting webhooks.
  - `services/pricingService.js`: Authoritative INR paise pricing calculator; zero client prices trusted.
  - `services/inventoryService.js` & `checkoutService.js`: Single-document reservation ledger + compensating workflow and idempotent reconciliation (`reconcileExpiredCheckouts`).
  - `services/auditService.js`: Strips sensitive fields (`password`, `token`, `street`, `email`, etc.) and supports fail-closed critical audit writes before mutations commit.

---

## Standalone MongoDB vs. Multi-Document ACID Transactions

The local development and CI environment runs a standalone MongoDB 7 server (`mongo:7`). Standalone MongoDB servers **do not support multi-document ACID transactions** (which require a replica set oplog). Updating `Product.stock`, `Checkout`, `Order`, `Cart`, and `AuditLog` across collections in one request is therefore **not inherently atomic at the database engine level**.

To eliminate overselling and permanent stock leaks without claiming unsupported transactional guarantees:
1. `Checkout` is persisted in `'reserving'` state *before* `Product` stock is decremented.
2. Each `Product.findOneAndUpdate` uses conditional predicates (`stock >= qty` and `'pendingReservations.checkoutId': { $ne: checkoutId }`) to push a per-checkout reservation token in a single atomic document write.
3. Releases (`releasing`), payment commits (`committing`), and pre-write `AuditLog` operations record persistent intermediate state and recover deterministically without double-releasing or negative counts.
4. For production deployments requiring full cross-collection ACID rollback, MongoDB must be provisioned as a **replica set** (for example, MongoDB Atlas).

## Production Scheduling & Rate Limiting Constraints

- **Scheduled Reconciliation:** The 60-second `setInterval(reconcileExpiredCheckouts, 60000)` only runs while a persistent Node process stays alive and will not run reliably in serverless platforms (e.g., Vercel Functions). Configure an external scheduler to POST to `/api/internal/reconcile-checkouts` with header `x-cron-secret: <CRON_SECRET>` (`>=16` chars mandatory in production).
- **Rate Limiting:** `middleware/security.js` stores counters per process in memory (capped at 10,000 keys per limiter). Multi-instance or serverless deployments should pair or replace this store with Redis/edge rate limiting.
