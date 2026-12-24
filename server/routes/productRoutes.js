const express = require('express');
const router = express.Router();
const {
    getProductsByShop,
    getMyProducts,
    addProduct,
    updateProduct,
    archiveProduct,
    restoreProduct,
    deleteProduct,
    getProductCategories,
    searchProducts,
    getRecommendedProducts,
} = require('../controllers/productController');
const { protect, authorize } = require('../middleware/auth');
const { searchLimiter, validateObjectIdParam } = require('../middleware/security');

router.get('/categories', getProductCategories);
router.get('/search', searchLimiter, searchProducts);
router.get('/recommended', getRecommendedProducts);
router.get('/mine', protect, authorize('shop-owner'), getMyProducts);
router.get('/shop/:shopId', validateObjectIdParam('shopId'), getProductsByShop);
router.post('/', protect, authorize('shop-owner'), addProduct);
router.put('/:id', protect, authorize('shop-owner'), validateObjectIdParam('id'), updateProduct);
router.patch('/:id/archive', protect, authorize('shop-owner'), validateObjectIdParam('id'), archiveProduct);
router.patch('/:id/restore', protect, authorize('shop-owner'), validateObjectIdParam('id'), restoreProduct);
router.delete('/:id', protect, authorize('shop-owner'), validateObjectIdParam('id'), deleteProduct);

module.exports = router;
