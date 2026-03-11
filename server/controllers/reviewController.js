const Review = require('../models/Review');
const Shop = require('../models/Shop');

// @desc    Add a review
// @route   POST /api/reviews
// @access  Private (Customer with Delivered Order)
const addReview = async (req, res) => {
    try {
        const { shopId, orderId, rating, comment } = req.body;

        const alreadyReviewed = await Review.findOne({ order: orderId });
        if (alreadyReviewed) {
            return res.status(400).json({ message: 'You have already reviewed this order.' });
        }

        const review = await Review.create({
            user: req.user._id,
            shop: shopId,
            order: orderId,
            rating,
            comment
        });

        res.status(201).json(review);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get reviews for a shop
// @route   GET /api/reviews/shop/:shopId
// @access  Public
const getShopReviews = async (req, res) => {
    try {
        const reviews = await Review.find({ shop: req.params.shopId })
            .populate('user', 'name')
            .sort({ createdAt: -1 });

        // Calculate average rating
        const numReviews = reviews.length;
        const avgRating = numReviews > 0
            ? (reviews.reduce((acc, r) => acc + r.rating, 0) / numReviews).toFixed(1)
            : 0;

        res.json({ reviews, numReviews, avgRating });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { addReview, getShopReviews };
