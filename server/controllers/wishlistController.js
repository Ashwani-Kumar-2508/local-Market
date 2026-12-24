const mongoose = require('mongoose');
const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');

// @desc    Add product to wishlist
// @route   POST /api/wishlist
// @access  Private
const addToWishlist = async (req, res) => {
    try {
        const { productId } = req.body;
        if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ message: 'Valid productId is required' });
        }

        const product = await Product.findById(productId).select('_id isActive');
        if (!product || product.isActive === false) {
            return res.status(404).json({ message: 'Product not found or unavailable' });
        }

        const existing = await Wishlist.findOne({ user: req.user._id, product: productId });
        if (existing) {
            return res.status(400).json({ message: 'Product already in wishlist' });
        }

        const wishlistItem = await Wishlist.create({
            user: req.user._id,
            product: productId,
        });

        return res.status(201).json(wishlistItem);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Remove product from wishlist
// @route   DELETE /api/wishlist/:productId
// @access  Private
const removeFromWishlist = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.productId)) {
        return res.status(400).json({ message: 'Invalid product ID' });
    }

    try {
        await Wishlist.findOneAndDelete({ user: req.user._id, product: req.params.productId });
        return res.status(200).json({ message: 'Removed from wishlist' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get user's wishlist
// @route   GET /api/wishlist
// @access  Private
const getWishlist = async (req, res) => {
    try {
        const wishlist = await Wishlist.find({ user: req.user._id })
            .populate('product')
            .sort({ createdAt: -1 })
            .limit(100);
        return res.status(200).json(wishlist);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = { addToWishlist, removeFromWishlist, getWishlist };
