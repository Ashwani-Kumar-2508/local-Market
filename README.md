# Local Shop Marketplace

A production-ready full-stack application to empower local shop owners and connect them with nearby customers.

## 🚀 App Overview
Local Shop Marketplace allows shop owners to list their products online, manage inventory, and track orders. Customers can browse nearby shops based on their location, add products to a cart, and make secure payments.

## 🛠 Tech Stack
- **Frontend:** React (Vite), Bootstrap 5, Axios, React Router, Firebase Auth
- **Backend:** Node.js, Express.js, MongoDB (Mongoose), JWT
- **Payments:** Stripe
- **Auth:** Firebase Authentication + Middleware Token Verification

## 📂 Project Structure
- `client/`: React frontend
- `server/`: Node.js Express backend

## ⚙️ Setup Instructions

### Backend (Server)
1. Navigate to `server/`
2. Install dependencies: `npm install`
3. Create a `.env` file based on `.env.example`
4. Run in development: `npm run dev` (or `node index.js`)
5. Seed initial data: `node services/seed.js`

### Frontend (Client)
1. Navigate to `client/`
2. Install dependencies: `npm install`
3. Create a `.env` file with your Firebase and API configuration
4. Run application: `npm run dev`

## 📦 Deployment

### Frontend (Vercel)
1. Push `client/` to a GitHub repository.
2. Link the repository to Vercel.
3. Configure Environment Variables in Vercel Dashboard.
4. Set Build Command: `npm run build` and Output Directory: `dist`.

### Backend (Render)
1. Push `server/` to a GitHub repository.
2. Create a "Web Service" on Render.
3. Set Build Command: `npm install` and Start Command: `node index.js`.
4. Add Environment Variables in Render.

### Database (MongoDB Atlas)
1. Create a cluster on MongoDB Atlas.
2. Add your IP to the whitelist.
3. Get the connection string and add it to `MONGO_URI` in your backend `.env`.

## 🔒 Security Features
- Firebase token verification on all protected routes.
- Role-based access control (Customer vs Shop Owner).
- Input validation and sanitization.
- Secure payment processing via Stripe Payment Intents.
- Environment variable protection for secrets.
