const User = require('../models/User');
const { verifyFirebaseBearerToken } = require('../middleware/auth');

// @desc    Register a new user or sync existing Firebase user
// @route   POST /api/auth/sync
// @access  Private (requires valid Firebase ID token)
const syncUser = async (req, res) => {
    let decodedToken;
    try {
        decodedToken = await verifyFirebaseBearerToken(req);
    } catch (error) {
        return res.status(error.statusCode || 401).json({ message: error.message || 'Not authorized' });
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const requestedRole = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    const firebaseId = decodedToken.uid;
    const email = decodedToken.email || (typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 160) : '');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ message: 'Valid authenticated email is required' });
    }

    // Security: Only explicit initial registration can choose between customer and shop-owner.
    // Self-assignment to admin is always forbidden.
    const allowedSelfRoles = ['customer', 'shop-owner'];
    const safeRole = allowedSelfRoles.includes(requestedRole) ? requestedRole : null;

    try {
        let user = await User.findOne({ firebaseId });

        if (user) {
            if (user.status === 'suspended') {
                return res.status(403).json({
                    message: user.suspensionReason
                        ? `Account suspended: ${user.suspensionReason}`
                        : 'Account is suspended',
                });
            }

            if (requestedRole === 'admin' && user.role !== 'admin') {
                return res.status(403).json({ message: 'Self-assignment of administrator role is forbidden' });
            }

            // Strictly immutable role once persisted: never allow elapsed-time or post-creation role switching via /sync
            if (requestedRole && requestedRole !== user.role) {
                return res.status(403).json({
                    message: 'Account role cannot be switched after registration',
                });
            }

            if (rawName) user.name = rawName;
            await user.save();
            return res.status(200).json(user);
        }

        user = await User.create({
            firebaseId,
            email,
            name: rawName || decodedToken.name || email.split('@')[0],
            role: safeRole || 'customer',
            status: 'active',
        });

        return res.status(201).json(user);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = { syncUser };
