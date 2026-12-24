const mongoose = require('mongoose');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { PUBLIC_SHOP_FILTER, isShopPubliclyVisible } = require('../services/shopVisibility');
const { recordAuditLog } = require('../services/auditService');
const { fromPaise, toPaise } = require('../services/pricingService');
const { verifyFirebaseBearerToken } = require('../middleware/auth');
const { isSafeAssetUrl } = require('../middleware/security');
const User = require('../models/User');

const parseAndValidateCoordinates = (coordsInput, { allowZeroForDraft = false } = {}) => {
    if (!Array.isArray(coordsInput) || coordsInput.length !== 2) {
        if (allowZeroForDraft) return [0, 0];
        const err = new Error('Geographic coordinates [longitude, latitude] are required');
        err.statusCode = 400;
        throw err;
    }

    const lng = Number(coordsInput[0]);
    const lat = Number(coordsInput[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
        const err = new Error('Geographic coordinates must be valid numbers');
        err.statusCode = 400;
        throw err;
    }
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
        const err = new Error('Longitude must be between -180 and 180, latitude between -90 and 90');
        err.statusCode = 400;
        throw err;
    }
    if (lng === 0 && lat === 0 && !allowZeroForDraft) {
        const err = new Error('Please place your shop pin on the map or enter valid non-zero coordinates');
        err.statusCode = 400;
        throw err;
    }
    return [lng, lat];
};

const validateShopOnboardingInput = (body = {}, { isDraft = false } = {}) => {
    const errors = [];
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const category = String(body.category || '').trim();
    const contactPhone = String(body.contactPhone || '').trim();
    const contactEmail = String(body.contactEmail || '').trim();
    const openingHours = String(body.openingHours || '').trim();
    const rawImage = String(body.image || '').trim();
    if (rawImage && !isSafeAssetUrl(rawImage)) {
        errors.push('Shop image URL must use http(s) or a valid local asset path');
    }
    const image = rawImage || '/demo/fallback-shop.svg';
    const address = body.address || {};
    const street = String(address.street || '').trim();
    const city = String(address.city || '').trim();
    const state = String(address.state || '').trim();
    const zipCode = String(address.zipCode || '').trim();

    if (name.length < 2) errors.push('Shop name must be at least 2 characters');
    if (!isDraft) {
        if (description.length < 10) errors.push('Business description must be at least 10 characters');
        if (!category) errors.push('Shop category is required');
        if (!contactPhone && !contactEmail) errors.push('Owner contact phone or email is required');
        if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) errors.push('Contact email format is invalid');
        if (!street || !city || !state || !zipCode) errors.push('Complete business address (street, city, state, postal code) is required');
        if (!openingHours) errors.push('Opening hours are required');
    }

    const pickup = body.fulfilmentOptions?.pickup !== undefined ? Boolean(body.fulfilmentOptions.pickup) : true;
    const delivery = body.fulfilmentOptions?.delivery !== undefined ? Boolean(body.fulfilmentOptions.delivery) : true;
    if (!isDraft && !pickup && !delivery) {
        errors.push('Select at least one fulfilment method (pickup or delivery)');
    }

    if (errors.length > 0) {
        const err = new Error(errors.join('; '));
        err.statusCode = 400;
        throw err;
    }

    const coords = parseAndValidateCoordinates(address.location?.coordinates, { allowZeroForDraft: isDraft });

    return {
        name,
        description: description || 'Draft storefront description',
        category: category || 'Groceries',
        contactPhone,
        contactEmail,
        openingHours,
        fulfilmentOptions: { pickup, delivery },
        image,
        address: {
            street,
            city,
            state,
            zipCode,
            location: {
                type: 'Point',
                coordinates: coords,
            },
        },
    };
};

// @desc    Get all publicly visible approved & active shops
// @route   GET /api/shops
// @access  Public
const getShops = async (req, res) => {
    try {
        const { lat, lng, radius = 5000 } = req.query;
        const query = { ...PUBLIC_SHOP_FILTER };

        if (lat !== undefined || lng !== undefined) {
            const parsedLat = Number(lat);
            const parsedLng = Number(lng);
            if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || parsedLat < -90 || parsedLat > 90 || parsedLng < -180 || parsedLng > 180) {
                return res.status(400).json({ message: 'Valid lat [-90..90] and lng [-180..180] are required for location filtering' });
            }
            const parsedRadius = parseInt(radius, 10);
            const clampedRadius = Number.isFinite(parsedRadius)
                ? Math.min(50000, Math.max(100, parsedRadius))
                : 5000;
            query['address.location'] = {
                $near: {
                    $geometry: {
                        type: 'Point',
                        coordinates: [parsedLng, parsedLat],
                    },
                    $maxDistance: clampedRadius,
                },
            };
        }

        const shops = await Shop.find(query).limit(100);
        return res.json(shops);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get logged-in seller's shops (all statuses)
// @route   GET /api/shops/mine
// @access  Private (Shop Owner)
const getMyShops = async (req, res) => {
    try {
        const shops = await Shop.find({ owner: req.user._id }).sort({ createdAt: -1 });
        return res.json(shops);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get single shop (public sees approved/active; owner/admin can preview own/any)
// @route   GET /api/shops/:id
// @access  Public / Optional Owner
const getShopById = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    try {
        const shop = await Shop.findById(req.params.id).populate('owner', 'name email');
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        if (isShopPubliclyVisible(shop)) {
            return res.json(shop);
        }

        // Allow owning shop-owner or admin to inspect non-public shops
        try {
            const decoded = await verifyFirebaseBearerToken(req);
            const viewer = await User.findOne({ firebaseId: decoded.uid });
            if (
                viewer &&
                (viewer.role === 'admin' || shop.owner?._id?.toString() === viewer._id.toString())
            ) {
                return res.json(shop);
            }
        } catch {
            // Unauthenticated viewer cannot inspect pending/rejected/suspended shop
        }

        return res.status(404).json({ message: 'Shop is currently unavailable' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Register a shop (draft or pending admin approval)
// @route   POST /api/shops
// @access  Private (Shop Owner)
const registerShop = async (req, res) => {
    try {
        const isDraft = req.body.registrationStatus === 'draft' || req.body.isDraft === true;
        const validated = validateShopOnboardingInput(req.body, { isDraft });

        const shop = await Shop.create({
            owner: req.user._id,
            ...validated,
            registrationStatus: isDraft ? 'draft' : 'pending',
            isVerified: false,
            isActive: true,
            isPaused: false,
        });

        await recordAuditLog({
            actor: req.user,
            action: isDraft ? 'shop.draft_created' : 'shop.submitted_for_approval',
            resourceType: 'shop',
            resourceId: shop._id,
            changes: { registrationStatus: shop.registrationStatus, name: shop.name },
        });

        return res.status(201).json(shop);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

// @desc    Update shop (owner only; cannot self-approve or un-suspend)
// @route   PUT /api/shops/:id
// @access  Private (Owner only)
const updateShop = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    try {
        const shop = await Shop.findById(req.params.id);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        if (shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        if (shop.registrationStatus === 'suspended' && req.body.isPaused === false) {
            return res.status(403).json({ message: 'Suspended shops cannot be reactivated by the seller' });
        }

        // Handle explicit pause toggle cleanly even without full form resubmission
        if (
            Object.keys(req.body).length === 1 &&
            Object.prototype.hasOwnProperty.call(req.body, 'isPaused')
        ) {
            if (shop.registrationStatus !== 'approved') {
                return res.status(400).json({ message: 'Only approved shops can be paused or resumed' });
            }
            shop.isPaused = Boolean(req.body.isPaused);
            await shop.save();
            await recordAuditLog({
                actor: req.user,
                action: shop.isPaused ? 'shop.paused' : 'shop.resumed',
                resourceType: 'shop',
                resourceId: shop._id,
                changes: { isPaused: shop.isPaused },
            });
            return res.json(shop);
        }

        const requestedDraft = req.body.registrationStatus === 'draft' || req.body.isDraft === true;
        const submitForReview = req.body.submitForReview === true || req.body.registrationStatus === 'pending';
        const isDraft = requestedDraft && !submitForReview;

        const mergedInput = {
            name: req.body.name ?? shop.name,
            description: req.body.description ?? shop.description,
            category: req.body.category ?? shop.category,
            contactPhone: req.body.contactPhone ?? shop.contactPhone,
            contactEmail: req.body.contactEmail ?? shop.contactEmail,
            openingHours: req.body.openingHours ?? shop.openingHours,
            fulfilmentOptions: req.body.fulfilmentOptions ?? shop.fulfilmentOptions,
            image: req.body.image ?? shop.image,
            address: {
                ...(shop.address?.toObject ? shop.address.toObject() : shop.address),
                ...(req.body.address || {}),
            },
        };

        const validated = validateShopOnboardingInput(mergedInput, { isDraft });
        Object.assign(shop, validated);

        if (Object.prototype.hasOwnProperty.call(req.body, 'isPaused') && shop.registrationStatus === 'approved') {
            shop.isPaused = Boolean(req.body.isPaused);
        }

        // Sellers cannot self-approve; rejected/draft shops move to pending when submitted
        if (submitForReview && ['draft', 'rejected'].includes(shop.registrationStatus)) {
            shop.registrationStatus = 'pending';
            shop.rejectionReason = '';
        } else if (requestedDraft && shop.registrationStatus === 'draft') {
            shop.registrationStatus = 'draft';
        }

        await shop.save();
        await recordAuditLog({
            actor: req.user,
            action: 'shop.updated',
            resourceType: 'shop',
            resourceId: shop._id,
            changes: { registrationStatus: shop.registrationStatus, isPaused: shop.isPaused },
        });

        return res.json(shop);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

// @desc    Backend-derived seller analytics (with optional shopId, startDate, endDate)
// @route   GET /api/shops/analytics/summary
// @access  Private (Shop Owner)
const getSellerAnalytics = async (req, res) => {
    try {
        const { shopId, startDate, endDate } = req.query;
        const ownedShops = await Shop.find({ owner: req.user._id });
        const ownedIds = ownedShops.map((s) => s._id);

        if (shopId) {
            if (!mongoose.Types.ObjectId.isValid(shopId)) {
                return res.status(400).json({ message: 'Invalid shopId' });
            }
            const ownsRequested = ownedIds.some((id) => id.toString() === shopId);
            if (!ownsRequested) {
                return res.status(403).json({ message: 'Not authorized to view analytics for this shop' });
            }
        }

        const targetShopIds = shopId ? [new mongoose.Types.ObjectId(shopId)] : ownedIds;
        const targetShops = shopId
            ? ownedShops.filter((s) => s._id.toString() === shopId)
            : ownedShops;

        const products = await Product.find({ shop: { $in: targetShopIds } });
        const activeProducts = products.filter((p) => p.isActive !== false);
        const availableInventory = activeProducts.reduce((sum, p) => sum + Number(p.stock || 0), 0);
        const reservedInventory = activeProducts.reduce((sum, p) => sum + Number(p.reservedStock || 0), 0);
        const lowStockProducts = activeProducts.filter(
            (p) => Number(p.stock || 0) <= Number(p.lowStockThreshold ?? 5)
        ).length;

        const orderQuery = { shop: { $in: targetShopIds } };
        if (startDate || endDate) {
            orderQuery.createdAt = {};
            if (startDate) {
                const start = new Date(startDate);
                if (!Number.isNaN(start.getTime())) orderQuery.createdAt.$gte = start;
            }
            if (endDate) {
                const end = new Date(endDate);
                if (!Number.isNaN(end.getTime())) {
                    end.setHours(23, 59, 59, 999);
                    orderQuery.createdAt.$lte = end;
                }
            }
            if (Object.keys(orderQuery.createdAt).length === 0) delete orderQuery.createdAt;
        }

        const orders = await Order.find(orderQuery).populate('user', 'name').sort({ createdAt: -1 });

        const orderPaise = (o) => (o.totalAmountPaise !== null && o.totalAmountPaise !== undefined
            ? Number(o.totalAmountPaise)
            : toPaise(o.totalAmount || 0));

        const paidOrders = orders.filter((o) =>
            ['paid', 'refund_pending', 'partially_refunded', 'refunded'].includes(o.paymentStatus)
        );
        const grossPaidOrderValuePaise = paidOrders.reduce((sum, o) => sum + orderPaise(o), 0);
        const refundPendingValuePaise = orders
            .filter((o) => o.paymentStatus === 'refund_pending')
            .reduce((sum, o) => sum + Math.max(0, orderPaise(o) - Number(o.refundedAmountPaise || 0)), 0);
        const refundedValuePaise = orders
            .filter((o) => ['refunded', 'partially_refunded'].includes(o.paymentStatus))
            .reduce((sum, o) => {
                const explicit = Number(o.refundedAmountPaise || 0);
                if (explicit > 0) return sum + Math.min(orderPaise(o), explicit);
                return o.paymentStatus === 'refunded' ? sum + orderPaise(o) : sum;
            }, 0);
        const netPaidOrderValuePaise = Math.max(0, grossPaidOrderValuePaise - refundedValuePaise);

        // Sales trend across actual dates in range (last 7 days default if no dates supplied)
        const rangeEnd = endDate ? new Date(endDate) : new Date();
        const rangeStart = startDate ? new Date(startDate) : new Date(rangeEnd.getTime() - 6 * 24 * 60 * 60 * 1000);
        const trendBuckets = [];
        const cursor = new Date(rangeStart);
        cursor.setHours(0, 0, 0, 0);
        const endDay = new Date(rangeEnd);
        endDay.setHours(0, 0, 0, 0);

        let guard = 0;
        while (cursor <= endDay && guard < 31) {
            const key = cursor.toISOString().slice(0, 10);
            const label = cursor.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            const dayOrders = orders.filter((o) => {
                if (o.paymentStatus !== 'paid') return false;
                return new Date(o.createdAt).toISOString().slice(0, 10) === key;
            });
            const dayPaise = dayOrders.reduce((sum, o) => sum + orderPaise(o), 0);
            trendBuckets.push({
                date: key,
                name: label,
                orders: dayOrders.length,
                grossPaidInr: fromPaise(dayPaise),
            });
            cursor.setDate(cursor.getDate() + 1);
            guard += 1;
        }

        // Best-selling products from paid non-cancelled orders
        const salesByProduct = new Map();
        for (const order of orders) {
            if (order.paymentStatus !== 'paid' || order.orderStatus === 'cancelled') continue;
            for (const item of order.items || []) {
                const pid = String(item.product);
                const prev = salesByProduct.get(pid) || {
                    productId: pid,
                    name: item.name || 'Product',
                    unitsSold: 0,
                    grossOrderValuePaise: 0,
                };
                prev.unitsSold += Number(item.quantity || 0);
                prev.grossOrderValuePaise += item.lineTotalPaise !== undefined
                    ? Number(item.lineTotalPaise)
                    : toPaise((item.price || 0) * (item.quantity || 0));
                salesByProduct.set(pid, prev);
            }
        }

        const bestSellingProducts = Array.from(salesByProduct.values())
            .sort((a, b) => b.unitsSold - a.unitsSold)
            .slice(0, 5)
            .map((entry) => ({
                ...entry,
                grossOrderValue: fromPaise(entry.grossOrderValuePaise),
            }));

        return res.json({
            summary: {
                totalShops: targetShops.length,
                activeShops: targetShops.filter((s) => isShopPubliclyVisible(s)).length,
                activeProducts: activeProducts.length,
                archivedProducts: products.length - activeProducts.length,
                availableInventory,
                reservedInventory,
                lowStockProducts,
                totalOrders: orders.length,
                pendingOrders: orders.filter((o) => o.paymentStatus === 'pending').length,
                ordersAwaitingFulfilment: orders.filter(
                    (o) => o.paymentStatus === 'paid' && ['placed', 'processing'].includes(o.orderStatus)
                ).length,
                completedOrders: orders.filter((o) => o.orderStatus === 'delivered').length,
                cancelledOrders: orders.filter((o) => o.orderStatus === 'cancelled').length,
                refundRequiredOrders: orders.filter((o) => o.paymentStatus === 'refund_pending').length,
                grossPaidOrderValuePaise,
                grossPaidOrderValue: fromPaise(grossPaidOrderValuePaise),
                refundPendingValuePaise,
                refundPendingValue: fromPaise(refundPendingValuePaise),
                refundedValuePaise,
                refundedValue: fromPaise(refundedValuePaise),
                netPaidOrderValuePaise,
                netPaidOrderValue: fromPaise(netPaidOrderValuePaise),
            },
            settlementNote: 'Payments shown reflect platform-collected Stripe test orders. Seller payout settlement (Stripe Connect) is not implemented.',
            salesTrend: trendBuckets,
            bestSellingProducts,
            recentOrders: orders.slice(0, 5),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getShops,
    getMyShops,
    getShopById,
    registerShop,
    updateShop,
    getSellerAnalytics,
    parseAndValidateCoordinates,
};
