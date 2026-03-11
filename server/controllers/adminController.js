const User = require('../models/User');
const Shop = require('../models/Shop');
const Order = require('../models/Order');

// @desc    Get dashboard stats
// @route   GET /api/admin/stats
// @access  Private (Admin)
const getStats = async (req, res) => {
    try {
        const userCount = await User.countDocuments();
        const shopCount = await Shop.countDocuments();
        const verifiedShops = await Shop.countDocuments({ isVerified: true });
        const orders = await Order.find();
        const totalRevenue = orders.reduce((acc, order) => acc + (order.totalAmount || 0), 0);

        res.json({
            users: userCount,
            shops: shopCount,
            verifiedShops,
            orders: orders.length,
            revenue: totalRevenue
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Private (Admin)
const getAllUsers = async (req, res) => {
    try {
        const users = await User.find().select('-__v');
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update user role/status
// @route   PUT /api/admin/users/:id
// @access  Private (Admin)
const updateUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        user.role = req.body.role || user.role;
        user.name = req.body.name || user.name;
        
        await user.save();
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get all shops (for admin management)
// @route   GET /api/admin/shops
// @access  Private (Admin)
const getAllShops = async (req, res) => {
    try {
        const shops = await Shop.find().populate('owner', 'name email');
        res.json(shops);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Verify/Update shop
// @route   PUT /api/admin/shops/:id
// @access  Private (Admin)
const verifyShop = async (req, res) => {
    try {
        const shop = await Shop.findById(req.params.id);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        shop.isVerified = req.body.hasOwnProperty('isVerified') ? req.body.isVerified : shop.isVerified;
        
        await shop.save();
        res.json(shop);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Delete user
// @route   DELETE /api/admin/users/:id
// @access  Private (Admin)
const deleteUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });
        
        // Don't delete self
        if (user._id.toString() === req.user._id.toString()) {
            return res.status(400).json({ message: "You cannot delete your own admin account" });
        }

        await user.deleteOne();
        res.json({ message: 'User removed' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getStats,
    getAllUsers,
    updateUser,
    getAllShops,
    verifyShop,
    deleteUser
};
