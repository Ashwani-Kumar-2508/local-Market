const express = require('express');
const router = express.Router();
const {
    createOrder,
    getOrderById,
    getMyOrders,
    getShopOrders,
    updateOrderStatus,
    createCheckoutSession,
    confirmPayment
} = require('../controllers/orderController');
const { protect, authorize } = require('../middleware/auth');

router.post('/confirm', protect, authorize('customer'), confirmPayment);
router.post('/create-checkout-session', protect, authorize('customer'), createCheckoutSession);
router.post('/', protect, authorize('customer'), createOrder);
router.get('/myorders', protect, getMyOrders);
router.get('/:id', protect, getOrderById);
router.get('/shop/:shopId', protect, authorize('shop-owner'), getShopOrders);
router.put('/:id/status', protect, authorize('shop-owner'), updateOrderStatus);

module.exports = router;
