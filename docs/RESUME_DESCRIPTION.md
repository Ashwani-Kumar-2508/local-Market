# Resume & Portfolio Descriptions — Local Shop Marketplace

---

## Project Title
**Local Shop Marketplace** — Multi-Vendor Hyperlocal E-Commerce Platform (`v1.0.0-rc.1`)

## Concise Project Summary
Full-stack multi-vendor hyperlocal commerce platform built with React 19, Vite 7, Express 5, Mongoose 9, MongoDB 7, Firebase Auth, Stripe Checkout, and Leaflet. Features GeoJSON storefront discovery, parent-checkout/child-order splitting with integer minor-unit pricing, single-document compensating inventory reservations for standalone MongoDB, fenced Stripe webhook reconciliation, seller analytics dashboards, and audited administrator moderation workflows.

## Verified Technology Stack
React 19, Vite 7, Bootstrap 5, React Router DOM 7, Axios, Leaflet / React-Leaflet, Recharts, Node.js, Express 5, Mongoose 9, MongoDB 7 (`2dsphere` GeoJSON), Firebase Admin & Web SDK, Stripe Node SDK (test mode), Multer 2, GitHub Actions CI.

---

## Resume Bullet Points (3-Bullet Version)
- Engineered a multi-vendor hyperlocal e-commerce platform using React 19, Express 5, MongoDB 7 (`2dsphere` GeoJSON), Firebase Auth, and Stripe Checkout (`test` mode), splitting customer carts cleanly into a parent `Checkout` and per-shop child `Order` documents using integer minor-unit (paise) pricing.
- Designed an atomic single-document inventory reservation ledger (`pendingReservations`) and crash-recovery state machine (`reconcileExpiredCheckouts`), backed by fenced `WebhookEvent` processing locks, SHA-256 `Idempotency-Key` request hashing, and incremental partial-refund allocation verified across 20 integration tests and 20-request concurrency checks without overselling.
- Built seller onboarding (Leaflet pin-drop coordinates rejecting `[0, 0]`), inventory management with soft archival, magic-byte file upload validation, Recharts business analytics, and an RBAC-enforced administrator moderation panel with fail-closed audit logging (`AuditLog`) and atomic last-admin protection (`SystemLock`).

## Alternative Resume Bullet Points (2-Bullet Version)
- Built a multi-vendor MERN + Stripe + Firebase marketplace supporting GeoJSON storefront discovery, multi-shop checkout splitting with backend integer pricing, seller analytics/inventory management, and admin moderation backed by fail-closed audit logs.
- Implemented atomic compensating stock reservations, SHA-256 idempotency verification, fenced Stripe webhook retries, NoSQL operator rejection, and endpoint rate limiting, verified by 20 automated backend tests, 20-way concurrency checks (`0` oversells, `0` duplicate orders), ESLint, Vite production build, and GitHub Actions CI.

---

## 30-Second Interview Introduction
> "Local Shop Marketplace is a full-stack multi-vendor hyperlocal commerce platform I hardened to release-candidate `v1.0.0-rc.1` using React, Express 5, MongoDB 7, Firebase Auth, and Stripe test mode. Customers can discover approved nearby shops on a Leaflet GeoJSON map, build multi-shop carts, save delivery addresses, and check out through a single parent checkout that reserves limited inventory atomically and splits orders per merchant. On the engineering side, I focused heavily on real e-commerce failure modes—integer paise pricing, crash-safe compensating stock locks, fenced webhook retries, NoSQL injection defense, and strict seller/admin tenant isolation—verified across 20 integration tests and automated concurrency suites."

---

## 2-Minute Technical Explanation
> "I architected Local Shop Marketplace around clear boundaries between customer shopping, seller operations, and platform administration.
>
> On the frontend, `App.jsx` lazy-loads operational workspaces like the Recharts seller dashboard and admin console while `vite.config.js` splits React, Firebase, Leaflet, and Recharts into separate vendor chunks so the public storefront stays fast. Map coordinates are normalized explicitly between MongoDB GeoJSON `[longitude, latitude]` and Leaflet `[latitude, longitude]`, and submitted seller stores reject `[0, 0]` coordinates using an interactive Leaflet pin-drop picker.
>
> On the backend, the hardest challenge was checkout integrity on a standalone MongoDB server where multi-document transactions aren't supported. When a customer checks out across multiple shops, `pricingService.js` calculates authoritative integer paise totals from stored product prices and ignores any client-supplied price or tax. We persist the parent `Checkout` document first in a `'reserving'` state along with a SHA-256 hash of the cart and shipping address bound to the customer's `Idempotency-Key`. Then `inventoryService.js` reserves each item atomically in deterministic product-ID order while recording `{ checkoutId, quantity }` directly inside `Product.pendingReservations`.
>
> That ledger ensures that crashes mid-reservation, mid-release, or mid-commit recover deterministically via `reconcileExpiredCheckouts()` without double-releasing stock or driving counts negative. Stripe webhooks are parsed with raw bodies prior to `express.json()`, verified with `stripe.webhooks.constructEvent`, exempt from rate limiting, and coordinated with a UUID fencing `processingToken` on `WebhookEvent` so stale workers cannot overwrite retries.
>
> For security and compliance, middleware blocks MongoDB operator injection including Express 5 bracketed query keys (`category[$ne]`), disables post-registration role switching, protects the last active admin using atomic `SystemLock` leases, writes critical `AuditLog` entries fail-closed before saving admin mutations, and validates local development uploads via magic bytes and polyglot checks. All core business logic is covered by 20 automated Node tests and 5/10/20-request concurrency checks, while external live Stripe webhook delivery, Cloudinary uploads, and authenticated browser walkthroughs are explicitly tracked on a pre-production checklist."
