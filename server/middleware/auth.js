const { admin } = require('../config/firebase');
const User = require('../models/User');

const protect = async (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];

            // Verify Firebase token
            const decodedToken = await admin.auth().verifyIdToken(token);

            // Find user in local DB
            let user = await User.findOne({ firebaseId: decodedToken.uid });

            if (!user) {
                // If user doesn't exist in DB yet, create a temporary user object or return error
                // For this app, we'll assume the client calls /auth/register first if user is new
                return res.status(401).json({ message: 'User not found in database. Please register.' });
            }

            req.user = user;
            next();
        } catch (error) {
            console.error('Auth Middleware Error:', error.message);
            res.status(401).json({
                message: 'Not authorized, token failed',
                debug: error.message
            });
        }
    }

    if (!token) {
        res.status(401).json({ message: 'Not authorized, no token' });
    }
};

const authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                message: `Role ${req.user.role} is not authorized to access this route`
            });
        }
        next();
    };
};

module.exports = { protect, authorize };
