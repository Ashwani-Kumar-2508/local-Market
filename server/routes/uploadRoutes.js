const express = require('express');
const router = express.Router();
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('../config/cloudinary');
const { protect, authorize } = require('../middleware/auth');

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'marketplace_products',
    allowedFormats: ['jpg', 'png', 'jpeg', 'webp'],
    transformation: [{ width: 800, height: 800, crop: 'limit' }]
  }
});

const upload = multer({ storage: storage });

// @desc    Upload multiple product images
// @route   POST /api/upload
// @access  Private (Shop Owner)
router.post('/', protect, authorize('shop-owner'), upload.array('images', 5), (req, res) => {
    try {
        const urls = req.files.map(file => file.path);
        res.json({ urls });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
