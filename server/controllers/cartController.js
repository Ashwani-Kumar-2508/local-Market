const mongoose = require('mongoose');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { calculateCheckoutQuote, fromPaise, toPaise } = require('../services/pricingService');
const { isShopPubliclyVisible } = require('../services/shopVisibility');

const parsePositiveInteger = (val) => {
    const num = Number(val);
    if (!Number.isInteger(num) || num < 1) return null;
    return num;
};

const formatCartResponse = (cartDoc) => {
    const rawItems = cartDoc?.items || [];
    const shopMap = new Map();
    const validForQuote = [];
    let hasUnavailableItems = false;

    for (const item of rawItems) {
        const product = item.product;
        if (!product || !product._id) {
            hasUnavailableItems = true;
            continue;
        }
        const shop = product.shop;
        const productActive = product.isActive !== false;
        const shopActive = isShopPubliclyVisible(shop);
        const availableStock = Math.max(0, Number(product.stock || 0));
        const isAvailable = productActive && shopActive && availableStock > 0;
        const exceedsStock = item.quantity > availableStock;

        if (!isAvailable || exceedsStock) {
            hasUnavailableItems = true;
        }

        const unitPricePaise = toPaise(product.price || 0);
        const lineTotalPaise = unitPricePaise * item.quantity;

        const shopId = String(shop?._id || shop || 'unknown');
        const shopName = shop?.name || 'Unavailable Shop';
        if (!shopMap.has(shopId)) {
            shopMap.set(shopId, {
                shopId,
                shopName,
                shopCategory: shop?.category || '',
                shopActive,
                items: [],
                subtotalPaise: 0,
                subtotal: 0,
            });
        }

        const group = shopMap.get(shopId);
        group.items.push({
            product,
            quantity: item.quantity,
            unitPricePaise,
            lineTotalPaise,
            isAvailable,
            exceedsStock,
            availableStock,
            availabilityMessage: !shopActive
                ? 'Shop is currently inactive'
                : !productActive
                    ? 'Product is no longer available'
                    : availableStock <= 0
                        ? 'Out of stock'
                        : exceedsStock
                            ? `Only ${availableStock} left in stock`
                            : null,
        });
        group.subtotalPaise += lineTotalPaise;
        group.subtotal = fromPaise(group.subtotalPaise);

        if (shop && productActive && shopActive) {
            validForQuote.push({ product, quantity: item.quantity });
        }
    }

    const pricing = validForQuote.length > 0
        ? calculateCheckoutQuote(validForQuote)
        : calculateCheckoutQuote([]);

    const itemCount = rawItems.reduce((acc, item) => acc + (item.quantity || 0), 0);

    return {
        _id: cartDoc?._id,
        user: cartDoc?.user,
        items: rawItems,
        groupedByShop: Array.from(shopMap.values()),
        itemCount,
        hasUnavailableItems,
        pricing,
        stockNote: 'Stock is revalidated and reserved when you initiate checkout.',
    };
};

const loadPopulatedCart = async (userId) => {
    let cart = await Cart.findOne({ user: userId }).populate({
        path: 'items.product',
        populate: { path: 'shop', select: 'name category address isVerified isActive isPaused registrationStatus' },
    });
    if (!cart) {
        cart = await Cart.create({ user: userId, items: [] });
    }
    return cart;
};

// @desc    Get user cart
// @route   GET /api/cart
// @access  Private
const getCart = async (req, res) => {
    try {
        const cart = await loadPopulatedCart(req.user._id);
        return res.json(formatCartResponse(cart));
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Add item to cart (atomic, race-safe, validates stock & active status)
// @route   POST /api/cart
// @access  Private
const addToCart = async (req, res) => {
    const { productId, quantity = 1 } = req.body;

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ message: 'Valid productId is required' });
    }

    const qty = parsePositiveInteger(quantity);
    if (!qty) {
        return res.status(400).json({ message: 'Quantity must be a positive integer' });
    }

    try {
        const product = await Product.findById(productId).populate('shop');
        if (!product || product.isActive === false) {
            return res.status(404).json({ message: 'Product is unavailable' });
        }
        if (!product.shop || !isShopPubliclyVisible(product.shop)) {
            return res.status(400).json({ message: 'Shop is currently inactive or unavailable' });
        }
        if (product.stock < qty) {
            return res.status(409).json({
                message: product.stock <= 0
                    ? 'Product is out of stock'
                    : `Only ${product.stock} available in stock`,
            });
        }

        // Ensure cart exists
        await Cart.findOneAndUpdate(
            { user: req.user._id },
            { $setOnInsert: { user: req.user._id, items: [] } },
            { upsert: true, returnDocument: 'after' }
        );

        // 1. Try atomic increment if product already in cart and resulting quantity <= stock
        let updated = await Cart.findOneAndUpdate(
            {
                user: req.user._id,
                items: {
                    $elemMatch: {
                        product: product._id,
                        quantity: { $lte: product.stock - qty },
                    },
                },
            },
            { $inc: { 'items.$.quantity': qty } },
            { returnDocument: 'after' }
        );

        if (!updated) {
            // 2. If not in cart, push atomically only when product is not already present
            updated = await Cart.findOneAndUpdate(
                { user: req.user._id, 'items.product': { $ne: product._id } },
                { $push: { items: { product: product._id, quantity: qty } } },
                { returnDocument: 'after' }
            );

            // 3. If a concurrent request just inserted the same product, retry bounded increment once
            if (!updated) {
                updated = await Cart.findOneAndUpdate(
                    {
                        user: req.user._id,
                        items: {
                            $elemMatch: {
                                product: product._id,
                                quantity: { $lte: product.stock - qty },
                            },
                        },
                    },
                    { $inc: { 'items.$.quantity': qty } },
                    { returnDocument: 'after' }
                );
            }

            if (!updated) {
                return res.status(409).json({
                    message: `Requested quantity exceeds available stock (${product.stock})`,
                });
            }
        }

        const populated = await loadPopulatedCart(req.user._id);
        return res.json(formatCartResponse(populated));
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Set exact quantity for a cart item
// @route   PUT /api/cart/:productId
// @access  Private
const updateCartItemQuantity = async (req, res) => {
    const { productId } = req.params;
    const { quantity } = req.body;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ message: 'Valid productId is required' });
    }

    const qty = parsePositiveInteger(quantity);
    if (!qty) {
        return res.status(400).json({ message: 'Quantity must be a positive integer' });
    }

    try {
        const product = await Product.findById(productId).populate('shop');
        if (!product || product.isActive === false) {
            return res.status(404).json({ message: 'Product is unavailable' });
        }
        if (!product.shop || !isShopPubliclyVisible(product.shop)) {
            return res.status(400).json({ message: 'Shop is currently inactive or unavailable' });
        }
        if (qty > product.stock) {
            return res.status(409).json({
                message: product.stock <= 0
                    ? 'Product is out of stock'
                    : `Only ${product.stock} available in stock`,
            });
        }

        const updated = await Cart.findOneAndUpdate(
            { user: req.user._id, 'items.product': product._id },
            { $set: { 'items.$.quantity': qty } },
            { returnDocument: 'after' }
        );

        if (!updated) {
            return res.status(404).json({ message: 'Item not found in cart' });
        }

        const populated = await loadPopulatedCart(req.user._id);
        return res.json(formatCartResponse(populated));
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Remove item from cart
// @route   DELETE /api/cart/:productId
// @access  Private
const removeFromCart = async (req, res) => {
    const { productId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({ message: 'Valid productId is required' });
    }

    try {
        const cart = await Cart.findOneAndUpdate(
            { user: req.user._id },
            { $pull: { items: { product: productId } } },
            { returnDocument: 'after' }
        );
        if (!cart) return res.status(404).json({ message: 'Cart not found' });

        const populated = await loadPopulatedCart(req.user._id);
        return res.json(formatCartResponse(populated));
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Clear user cart
// @route   DELETE /api/cart
// @access  Private
const clearCart = async (req, res) => {
    try {
        await Cart.findOneAndUpdate(
            { user: req.user._id },
            { $set: { items: [] } },
            { upsert: true, returnDocument: 'after' }
        );
        const populated = await loadPopulatedCart(req.user._id);
        return res.json(formatCartResponse(populated));
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getCart,
    addToCart,
    updateCartItemQuantity,
    removeFromCart,
    clearCart,
    formatCartResponse,
    loadPopulatedCart,
};
