const express = require('express');
const router = express.Router();
const {
    getStats,
    getAllUsers,
    updateUser,
    getAllShops,
    verifyShop,
    deleteUser
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

// All routes are protected and restricted to 'admin'
router.use(protect);
router.use(authorize('admin'));

router.get('/stats', getStats);
router.get('/users', getAllUsers);
router.put('/users/:id', updateUser);
router.delete('/users/:id', deleteUser);
router.get('/shops', getAllShops);
router.put('/shops/:id', verifyShop);

module.exports = router;
