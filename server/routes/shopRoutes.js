const express = require('express');
const router = express.Router();
const {
    getShops,
    getMyShops,
    getShopById,
    registerShop,
    updateShop,
    getSellerAnalytics,
} = require('../controllers/shopController');
const { protect, authorize } = require('../middleware/auth');
const { geoLimiter, analyticsLimiter, validateObjectIdParam } = require('../middleware/security');

router.get('/', geoLimiter, getShops);
router.get('/mine', protect, authorize('shop-owner'), getMyShops);
router.get('/analytics/summary', protect, authorize('shop-owner'), analyticsLimiter, getSellerAnalytics);
router.get('/:id', validateObjectIdParam('id'), getShopById);
router.post('/', protect, authorize('shop-owner'), registerShop);
router.put('/:id', protect, authorize('shop-owner'), validateObjectIdParam('id'), updateShop);

module.exports = router;
