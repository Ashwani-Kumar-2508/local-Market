const express = require('express');
const router = express.Router();
const {
    getCheckoutQuote,
    createCheckoutSession,
    getCheckoutStatus,
    cancelUnpaidCheckout,
    cancelOrder,
    getOrderById,
    getMyOrders,
    getMyCheckouts,
    getShopOrders,
    updateOrderStatus,
} = require('../controllers/orderController');
const { protect, authorize } = require('../middleware/auth');
const { checkoutLimiter, validateObjectIdParam } = require('../middleware/security');

router.post('/quote', protect, authorize('customer'), checkoutLimiter, getCheckoutQuote);
router.post('/create-checkout-session', protect, authorize('customer'), checkoutLimiter, createCheckoutSession);
router.get('/checkout/:checkoutId', protect, getCheckoutStatus);
router.post('/checkout/:checkoutId/cancel', protect, authorize('customer'), cancelUnpaidCheckout);
router.get('/myorders', protect, getMyOrders);
router.get('/mycheckouts', protect, getMyCheckouts);
router.get('/shop/:shopId', protect, authorize('shop-owner'), validateObjectIdParam('shopId'), getShopOrders);
router.post('/:id/cancel', protect, authorize('customer'), validateObjectIdParam('id'), cancelOrder);
router.put('/:id/status', protect, authorize('shop-owner'), validateObjectIdParam('id'), updateOrderStatus);
router.get('/:id', protect, validateObjectIdParam('id'), getOrderById);

module.exports = router;
