const express = require('express');
const router = express.Router();
const { getShops, getShopById, registerShop, updateShop } = require('../controllers/shopController');
const { protect, authorize } = require('../middleware/auth');

router.get('/', getShops);
router.get('/:id', getShopById);
router.post('/', protect, authorize('shop-owner'), registerShop);
router.put('/:id', protect, authorize('shop-owner'), updateShop);

module.exports = router;
