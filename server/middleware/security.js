const mongoose = require('mongoose');
const crypto = require('crypto');

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const findForbiddenKey = (value, depth = 0) => {
    if (depth > 20 || value === null || value === undefined) return null;
    if (Array.isArray(value)) {
        for (const item of value) {
            const bad = findForbiddenKey(item, depth + 1);
            if (bad) return bad;
        }
        return null;
    }
    if (typeof value === 'object' && !(value instanceof Buffer) && !(value instanceof Date)) {
        for (const key of Object.keys(value)) {
            if (key.startsWith('$') || key.includes('.') || key.includes('[$') || FORBIDDEN_KEYS.has(key)) {
                return key;
            }
            const bad = findForbiddenKey(value[key], depth + 1);
            if (bad) return bad;
        }
    }
    return null;
};

/**
 * Reject MongoDB operator injection keys (`$...`, dotted paths) and prototype pollution keys.
 */
const rejectNoSqlInjection = (req, res, next) => {
    const sources = [
        { label: 'body', data: req.body },
        { label: 'query', data: req.query },
        { label: 'params', data: req.params },
    ];
    for (const src of sources) {
        if (src.data && typeof src.data === 'object') {
            const badKey = findForbiddenKey(src.data);
            if (badKey) {
                return res.status(400).json({
                    message: `Invalid request parameter key in ${src.label}`,
                    code: 'INVALID_INPUT_KEY',
                });
            }
        }
    }
    return next();
};

const validateObjectIdParam = (...paramNames) => {
    return (req, res, next) => {
        for (const paramName of paramNames) {
            const val = req.params[paramName];
            if (val !== undefined && !mongoose.Types.ObjectId.isValid(val)) {
                return res.status(400).json({ message: `Invalid ${paramName}` });
            }
        }
        return next();
    };
};

const sanitizeStringParam = (value, maxLength = 100) => {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, maxLength);
};

const isSafeAssetUrl = (value) => {
    if (!value || typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith('/demo/') || trimmed.startsWith('/api/upload/local/')) {
        return !trimmed.includes('..');
    }
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
};

// Registry of in-memory rate limit stores (per-process; see docs for multi-instance limits)
const activeLimiterStores = [];

const resetRateLimiters = () => {
    for (const store of activeLimiterStores) {
        store.clear();
    }
};

const getTokenFingerprint = (req) => {
    const auth = req.headers?.authorization;
    if (auth && auth.startsWith('Bearer ')) {
        const token = auth.slice(7);
        return crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
    }
    return null;
};

const defaultKeyGenerator = (req) => {
    if (req.user && req.user._id) return `user:${req.user._id.toString()}`;
    const tokFp = getTokenFingerprint(req);
    if (tokFp) return `tok:${tokFp}`;
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    return `ip:${ip}`;
};

const createRateLimiter = ({
    name = 'api',
    windowMs = 60 * 1000,
    max = 60,
    envMaxKey = null,
    keyGenerator = defaultKeyGenerator,
    skip = null,
    message = 'Too many requests, please try again shortly.',
} = {}) => {
    const store = new Map();
    activeLimiterStores.push(store);
    const MAX_TRACKED_KEYS = 10000;

    return (req, res, next) => {
        if (typeof skip === 'function' && skip(req)) {
            return next();
        }

        const overrideMax = envMaxKey && process.env[envMaxKey] ? Number(process.env[envMaxKey]) : null;
        const effectiveMax = Number.isInteger(overrideMax) && overrideMax > 0 ? overrideMax : max;

        const now = Date.now();
        const key = `${name}:${keyGenerator(req)}`;
        let entry = store.get(key);

        if (!entry || entry.resetAt <= now) {
            if (store.size >= MAX_TRACKED_KEYS) {
                for (const [k, v] of store.entries()) {
                    if (v.resetAt <= now) store.delete(k);
                    if (store.size < MAX_TRACKED_KEYS * 0.8) break;
                }
                if (store.size >= MAX_TRACKED_KEYS) {
                    const firstKey = store.keys().next().value;
                    if (firstKey) store.delete(firstKey);
                }
            }
            entry = { count: 0, resetAt: now + windowMs };
            store.set(key, entry);
        }

        entry.count += 1;
        const remaining = Math.max(0, effectiveMax - entry.count);
        const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

        res.setHeader('X-RateLimit-Limit', String(effectiveMax));
        res.setHeader('X-RateLimit-Remaining', String(remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

        if (entry.count > effectiveMax) {
            res.setHeader('Retry-After', String(retryAfterSeconds));
            return res.status(429).json({
                message,
                code: 'RATE_LIMITED',
                limiter: name,
                retryAfterSeconds,
            });
        }

        return next();
    };
};

// Configured limiters by endpoint sensitivity
const authSyncLimiter = createRateLimiter({
    name: 'auth-sync',
    windowMs: 15 * 60 * 1000,
    max: 40,
    envMaxKey: 'RATE_LIMIT_AUTH_SYNC_MAX',
    message: 'Too many authentication sync requests. Please wait before retrying.',
});

const checkoutLimiter = createRateLimiter({
    name: 'checkout',
    windowMs: 10 * 60 * 1000,
    max: 30,
    envMaxKey: 'RATE_LIMIT_CHECKOUT_MAX',
    message: 'Too many checkout requests. Please wait before initiating another checkout.',
});

const searchLimiter = createRateLimiter({
    name: 'product-search',
    windowMs: 60 * 1000,
    max: 120,
    envMaxKey: 'RATE_LIMIT_SEARCH_MAX',
    message: 'Too many product search requests. Please slow down.',
});

const geoLimiter = createRateLimiter({
    name: 'geo-shops',
    windowMs: 60 * 1000,
    max: 90,
    envMaxKey: 'RATE_LIMIT_GEO_MAX',
    skip: (req) => !(req.query && (req.query.lat !== undefined || req.query.lng !== undefined)),
    message: 'Too many geospatial shop queries. Please slow down.',
});

const uploadLimiter = createRateLimiter({
    name: 'upload',
    windowMs: 15 * 60 * 1000,
    max: 30,
    envMaxKey: 'RATE_LIMIT_UPLOAD_MAX',
    message: 'Upload rate limit exceeded. Please wait before uploading more files.',
});

const adminMutationLimiter = createRateLimiter({
    name: 'admin-mutation',
    windowMs: 5 * 60 * 1000,
    max: 80,
    envMaxKey: 'RATE_LIMIT_ADMIN_MAX',
    skip: (req) => req.method === 'GET' || req.method === 'HEAD',
    message: 'Administrative mutation rate limit exceeded.',
});

const analyticsLimiter = createRateLimiter({
    name: 'analytics',
    windowMs: 5 * 60 * 1000,
    max: 50,
    envMaxKey: 'RATE_LIMIT_ANALYTICS_MAX',
    message: 'Analytics rate limit exceeded. Please wait before refreshing metrics.',
});

module.exports = {
    rejectNoSqlInjection,
    validateObjectIdParam,
    sanitizeStringParam,
    isSafeAssetUrl,
    createRateLimiter,
    resetRateLimiters,
    authSyncLimiter,
    checkoutLimiter,
    searchLimiter,
    geoLimiter,
    uploadLimiter,
    adminMutationLimiter,
    analyticsLimiter,
};
