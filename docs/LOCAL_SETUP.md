# Local Development Setup Guide (Windows PowerShell)

All commands below use Windows PowerShell 5.1+ syntax matching the actual package scripts and local Docker development setup.

---

## 1. Prerequisites

| Dependency | Version / Requirement | Notes |
|---|---|---|
| **Node.js** | **Node 22 LTS** recommended (`>=20.0.0`) | Matches GitHub Actions CI (`22`) and dependency engine minimums. |
| **npm** | Bundled with Node.js | Do not delete `package-lock.json` files. |
| **Docker Desktop** | Running local MongoDB 7 (`mongo:7`) | Container name `localshop-mongo-dev` exposing `127.0.0.1:27017`. |
| **Optional External CLIs** | Firebase CLI / Stripe CLI | Only required for optional external acceptance testing; not installed or required for local development or automated tests. |

---

## 2. Database Container Setup (Docker MongoDB 7)

If creating the local container for the first time:

```powershell
docker run -d --name localshop-mongo-dev -p 127.0.0.1:27017:27017 mongo:7
```

For subsequent sessions:

```powershell
docker start localshop-mongo-dev
docker ps --filter "name=localshop-mongo-dev"
```

> **Safety Rule:** Never point local development or test commands at a remote `mongodb+srv://` / `.mongodb.net` Atlas URI. `server/config/db.js` blocks remote Atlas URIs when `NODE_ENV !== 'production'` unless `ALLOW_ATLAS_DEV=true` is explicitly set.

---

## 3. Environment Configuration

Create `server/.env` and `client/.env` from the sanitized example files without committing them:

```powershell
Copy-Item .\server\.env.example .\server\.env
Copy-Item .\client\.env.example .\client\.env
```

### A. Standard Local Development (`server/.env`)

Set safe placeholder/test values:
- `PORT=5000`
- `NODE_ENV=development`
- `MONGO_URI=mongodb://127.0.0.1:27017/localshop_dev`
- `FRONTEND_URL=http://localhost:5173`
- `STRIPE_SECRET=sk_test_...` (Stripe **test** mode only)
- `UPLOAD_STORAGE_PROVIDER=local` (stores dev uploads in `os.tmpdir()/localshop-dev-uploads`)
- `FIREBASE_PROJECT_ID`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL` (for Firebase Auth token verification)

### B. Isolated Automated Testing (`localshop_test`)

Automated test suites explicitly force:
- `NODE_ENV=test`
- `MONGO_URI=mongodb://127.0.0.1:27017/localshop_test`

Running `npm test` drops and recreates only `localshop_test`; `localshop_dev` is never modified by tests.

### C. Optional Firebase Auth Emulator Mode

1. Append emulator settings from `client/.env.emulator.example` to `client/.env`:
   - `VITE_USE_FIREBASE_EMULATOR=true`
   - `VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`
2. In `server/.env`, set:
   - `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`
   - `FIREBASE_PROJECT_ID=demo-localshop`

> `assertSafeAuthConfig()` refuses production startup if `FIREBASE_AUTH_EMULATOR_HOST` is set while `NODE_ENV=production`.

### D. Stripe Test Mode & Webhooks

- Configure `STRIPE_SECRET=sk_test_...` and `STRIPE_WEBHOOK_SECRET=whsec_...` in `server/.env`.
- Endpoint `/api/orders/webhook` parses the raw `application/json` body via `express.raw` prior to `express.json()` and verifies `Stripe-Signature` with `stripe.webhooks.constructEvent`.

### E. Image Storage Modes (`local` vs. `cloudinary`)

- **Local Development (`UPLOAD_STORAGE_PROVIDER=local`):** Default when `CLOUDINARY_*` keys are empty. Validates magic bytes, rejects SVGs/executables/polyglots, saves UUID filenames outside Git in OS temp storage, and refuses startup if `NODE_ENV=production`.
- **Cloudinary (`UPLOAD_STORAGE_PROVIDER=cloudinary`):** Supply non-production `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Leaving these empty is safe locally and forces local dev storage.

---

## 4. Installing Dependencies

Install strictly from lockfiles:

```powershell
Set-Location .\server
npm ci

Set-Location ..\client
npm ci
```

---

## 5. Non-Destructive Migration & Demo Seeding

Before first startup or after pulling schema updates, run the idempotent backfill & index sync script against `localshop_dev`:

```powershell
Set-Location .\server
$env:MONGO_URI = "mongodb://127.0.0.1:27017/localshop_dev"
node services/migrationService.js
```

To populate the local demo catalog (shops & products) only when starting an empty local database — **never run against production or an populated database you wish to preserve**:

```powershell
# Inspect server/services/seed.js first; verify MONGO_URI points strictly to localshop_dev
$env:MONGO_URI = "mongodb://127.0.0.1:27017/localshop_dev"
npm run seed
```

---

## 6. Running the Stack

**Terminal 1 — Backend API (`http://localhost:5000`):**

```powershell
Set-Location .\server
$env:MONGO_URI = "mongodb://127.0.0.1:27017/localshop_dev"
npm start
```

**Terminal 2 — Frontend Dev Server (`http://localhost:5173`):**

```powershell
Set-Location .\client
npm run dev
```

### Health Check Verification

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/health"
```

Expected response when MongoDB is connected (`HTTP 200`):

```json
{
  "status": "ok",
  "database": "connected",
  "uptime": 12,
  "timestamp": "..."
}
```

---

## 7. Automated Tests, Lint & Build

```powershell
# Backend integration, security, crash recovery & migration suite (localshop_test)
Set-Location .\server
npm test

# Frontend helper unit tests, ESLint & production bundle build
Set-Location ..\client
node --test tests/utils.test.mjs
npm run lint
npm run build
```

For production dependency auditing without modifying dependencies:

```powershell
cd server; npm audit --omit=dev
cd ..\client; npm audit --omit=dev
```
