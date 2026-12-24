const express = require('express');
const router = express.Router();
const {
    getCart,
    addToCart,
    updateCartItemQuantity,
    removeFromCart,
    clearCart,
} = require('../controllers/cartController');
const { protect } = require('../middleware/auth');

router.get('/', protect, getCart);
router.post('/', protect, addToCart);
router.put('/:productId', protect, updateCartItemQuantity);
router.delete('/:productId', protect, removeFromCart);
router.delete('/', protect, clearCart);

module.exports = router;
