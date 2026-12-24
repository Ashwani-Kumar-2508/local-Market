# 4-Minute Project Demonstration Script — Local Shop Marketplace

> **Demonstration Policy:** Steps 1–4 demonstrate live running public UI features in the browser (`http://localhost:5173`). Steps 5–6 explicitly walk through source code, automated test runs (`npm test`), and verified architecture rather than claiming unverified live Firebase/Stripe browser sessions.

---

### [0:00 – 0:30] 1. Problem, Solution & Architecture Overview
- **Talking Point:** Introduce **Local Shop Marketplace (`v1.0.0-rc.1`)**—connecting neighborhood merchants and local shoppers with accurate stock, GeoJSON map discovery, and multi-vendor order splitting on Express 5 + MongoDB 7 + React 19 + Vite 7.
- **Visual:** Open `README.md` or `docs/ARCHITECTURE.md` showing the high-level system diagram and tech stack.

### [0:30 – 1:30] 2. Live Browser: Homepage, Shop Discovery & Map (`http://localhost:5173/`)
- **Action:** Show the live homepage at desktop (`1440x900`). Point out the compact hero, `6 shops available` directory, and interactive Leaflet + OpenStreetMap storefront map showing `6 Mappable Shops`.
- **Action:** Click a shop card / map marker to highlight synchronized storefront inspection, then switch DevTools viewport to Mobile (`390x844`) and toggle **List / Map** views to show zero horizontal overflow.

### [1:30 – 2:15] 3. Live Browser: Product Filtering, Modal & Shop Storefront
- **Action:** Filter catalog by Product Category (`Spices` → `1 Result`), then click **Clear Filters** (`12 Results` restored cleanly without mixing shop vs. product categories).
- **Action:** Open a product detail modal (`Premium Alphonso Mangoes`), note price, stock badge, and shop link, then press `Escape` to show accessible keyboard dismissal and focus restoration.
- **Action:** Click **Visit Shop** on **Organic Roots India** (`/shop/...`) to show individual storefront identity, category/address info, and in-shop product listing (`3` items).

### [2:15 – 2:35] 4. Live Browser: Authentication UI & Route Guards
- **Action:** Navigate to `/login` and `/signup` showing password strength validation, show/hide toggle, and Customer vs. Shop Owner account registration UI.
- **Action:** Visit `/dashboard` or `/cart` while logged out to demonstrate automatic redirect back to `/login`.

### [2:35 – 3:20] 5. Source Walkthrough: Multi-Vendor Checkout, Crash Recovery & Webhooks
- **Note to Audience:** *"Live hosted Firebase Auth logins and Stripe CLI webhooks are deferred pending dedicated external test credentials, so let's inspect the actual backend services and run the automated integration suite."*
- **Show Code:**
  - `server/services/pricingService.js`: Authoritative integer paise calculation (client totals ignored).
  - `server/services/inventoryService.js` & `server/services/checkoutService.js`: Pre-reservation `Checkout` persistence, `Product.pendingReservations` single-document ledger, SHA-256 `idempotencyRequestHash`, and two-phase recovery (`reserving`/`releasing`/`committing`).
  - `server/controllers/orderController.js`: Raw-body `Stripe-Signature` verification, rate-limit exemption, UUID `processingToken` webhook fencing, and monotonic partial-refund allocation.

### [3:20 – 4:00] 6. Terminal Verification: Automated Suite, Concurrency & Hardening
- **Action (Terminal):** Run `cd server; npm test` showing **20/20** integration & crash-recovery tests passing cleanly against isolated `localshop_test` (`milestone3`, `milestone4`, `milestone5`), including concurrent checkouts on limited stock, fail-closed `AuditLog` pre-writes, and last-admin protection.
- **Action (Terminal):** Highlight `npm run lint` (`0` warnings/errors), `npm run build`, and `docs/EXTERNAL_ACCEPTANCE_CHECKLIST.md` summarizing pending pre-production checks before closing cleanly.
