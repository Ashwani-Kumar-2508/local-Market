const mongoose = require('mongoose');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Checkout = require('../models/Checkout');
const AuditLog = require('../models/AuditLog');
const { recordAuditLog } = require('../services/auditService');
const { acquireSystemLock, releaseSystemLock } = require('../models/SystemLock');
const { sanitizeStringParam } = require('../middleware/security');
const { fromPaise, toPaise } = require('../services/pricingService');

// @desc    Get admin platform overview stats
// @route   GET /api/admin/stats
// @access  Private (Admin)
const getStats = async (req, res) => {
    try {
        const [
            userCount,
            suspendedUsers,
            shopCount,
            pendingShops,
            approvedShops,
            suspendedShops,
            activeProducts,
            archivedProducts,
            orders,
            conflicts,
            recentLogs,
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ status: 'suspended' }),
            Shop.countDocuments(),
            Shop.countDocuments({ registrationStatus: 'pending' }),
            Shop.countDocuments({ $or: [{ registrationStatus: 'approved' }, { registrationStatus: { $exists: false } }] }),
            Shop.countDocuments({ registrationStatus: 'suspended' }),
            Product.countDocuments({ isActive: { $ne: false } }),
            Product.countDocuments({ isActive: false }),
            Order.find().select('totalAmount totalAmountPaise paymentStatus orderStatus'),
            Checkout.countDocuments({ paymentStatus: 'conflict_refund_required' }),
            AuditLog.find().populate('actor', 'name role').sort({ createdAt: -1 }).limit(10),
        ]);

        const paidOrders = orders.filter((o) => o.paymentStatus === 'paid');
        const totalRevenuePaise = paidOrders.reduce(
            (acc, o) => acc + (o.totalAmountPaise !== null && o.totalAmountPaise !== undefined ? o.totalAmountPaise : toPaise(o.totalAmount || 0)),
            0
        );
        const refundPendingCount = orders.filter((o) => o.paymentStatus === 'refund_pending').length;
        const cancellationRequestedCount = orders.filter((o) => o.orderStatus === 'cancellation-requested').length;

        return res.json({
            users: userCount,
            suspendedUsers,
            shops: shopCount,
            verifiedShops: approvedShops,
            pendingShops,
            approvedShops,
            suspendedShops,
            activeProducts,
            archivedProducts,
            orders: orders.length,
            paidOrders: paidOrders.length,
            revenue: fromPaise(totalRevenuePaise),
            revenuePaise: totalRevenuePaise,
            refundPendingCount,
            cancellationRequestedCount,
            paymentConflicts: conflicts,
            recentActivity: recentLogs,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get all users with optional search, role, and status filters
// @route   GET /api/admin/users
// @access  Private (Admin)
const getAllUsers = async (req, res) => {
    try {
        const search = sanitizeStringParam(req.query.search, 100);
        const role = sanitizeStringParam(req.query.role, 30) || 'all';
        const status = sanitizeStringParam(req.query.status, 30) || 'all';
        const query = {};
        if (role && role !== 'all') query.role = role;
        if (status && status !== 'all') {
            if (status === 'active') query.status = { $ne: 'suspended' };
            else query.status = status;
        }
        if (search.trim()) {
            const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.$or = [
                { name: { $regex: escaped, $options: 'i' } },
                { email: { $regex: escaped, $options: 'i' } },
            ];
        }

        const users = await User.find(query).select('-__v').sort({ createdAt: -1 }).limit(100);
        return res.json(users);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Update user role or suspension status
// @route   PUT /api/admin/users/:id
// @access  Private (Admin)
const updateUser = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid user ID' });
    }

    let adminLock = null;
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        if (user._id.toString() === req.user._id.toString() && req.body.status === 'suspended') {
            return res.status(400).json({ message: 'You cannot suspend your own admin account' });
        }

        const touchesAdminRoster =
            user.role === 'admin' &&
            ((req.body.role && req.body.role !== 'admin') || req.body.status === 'suspended');

        if (touchesAdminRoster) {
            adminLock = await acquireSystemLock('admin_roster_mutation', 10000);
            if (!adminLock) {
                return res.status(409).json({
                    message: 'Another administrator roster change is in progress; please retry.',
                });
            }
        }

        const changes = {};
        if (req.body.role && ['customer', 'shop-owner', 'admin'].includes(req.body.role) && req.body.role !== user.role) {
            if (user._id.toString() === req.user._id.toString() && req.body.role !== 'admin') {
                return res.status(400).json({ message: 'You cannot demote your own admin account' });
            }
            if (user.role === 'admin' && req.body.role !== 'admin') {
                const otherAdmins = await User.countDocuments({
                    role: 'admin',
                    status: { $ne: 'suspended' },
                    _id: { $ne: user._id },
                });
                if (otherAdmins === 0) {
                    return res.status(400).json({ message: 'Cannot demote the last active administrator' });
                }
            }
            changes.role = { from: user.role, to: req.body.role };
            user.role = req.body.role;
        }

        if (req.body.name) {
            user.name = String(req.body.name).trim().slice(0, 120);
        }

        if (req.body.status && ['active', 'suspended'].includes(req.body.status) && req.body.status !== user.status) {
            if (user.role === 'admin' && req.body.status === 'suspended') {
                const otherAdmins = await User.countDocuments({
                    role: 'admin',
                    status: { $ne: 'suspended' },
                    _id: { $ne: user._id },
                });
                if (otherAdmins === 0) {
                    return res.status(400).json({ message: 'Cannot suspend the last active administrator' });
                }
            }
            changes.status = { from: user.status, to: req.body.status };
            user.status = req.body.status;
            if (req.body.status === 'suspended') {
                user.suspensionReason = String(req.body.reason || 'Suspended by administrator').trim().slice(0, 300);
                user.suspendedAt = new Date();
                changes.reason = user.suspensionReason;
            } else {
                user.suspensionReason = '';
                user.suspendedAt = null;
            }
        }

        // Write critical audit log BEFORE committing entity mutation so failed audit persistence
        // never leaves an un-audited change persisted in standalone MongoDB.
        let auditEntry = null;
        if (changes.status) {
            auditEntry = await recordAuditLog({
                actor: req.user,
                action: user.status === 'suspended' ? 'user.suspended' : 'user.reactivated',
                resourceType: 'user',
                resourceId: user._id,
                changes,
                critical: true,
            });
        } else if (Object.keys(changes).length > 0) {
            auditEntry = await recordAuditLog({
                actor: req.user,
                action: 'user.updated',
                resourceType: 'user',
                resourceId: user._id,
                changes,
                critical: true,
            });
        }

        try {
            await user.save();
        } catch (saveErr) {
            if (auditEntry?._id) {
                await AuditLog.updateOne({ _id: auditEntry._id }, { $set: { outcome: 'failure' } }).catch(() => {});
            }
            throw saveErr;
        }

        return res.json(user);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    } finally {
        await releaseSystemLock(adminLock);
    }
};

// @desc    Get all shops with product & order summaries
// @route   GET /api/admin/shops
// @access  Private (Admin)
const getAllShops = async (req, res) => {
    try {
        const { search = '', status = 'all' } = req.query;
        const query = {};
        if (status && status !== 'all') {
            if (status === 'approved') {
                query.$or = [{ registrationStatus: 'approved' }, { registrationStatus: { $exists: false } }];
            } else {
                query.registrationStatus = status;
            }
        }
        if (search.trim()) {
            const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.name = { $regex: escaped, $options: 'i' };
        }

        const shops = await Shop.find(query).populate('owner', 'name email status').sort({ createdAt: -1 }).limit(100);
        const shopIds = shops.map((s) => s._id);

        const [productCounts, orderCounts] = await Promise.all([
            Product.aggregate([
                { $match: { shop: { $in: shopIds } } },
                { $group: { _id: '$shop', total: { $sum: 1 }, active: { $sum: { $cond: [{ $ne: ['$isActive', false] }, 1, 0] } } } },
            ]),
            Order.aggregate([
                { $match: { shop: { $in: shopIds } } },
                { $group: { _id: '$shop', totalOrders: { $sum: 1 }, paidOrders: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, 1, 0] } } } },
            ]),
        ]);

        const prodMap = new Map(productCounts.map((p) => [String(p._id), p]));
        const ordMap = new Map(orderCounts.map((o) => [String(o._id), o]));

        const enriched = shops.map((shop) => {
            const obj = shop.toObject();
            const pStats = prodMap.get(String(shop._id));
            const oStats = ordMap.get(String(shop._id));
            obj.productSummary = { total: pStats?.total || 0, active: pStats?.active || 0 };
            obj.orderSummary = { total: oStats?.totalOrders || 0, paid: oStats?.paidOrders || 0 };
            return obj;
        });

        return res.json(enriched);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Review shop registration (approve, reject, suspend, reactivate)
// @route   PUT /api/admin/shops/:id/review
// @access  Private (Admin)
const reviewShop = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    const { action, reason = '' } = req.body;
    if (!['approve', 'reject', 'suspend', 'reactivate'].includes(action)) {
        return res.status(400).json({ message: 'Valid action (approve, reject, suspend, reactivate) is required' });
    }

    try {
        const shop = await Shop.findById(req.params.id);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        const previousStatus = shop.registrationStatus || 'approved';
        const cleanReason = String(reason || '').trim();

        if ((action === 'reject' || action === 'suspend') && !cleanReason) {
            return res.status(400).json({ message: `A reason is required to ${action} a shop` });
        }

        if (action === 'approve' || action === 'reactivate') {
            shop.registrationStatus = 'approved';
            shop.isVerified = true;
            shop.isActive = true;
            shop.rejectionReason = '';
            shop.suspensionReason = '';
        } else if (action === 'reject') {
            shop.registrationStatus = 'rejected';
            shop.isVerified = false;
            shop.rejectionReason = cleanReason;
        } else if (action === 'suspend') {
            shop.registrationStatus = 'suspended';
            shop.isVerified = false;
            shop.isActive = false;
            shop.suspensionReason = cleanReason;
        }

        shop.reviewedBy = req.user._id;
        shop.reviewedAt = new Date();

        const auditEntry = await recordAuditLog({
            actor: req.user,
            action: `shop.${action}`,
            resourceType: 'shop',
            resourceId: shop._id,
            changes: {
                from: previousStatus,
                to: shop.registrationStatus,
                ...(cleanReason ? { reason: cleanReason } : {}),
            },
            critical: true,
        });

        try {
            await shop.save();
        } catch (saveErr) {
            if (auditEntry?._id) {
                await AuditLog.updateOne({ _id: auditEntry._id }, { $set: { outcome: 'failure' } }).catch(() => {});
            }
            throw saveErr;
        }

        return res.json(shop);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Legacy verifyShop endpoint preserved with audit logging
// @route   PUT /api/admin/shops/:id
// @access  Private (Admin)
const verifyShop = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    try {
        const shop = await Shop.findById(req.params.id);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        if (Object.prototype.hasOwnProperty.call(req.body, 'isVerified')) {
            shop.isVerified = Boolean(req.body.isVerified);
            if (shop.isVerified && shop.registrationStatus === 'pending') {
                shop.registrationStatus = 'approved';
            }
        }
        await shop.save();

        await recordAuditLog({
            actor: req.user,
            action: shop.isVerified ? 'shop.approve' : 'shop.unverify',
            resourceType: 'shop',
            resourceId: shop._id,
            changes: { isVerified: shop.isVerified, registrationStatus: shop.registrationStatus },
        });

        return res.json(shop);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get all products for admin moderation
// @route   GET /api/admin/products
// @access  Private (Admin)
const getAllProductsAdmin = async (req, res) => {
    try {
        const { search = '', status = 'all', category = 'All' } = req.query;
        const query = {};
        if (status === 'active') query.isActive = { $ne: false };
        else if (status === 'archived') query.isActive = false;

        if (category && category !== 'All') query.category = category;
        if (search.trim()) {
            const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.name = { $regex: escaped, $options: 'i' };
        }

        const products = await Product.find(query).populate('shop', 'name registrationStatus').sort({ createdAt: -1 }).limit(100);
        return res.json(products);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Moderate product (archive / restore while preserving order history)
// @route   PATCH /api/admin/products/:id/moderate
// @access  Private (Admin)
const moderateProduct = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid product ID' });
    }

    try {
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ message: 'Product not found' });

        const archive = Boolean(req.body.archive);
        const reason = String(req.body.reason || '').trim();

        product.isActive = !archive;
        if (archive) {
            product.archivedAt = new Date();
            product.archivedBy = req.user._id;
            product.archiveReason = reason || 'Archived by administrator';
        } else {
            product.archivedAt = null;
            product.archivedBy = null;
            product.archiveReason = '';
        }
        const auditEntry = await recordAuditLog({
            actor: req.user,
            action: archive ? 'product.archived' : 'product.restored',
            resourceType: 'product',
            resourceId: product._id,
            changes: { isActive: product.isActive, ...(reason ? { reason } : {}) },
            critical: true,
        });

        try {
            await product.save();
        } catch (saveErr) {
            if (auditEntry?._id) {
                await AuditLog.updateOne({ _id: auditEntry._id }, { $set: { outcome: 'failure' } }).catch(() => {});
            }
            throw saveErr;
        }

        return res.json(product);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Admin order & payment conflict oversight
// @route   GET /api/admin/orders
// @access  Private (Admin)
const getAllOrdersAdmin = async (req, res) => {
    try {
        const { paymentStatus = 'all', orderStatus = 'all', search = '' } = req.query;
        const query = {};
        if (paymentStatus && paymentStatus !== 'all') query.paymentStatus = paymentStatus;
        if (orderStatus && orderStatus !== 'all') query.orderStatus = orderStatus;
        if (search.trim()) {
            const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.checkoutReference = { $regex: escaped, $options: 'i' };
        }

        const [orders, conflictCheckouts] = await Promise.all([
            Order.find(query)
                .populate('user', 'name email')
                .populate('shop', 'name')
                .sort({ createdAt: -1 })
                .limit(100),
            Checkout.find({ paymentStatus: 'conflict_refund_required' })
                .populate('user', 'name email')
                .sort({ updatedAt: -1 }),
        ]);

        return res.json({ orders, conflictCheckouts });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Read-only audit log query
// @route   GET /api/admin/audit-logs
// @access  Private (Admin)
const getAuditLogs = async (req, res) => {
    try {
        const { resourceType = 'all', action = '' } = req.query;
        const query = {};
        if (resourceType && resourceType !== 'all') query.resourceType = resourceType;
        if (action.trim()) {
            const escaped = action.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.action = { $regex: escaped, $options: 'i' };
        }

        const logs = await AuditLog.find(query)
            .populate('actor', 'name email role')
            .sort({ createdAt: -1 })
            .limit(100);

        return res.json(logs);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Delete user (cannot delete self)
// @route   DELETE /api/admin/users/:id
// @access  Private (Admin)
const deleteUser = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid user ID' });
    }

    let adminLock = null;
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        if (user._id.toString() === req.user._id.toString()) {
            return res.status(400).json({ message: 'You cannot delete your own admin account' });
        }

        if (user.role === 'admin') {
            adminLock = await acquireSystemLock('admin_roster_mutation', 10000);
            if (!adminLock) {
                return res.status(409).json({
                    message: 'Another administrator roster change is in progress; please retry.',
                });
            }
            const otherAdmins = await User.countDocuments({
                role: 'admin',
                status: { $ne: 'suspended' },
                _id: { $ne: user._id },
            });
            if (otherAdmins === 0) {
                return res.status(400).json({ message: 'Cannot delete the last active administrator' });
            }
        }

        const auditEntry = await recordAuditLog({
            actor: req.user,
            action: 'user.deleted',
            resourceType: 'user',
            resourceId: user._id,
            changes: { deletedRole: user.role },
            critical: true,
        });

        try {
            await user.deleteOne();
        } catch (delErr) {
            if (auditEntry?._id) {
                await AuditLog.updateOne({ _id: auditEntry._id }, { $set: { outcome: 'failure' } }).catch(() => {});
            }
            throw delErr;
        }
        return res.json({ message: 'User removed' });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    } finally {
        await releaseSystemLock(adminLock);
    }
};

module.exports = {
    getStats,
    getAllUsers,
    updateUser,
    getAllShops,
    reviewShop,
    verifyShop,
    getAllProductsAdmin,
    moderateProduct,
    getAllOrdersAdmin,
    getAuditLogs,
    deleteUser,
};
