const { admin, assertSafeAuthConfig } = require('../config/firebase');
const User = require('../models/User');

const extractBearerToken = (req) => {
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        return req.headers.authorization.split(' ')[1];
    }
    return null;
};

const verifyFirebaseBearerToken = async (req) => {
    assertSafeAuthConfig();
    const token = extractBearerToken(req);
    if (!token) {
        const err = new Error('Not authorized, no token');
        err.statusCode = 401;
        throw err;
    }

    const decodedToken = await admin.auth().verifyIdToken(token);
    if (!decodedToken || !decodedToken.uid) {
        const err = new Error('Not authorized, invalid token payload');
        err.statusCode = 401;
        throw err;
    }

    return decodedToken;
};

const protect = async (req, res, next) => {
    try {
        const decodedToken = await verifyFirebaseBearerToken(req);
        const user = await User.findOne({ firebaseId: decodedToken.uid });

        if (!user) {
            return res.status(401).json({ message: 'User not found in database. Please register.' });
        }

        if (user.status === 'suspended') {
            const isReadOnlyOrders = req.method === 'GET' && req.originalUrl.startsWith('/api/orders/my');
            if (!isReadOnlyOrders) {
                return res.status(403).json({
                    message: user.suspensionReason
                        ? `Account suspended: ${user.suspensionReason}`
                        : 'Account is suspended',
                });
            }
        }

        req.user = user;
        req.authClaims = decodedToken;
        next();
    } catch (error) {
        const status = error.statusCode || 401;
        return res.status(status).json({
            message: status === 401 && error.message === 'Not authorized, no token'
                ? error.message
                : 'Not authorized, token failed',
        });
    }
};

const authorize = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({
                message: `Role ${req.user?.role || 'unknown'} is not authorized to access this route`,
            });
        }
        next();
    };
};

module.exports = { protect, authorize, verifyFirebaseBearerToken, extractBearerToken };
