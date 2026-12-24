const express = require('express');
const router = express.Router();
const { syncUser } = require('../controllers/authController');
const { authSyncLimiter } = require('../middleware/security');

router.post('/sync', authSyncLimiter, syncUser);

module.exports = router;
