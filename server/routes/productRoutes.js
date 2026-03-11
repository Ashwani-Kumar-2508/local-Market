const express = require('express');
const router = express.Router();
const { getProductsByShop, addProduct, updateProduct, deleteProduct, searchProducts, getRecommendedProducts } = require('../controllers/productController');
const { protect, authorize } = require('../middleware/auth');

router.get('/search', searchProducts);
router.get('/recommended', getRecommendedProducts);
router.get('/shop/:shopId', getProductsByShop);
router.post('/', protect, authorize('shop-owner'), addProduct);
router.put('/:id', protect, authorize('shop-owner'), updateProduct);
router.delete('/:id', protect, authorize('shop-owner'), deleteProduct);

module.exports = router;
