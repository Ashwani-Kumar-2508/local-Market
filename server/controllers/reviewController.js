const mongoose = require('mongoose');
const Review = require('../models/Review');
const Order = require('../models/Order');

// @desc    Add a review
// @route   POST /api/reviews
// @access  Private (Customer with Delivered Order)
const addReview = async (req, res) => {
    try {
        const { orderId, rating, comment } = req.body;

        if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
            return res.status(400).json({ message: 'Valid orderId is required' });
        }

        const parsedRating = Number(rating);
        if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            return res.status(400).json({ message: 'Rating must be an integer between 1 and 5' });
        }

        const cleanComment = typeof comment === 'string' ? comment.trim() : '';
        if (cleanComment.length < 2 || cleanComment.length > 1000) {
            return res.status(400).json({ message: 'Comment must be between 2 and 1000 characters' });
        }

        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        if (order.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to review this order' });
        }
        if (order.orderStatus !== 'delivered') {
            return res.status(400).json({ message: 'Reviews can only be submitted after delivery' });
        }

        const alreadyReviewed = await Review.findOne({ order: orderId });
        if (alreadyReviewed) {
            return res.status(400).json({ message: 'You have already reviewed this order.' });
        }

        // Always derive shop from the verified order rather than trusting client-supplied shopId
        const review = await Review.create({
            user: req.user._id,
            shop: order.shop,
            order: orderId,
            rating: parsedRating,
            comment: cleanComment,
        });

        return res.status(201).json(review);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get reviews for a shop
// @route   GET /api/reviews/shop/:shopId
// @access  Public
const getShopReviews = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.shopId)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    try {
        const reviews = await Review.find({ shop: req.params.shopId })
            .populate('user', 'name')
            .sort({ createdAt: -1 })
            .limit(100);

        const numReviews = reviews.length;
        const avgRating = numReviews > 0
            ? (reviews.reduce((acc, r) => acc + r.rating, 0) / numReviews).toFixed(1)
            : 0;

        return res.json({ reviews, numReviews, avgRating });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = { addReview, getShopReviews };
