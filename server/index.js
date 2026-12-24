require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { disconnectDB } = require('./config/db');
const { initializeFirebase, assertSafeAuthConfig } = require('./config/firebase');
const { assertSafeStorageConfig } = require('./services/storageService');
const { handleStripeWebhook } = require('./controllers/orderController');
const { reconcileExpiredCheckouts } = require('./services/checkoutService');
const { acquireSystemLock, releaseSystemLock } = require('./models/SystemLock');
const { rejectNoSqlInjection } = require('./middleware/security');

const assertSafeSchedulerConfig = () => {
    if (process.env.NODE_ENV === 'production' && (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16)) {
        throw new Error('CRON_SECRET (minimum 16 characters) is mandatory in production for scheduled reconciliation.');
    }
};

// Route imports
const authRoutes = require('./routes/authRoutes');
const shopRoutes = require('./routes/shopRoutes');
const productRoutes = require('./routes/productRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const addressRoutes = require('./routes/addressRoutes');
const adminRoutes = require('./routes/adminRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');

const createApp = () => {
    assertSafeAuthConfig();
    assertSafeStorageConfig();
    initializeFirebase();

    const app = express();

    app.use(helmet({
        crossOriginResourcePolicy: false,
    }));

    const allowedOrigins = new Set([
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        ...(process.env.FRONTEND_URL
            ? process.env.FRONTEND_URL.split(',').map((o) => o.trim()).filter(Boolean)
            : []),
    ]);

    app.use(cors({
        origin(origin, callback) {
            if (!origin || allowedOrigins.has(origin)) {
                return callback(null, true);
            }
            return callback(null, false);
        },
        credentials: true,
        allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    }));

    // Mount Stripe webhook with raw body parser BEFORE express.json() — never rate-limited
    app.post('/api/orders/webhook', express.raw({ type: 'application/json', limit: '512kb' }), handleStripeWebhook);

    // Bounded request payloads & timeouts
    app.use(express.json({ limit: '256kb' }));
    app.use(express.urlencoded({ extended: false, limit: '256kb' }));
    app.use(rejectNoSqlInjection);

    const requestTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS) || 30000;
    app.use((req, res, next) => {
        if (typeof res.setTimeout === 'function') {
            res.setTimeout(requestTimeoutMs, () => {
                if (!res.headersSent) {
                    res.status(503).json({ message: 'Request timed out', code: 'REQUEST_TIMEOUT' });
                }
            });
        }
        next();
    });

    if (process.env.NODE_ENV !== 'test') {
        app.use(morgan('dev'));
    }

    // Ensure lazy DB connection when running inside serverless environments
    app.use(async (req, res, next) => {
        if (req.path === '/health' || req.path === '/api/health') return next();
        if (mongoose.connection.readyState === 1 || process.env.NODE_ENV === 'test') {
            return next();
        }
        try {
            await connectDB({ exitOnFailure: false });
            return next();
        } catch (err) {
            return next(err);
        }
    });

    const healthHandler = (req, res) => {
        const dbReady = mongoose.connection.readyState === 1;
        res.status(dbReady ? 200 : 503).json({
            status: dbReady ? 'ok' : 'degraded',
            database: dbReady ? 'connected' : 'disconnected',
            uptime: Math.round(process.uptime()),
            timestamp: new Date().toISOString(),
        });
    };
    app.get('/health', healthHandler);
    app.get('/api/health', healthHandler);

    // Durable scheduled reconciliation trigger for serverless/cron deployments
    app.post('/api/internal/reconcile-checkouts', async (req, res, next) => {
        const expectedSecret = process.env.CRON_SECRET;
        if (!expectedSecret || (process.env.NODE_ENV === 'production' && expectedSecret.length < 16)) {
            return res.status(503).json({ message: 'Reconciliation endpoint requires CRON_SECRET configuration' });
        }
        const provided = req.get('x-cron-secret') || '';
        const expectedBuf = Buffer.from(expectedSecret, 'utf8');
        const providedBuf = Buffer.from(provided, 'utf8');
        if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
            return res.status(401).json({ message: 'Unauthorized reconciliation trigger' });
        }
        const lock = await acquireSystemLock('cron_reconcile_checkouts', 30000);
        if (!lock) {
            return res.status(200).json({
                ok: true,
                skippedIfRunning: true,
                reconciledCount: 0,
                timestamp: new Date().toISOString(),
            });
        }
        try {
            const releasedCount = await reconcileExpiredCheckouts();
            return res.json({
                ok: true,
                skippedIfRunning: false,
                reconciledCount: releasedCount,
                timestamp: new Date().toISOString(),
            });
        } catch (err) {
            return next(err);
        } finally {
            await releaseSystemLock(lock);
        }
    });

    app.use('/api/auth', authRoutes);
    app.use('/api/shops', shopRoutes);
    app.use('/api/products', productRoutes);
    app.use('/api/cart', cartRoutes);
    app.use('/api/orders', orderRoutes);
    app.use('/api/addresses', addressRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/reviews', reviewRoutes);
    app.use('/api/upload', uploadRoutes);
    app.use('/api/wishlist', wishlistRoutes);

    app.get('/', (req, res) => {
        res.send('Local Shop Marketplace API is running...');
    });

    app.use((err, req, res, next) => {
        void next;
        if (err && err.type === 'entity.parse.failed') {
            return res.status(400).json({ message: 'Malformed JSON request body', code: 'MALFORMED_JSON' });
        }
        if (err && err.type === 'entity.too.large') {
            return res.status(413).json({ message: 'Request body exceeds maximum allowed size', code: 'PAYLOAD_TOO_LARGE' });
        }
        const statusCode = err?.statusCode || err?.status || (res.statusCode === 200 ? 500 : res.statusCode);
        return res.status(statusCode).json({
            message: statusCode >= 500 && process.env.NODE_ENV === 'production'
                ? 'Internal server error'
                : (err?.message || 'Unexpected error'),
            stack: process.env.NODE_ENV === 'production' ? undefined : err?.stack,
        });
    });

    return app;
};

let app;
if (require.main === module) {
    assertSafeSchedulerConfig();
    app = createApp();
    let reconcileInterval = null;

    connectDB({ exitOnFailure: true }).then(() => {
        reconcileExpiredCheckouts().catch((err) => {
            console.error('Initial reservation reconciliation error:', err.message);
        });
        reconcileInterval = setInterval(() => {
            reconcileExpiredCheckouts().catch((err) => {
                console.error('Periodic reservation reconciliation error:', err.message);
            });
        }, 60 * 1000);
        reconcileInterval.unref();
    });

    if (process.env.NODE_ENV !== 'production') {
        const PORT = process.env.PORT || 5000;
        const httpServer = app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

        const shutdown = async (signal) => {
            console.log(`${signal} received; shutting down gracefully...`);
            if (reconcileInterval) clearInterval(reconcileInterval);
            httpServer.close(async () => {
                await disconnectDB();
                process.exit(0);
            });
            setTimeout(() => process.exit(1), 5000).unref();
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
    }
} else {
    app = createApp();
}

module.exports = app;
module.exports.createApp = createApp;
module.exports.assertSafeSchedulerConfig = assertSafeSchedulerConfig;
