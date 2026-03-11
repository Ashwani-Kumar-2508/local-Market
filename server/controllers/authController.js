const User = require('../models/User');

// @desc    Register a new user or sync existing Firebase user
// @route   POST /api/auth/sync
// @access  Public
const syncUser = async (req, res) => {
    const { firebaseId, email, name, role } = req.body;

    // Security: Prevent self-promotion to admin
    const allowedRoles = ['customer', 'shop-owner'];
    const safeRole = (role && allowedRoles.includes(role)) ? role : null;

    try {
        let user = await User.findOne({ firebaseId });

        if (user) {
            // Update existing user if needed
            user.name = name || user.name;
            // Only update role if it's a safe role AND user is not already an admin
            if (safeRole && user.role !== 'admin') user.role = safeRole;
            await user.save();
            return res.status(200).json(user);
        }

        user = await User.create({
            firebaseId,
            email,
            name,
            role: safeRole || 'customer'
        });

        res.status(201).json(user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { syncUser };
