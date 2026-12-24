const mongoose = require('mongoose');
const Product = require('../models/Product');
const Shop = require('../models/Shop');
const Order = require('../models/Order');
const Checkout = require('../models/Checkout');
const { PUBLIC_SHOP_FILTER, isShopPubliclyVisible } = require('../services/shopVisibility');
const { recordAuditLog } = require('../services/auditService');
const { isSafeAssetUrl, sanitizeStringParam } = require('../middleware/security');

const validateProductPayload = (body = {}, { partial = false } = {}) => {
    const errors = [];
    const result = {};

    if (!partial || body.name !== undefined) {
        const name = String(body.name || '').trim();
        if (name.length < 2) errors.push('Product name must be at least 2 characters');
        else result.name = name;
    }

    if (!partial || body.description !== undefined) {
        const description = String(body.description || '').trim();
        if (description.length < 3) errors.push('Product description is required');
        else result.description = description;
    }

    if (!partial || body.category !== undefined) {
        const category = String(body.category || '').trim();
        if (!category) errors.push('Product category is required');
        else result.category = category;
    }

    if (!partial || body.price !== undefined) {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price < 0) {
            errors.push('Product price must be a non-negative number');
        } else {
            result.price = Number(price.toFixed(2));
        }
    }

    if (!partial || body.stock !== undefined) {
        const stock = Number(body.stock);
        if (!Number.isInteger(stock) || stock < 0) {
            errors.push('Available stock must be a non-negative integer');
        } else {
            result.stock = stock;
        }
    }

    if (body.lowStockThreshold !== undefined) {
        const threshold = Number(body.lowStockThreshold);
        if (!Number.isInteger(threshold) || threshold < 0) {
            errors.push('Low-stock threshold must be a non-negative integer');
        } else {
            result.lowStockThreshold = threshold;
        }
    }

    if (body.image !== undefined) {
        const rawImage = String(body.image || '').trim();
        if (rawImage && !isSafeAssetUrl(rawImage)) {
            errors.push('Product image URL must use http(s) or a valid local asset path');
        } else {
            result.image = rawImage || '/demo/fallback-product.svg';
        }
    }
    if (Array.isArray(body.images)) {
        const cleanedImages = body.images.slice(0, 10).map((u) => String(u).trim()).filter(Boolean);
        if (cleanedImages.some((u) => !isSafeAssetUrl(u))) {
            errors.push('All gallery image URLs must use http(s) or valid local asset paths');
        } else {
            result.images = cleanedImages;
        }
    }

    if (errors.length > 0) {
        const err = new Error(errors.join('; '));
        err.statusCode = 400;
        throw err;
    }
    return result;
};

// @desc    Get active products for a publicly visible shop
// @route   GET /api/products/shop/:shopId
// @access  Public
const getProductsByShop = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.shopId)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    try {
        const shop = await Shop.findById(req.params.shopId);
        if (!shop || !isShopPubliclyVisible(shop)) {
            return res.json([]);
        }
        const products = await Product.find({
            shop: req.params.shopId,
            isActive: { $ne: false },
        });
        return res.json(products);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Seller inventory list with search, filters, sorting, pagination & fulfilled counts
// @route   GET /api/products/mine
// @access  Private (Shop Owner)
const getMyProducts = async (req, res) => {
    try {
        const {
            shopId,
            search = '',
            category = 'All',
            availability = 'all',
            sort = 'newest',
            page = 1,
            limit = 10,
        } = req.query;

        const ownedShops = await Shop.find({ owner: req.user._id }).select('_id name');
        const ownedIds = ownedShops.map((s) => s._id);

        if (shopId) {
            if (!mongoose.Types.ObjectId.isValid(shopId)) {
                return res.status(400).json({ message: 'Invalid shopId' });
            }
            if (!ownedIds.some((id) => id.toString() === shopId)) {
                return res.status(403).json({ message: 'Not authorized to view this shop inventory' });
            }
        }

        const targetIds = shopId ? [new mongoose.Types.ObjectId(shopId)] : ownedIds;
        const allSellerProducts = await Product.find({ shop: { $in: targetIds } }).populate('shop', 'name');

        // Compute fulfilled units from paid non-cancelled orders
        const paidOrders = await Order.find({
            shop: { $in: targetIds },
            paymentStatus: 'paid',
            orderStatus: { $ne: 'cancelled' },
        }).select('items orderStatus');

        const fulfilledMap = new Map();
        for (const o of paidOrders) {
            for (const item of o.items || []) {
                const pid = String(item.product);
                fulfilledMap.set(pid, (fulfilledMap.get(pid) || 0) + Number(item.quantity || 0));
            }
        }

        const enrichedAll = allSellerProducts.map((p) => {
            const obj = p.toObject();
            obj.availableStock = Number(obj.stock || 0);
            obj.reservedStock = Number(obj.reservedStock || 0);
            obj.fulfilledUnits = fulfilledMap.get(String(obj._id)) || 0;
            return obj;
        });

        const summary = {
            totalProducts: enrichedAll.length,
            activeProducts: enrichedAll.filter((p) => p.isActive !== false).length,
            archivedProducts: enrichedAll.filter((p) => p.isActive === false).length,
            totalAvailableStock: enrichedAll.filter((p) => p.isActive !== false).reduce((s, p) => s + p.availableStock, 0),
            totalReservedStock: enrichedAll.filter((p) => p.isActive !== false).reduce((s, p) => s + p.reservedStock, 0),
            lowStockCount: enrichedAll.filter((p) => p.isActive !== false && p.availableStock > 0 && p.availableStock <= (p.lowStockThreshold ?? 5)).length,
            outOfStockCount: enrichedAll.filter((p) => p.isActive !== false && p.availableStock <= 0).length,
        };

        const q = String(search).trim().toLowerCase();
        let filtered = enrichedAll.filter((p) => {
            if (q && !(p.name || '').toLowerCase().includes(q) && !(p.category || '').toLowerCase().includes(q)) {
                return false;
            }
            if (category && category !== 'All' && p.category !== category) return false;
            if (availability === 'archived') return p.isActive === false;
            if (availability === 'in-stock') return p.isActive !== false && p.availableStock > (p.lowStockThreshold ?? 5);
            if (availability === 'low-stock') return p.isActive !== false && p.availableStock > 0 && p.availableStock <= (p.lowStockThreshold ?? 5);
            if (availability === 'out-of-stock') return p.isActive !== false && p.availableStock <= 0;
            if (availability === 'active') return p.isActive !== false;
            return true;
        });

        if (sort === 'price-asc') filtered.sort((a, b) => a.price - b.price);
        else if (sort === 'price-desc') filtered.sort((a, b) => b.price - a.price);
        else if (sort === 'stock-asc') filtered.sort((a, b) => a.availableStock - b.availableStock);
        else if (sort === 'name-asc') filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        else filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / limitNum));
        const safePage = Math.min(pageNum, totalPages);
        const paginated = filtered.slice((safePage - 1) * limitNum, safePage * limitNum);

        return res.json({
            products: paginated,
            total,
            page: safePage,
            limit: limitNum,
            totalPages,
            summary,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Add product (owner only; validates price & integer stock)
// @route   POST /api/products
// @access  Private (Shop Owner)
const addProduct = async (req, res) => {
    const { shopId, shop: bodyShopId } = req.body;
    const finalShopId = shopId || bodyShopId;

    try {
        if (!finalShopId || !mongoose.Types.ObjectId.isValid(finalShopId)) {
            return res.status(400).json({ message: 'Valid Shop ID is required' });
        }

        const shop = await Shop.findById(finalShopId);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        if (shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const validated = validateProductPayload(req.body, { partial: false });
        const product = await Product.create({
            shop: finalShopId,
            ...validated,
            reservedStock: 0,
            isActive: true,
        });

        await recordAuditLog({
            actor: req.user,
            action: 'product.created',
            resourceType: 'product',
            resourceId: product._id,
            changes: { name: product.name, stock: product.stock, price: product.price },
        });

        return res.status(201).json(product);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

// @desc    Update product (owner only; preserves reservedStock)
// @route   PUT /api/products/:id
// @access  Private (Owner)
const updateProduct = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid product ID' });
    }

    try {
        const product = await Product.findById(req.params.id).populate('shop');
        if (!product) return res.status(404).json({ message: 'Product not found' });

        if (product.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const validated = validateProductPayload(req.body, { partial: true });
        const previousStock = product.stock;
        const previousPrice = product.price;

        // Never let seller payload overwrite reservedStock directly
        Object.assign(product, validated);
        await product.save();

        if (validated.stock !== undefined && validated.stock !== previousStock) {
            await recordAuditLog({
                actor: req.user,
                action: 'product.inventory_adjusted',
                resourceType: 'product',
                resourceId: product._id,
                changes: {
                    previousStock,
                    newStock: product.stock,
                    reservedStock: product.reservedStock,
                },
            });
        } else if (validated.price !== undefined && validated.price !== previousPrice) {
            await recordAuditLog({
                actor: req.user,
                action: 'product.updated',
                resourceType: 'product',
                resourceId: product._id,
                changes: { previousPrice, newPrice: product.price },
            });
        }

        return res.json(product);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

// @desc    Soft-archive product (preserves historical orders and active reservations)
// @route   PATCH /api/products/:id/archive
// @access  Private (Owner)
const archiveProduct = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid product ID' });
    }

    try {
        const product = await Product.findById(req.params.id).populate('shop');
        if (!product) return res.status(404).json({ message: 'Product not found' });
        if (product.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        product.isActive = false;
        product.archivedAt = new Date();
        product.archivedBy = req.user._id;
        product.archiveReason = String(req.body?.reason || 'Archived by seller').trim();
        await product.save();

        await recordAuditLog({
            actor: req.user,
            action: 'product.archived',
            resourceType: 'product',
            resourceId: product._id,
            changes: { isActive: false, reason: product.archiveReason },
        });

        return res.json(product);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Restore archived product
// @route   PATCH /api/products/:id/restore
// @access  Private (Owner)
const restoreProduct = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid product ID' });
    }

    try {
        const product = await Product.findById(req.params.id).populate('shop');
        if (!product) return res.status(404).json({ message: 'Product not found' });
        if (product.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        product.isActive = true;
        product.archivedAt = null;
        product.archivedBy = null;
        product.archiveReason = '';
        await product.save();

        await recordAuditLog({
            actor: req.user,
            action: 'product.restored',
            resourceType: 'product',
            resourceId: product._id,
            changes: { isActive: true },
        });

        return res.json(product);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Delete product (soft-archives if referenced by historical orders or checkouts)
// @route   DELETE /api/products/:id
// @access  Private (Owner)
const deleteProduct = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid product ID' });
    }

    try {
        const product = await Product.findById(req.params.id).populate('shop');
        if (!product) return res.status(404).json({ message: 'Product not found' });

        if (product.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized' });
        }

        const [orderRef, checkoutRef] = await Promise.all([
            Order.exists({ 'items.product': product._id }),
            Checkout.exists({ 'reservedItems.product': product._id }),
        ]);

        if (orderRef || checkoutRef || product.reservedStock > 0) {
            product.isActive = false;
            product.archivedAt = new Date();
            product.archivedBy = req.user._id;
            product.archiveReason = 'Archived instead of hard delete to preserve order history';
            await product.save();

            await recordAuditLog({
                actor: req.user,
                action: 'product.archived',
                resourceType: 'product',
                resourceId: product._id,
                changes: { softArchived: true },
            });

            return res.json({ message: 'Product archived to preserve order history', archived: true, product });
        }

        await product.deleteOne();
        await recordAuditLog({
            actor: req.user,
            action: 'product.deleted',
            resourceType: 'product',
            resourceId: product._id,
        });
        return res.json({ message: 'Product removed', archived: false });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get distinct product categories across active visible products
// @route   GET /api/products/categories
// @access  Public
const getProductCategories = async (req, res) => {
    try {
        const publicShops = await Shop.find(PUBLIC_SHOP_FILTER).select('_id');
        const categories = await Product.distinct('category', {
            shop: { $in: publicShops.map((s) => s._id) },
            isActive: { $ne: false },
        });
        return res.json(categories.filter(Boolean).sort());
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Search active products in visible shops with filters
// @route   GET /api/products/search
// @access  Public
const searchProducts = async (req, res) => {
    try {
        const category = sanitizeStringParam(req.query.category, 60);
        const shopCategory = sanitizeStringParam(req.query.shopCategory, 60);
        const search = sanitizeStringParam(req.query.search, 100);
        const { minPrice, maxPrice, limit = 100 } = req.query;

        const shopFilter = { ...PUBLIC_SHOP_FILTER };
        if (shopCategory && shopCategory !== 'All') {
            shopFilter.category = shopCategory;
        }
        const visibleShops = await Shop.find(shopFilter).select('_id').limit(200);
        const query = {
            isActive: { $ne: false },
            shop: { $in: visibleShops.map((s) => s._id) },
        };

        if (search) {
            const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.name = { $regex: escaped, $options: 'i' };
        }

        if (category && category !== 'All') {
            query.category = category;
        }

        const minNum = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : null;
        const maxNum = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : null;
        if ((minNum !== null && (!Number.isFinite(minNum) || minNum < 0)) ||
            (maxNum !== null && (!Number.isFinite(maxNum) || maxNum < 0))) {
            return res.status(400).json({ message: 'Price filters must be non-negative numbers' });
        }
        if (minNum !== null || maxNum !== null) {
            query.price = {};
            if (minNum !== null) query.price.$gte = minNum;
            if (maxNum !== null) query.price.$lte = maxNum;
        }

        const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 100));
        const products = await Product.find(query).populate('shop').limit(safeLimit);
        return res.json(products);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get recommended active products
// @route   GET /api/products/recommended
// @access  Public
const getRecommendedProducts = async (req, res) => {
    try {
        const visibleShops = await Shop.find(PUBLIC_SHOP_FILTER).select('_id');
        const products = await Product.aggregate([
            {
                $match: {
                    isActive: { $ne: false },
                    stock: { $gt: 0 },
                    shop: { $in: visibleShops.map((s) => s._id) },
                },
            },
            { $sample: { size: 6 } },
        ]);
        const populated = await Product.populate(products, { path: 'shop' });
        return res.json(populated);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getProductsByShop,
    getMyProducts,
    addProduct,
    updateProduct,
    archiveProduct,
    restoreProduct,
    deleteProduct,
    getProductCategories,
    searchProducts,
    getRecommendedProducts,
};
