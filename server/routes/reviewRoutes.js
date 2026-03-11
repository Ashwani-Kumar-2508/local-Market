const express = require('express');
const router = express.Router();
const { addReview, getShopReviews } = require('../controllers/reviewController');
const { protect } = require('../middleware/auth');

router.post('/', protect, addReview);
router.get('/shop/:shopId', getShopReviews);

module.exports = router;
