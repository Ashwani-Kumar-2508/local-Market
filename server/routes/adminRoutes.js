const express = require('express');
const router = express.Router();
const {
    getStats,
    getAllUsers,
    updateUser,
    getAllShops,
    reviewShop,
    verifyShop,
    getAllProductsAdmin,
    moderateProduct,
    getAllOrdersAdmin,
    getAuditLogs,
    deleteUser,
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');
const { adminMutationLimiter, analyticsLimiter, validateObjectIdParam } = require('../middleware/security');

router.use(protect);
router.use(authorize('admin'));
router.use(adminMutationLimiter);

router.get('/stats', analyticsLimiter, getStats);
router.get('/users', getAllUsers);
router.put('/users/:id', validateObjectIdParam('id'), updateUser);
router.delete('/users/:id', validateObjectIdParam('id'), deleteUser);
router.get('/shops', getAllShops);
router.put('/shops/:id/review', validateObjectIdParam('id'), reviewShop);
router.put('/shops/:id', validateObjectIdParam('id'), verifyShop);
router.get('/products', getAllProductsAdmin);
router.patch('/products/:id/moderate', validateObjectIdParam('id'), moderateProduct);
router.get('/orders', getAllOrdersAdmin);
router.get('/audit-logs', getAuditLogs);

module.exports = router;
