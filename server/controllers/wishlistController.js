const Wishlist = require('../models/Wishlist');

// @desc    Add product to wishlist
// @route   POST /api/wishlist
// @access  Private
const addToWishlist = async (req, res) => {
    try {
        const { productId } = req.body;
        
        const existing = await Wishlist.findOne({ user: req.user._id, product: productId });
        if (existing) {
            return res.status(400).json({ message: 'Product already in wishlist' });
        }

        const wishlistItem = await Wishlist.create({
            user: req.user._id,
            product: productId
        });

        res.status(201).json(wishlistItem);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Remove product from wishlist
// @route   DELETE /api/wishlist/:productId
// @access  Private
const removeFromWishlist = async (req, res) => {
    try {
        await Wishlist.findOneAndDelete({ user: req.user._id, product: req.params.productId });
        res.status(200).json({ message: 'Removed from wishlist' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get user's wishlist
// @route   GET /api/wishlist
// @access  Private
const getWishlist = async (req, res) => {
    try {
        const wishlist = await Wishlist.find({ user: req.user._id })
            .populate('product')
            .sort({ createdAt: -1 });
        res.status(200).json(wishlist);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { addToWishlist, removeFromWishlist, getWishlist };
