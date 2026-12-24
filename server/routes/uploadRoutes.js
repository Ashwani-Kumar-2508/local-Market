const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('../config/cloudinary');
const { protect, authorize } = require('../middleware/auth');
const { uploadLimiter } = require('../middleware/security');
const { recordAuditLog } = require('../services/auditService');
const {
    MAX_FILE_SIZE_BYTES,
    MAX_FILES_PER_REQUEST,
    getStorageProvider,
    assertSafeStorageConfig,
    saveLocalImage,
    resolveSafeLocalAssetPath,
    deleteLocalImage,
} = require('../services/storageService');

const memoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: MAX_FILES_PER_REQUEST,
    },
});

const createCloudinaryUpload = () => {
    const storage = new CloudinaryStorage({
        cloudinary,
        params: {
            folder: 'marketplace_products',
            allowedFormats: ['jpg', 'png', 'jpeg', 'webp'],
            transformation: [{ width: 800, height: 800, crop: 'limit' }],
        },
    });
    return multer({
        storage,
        limits: {
            fileSize: MAX_FILE_SIZE_BYTES,
            files: MAX_FILES_PER_REQUEST,
        },
    });
};

const runUploadMiddleware = (req, res, next) => {
    let provider;
    try {
        provider = assertSafeStorageConfig();
    } catch (err) {
        return res.status(503).json({ message: err.message });
    }

    const uploader = provider === 'cloudinary'
        ? createCloudinaryUpload().array('images', MAX_FILES_PER_REQUEST)
        : memoryUpload.array('images', MAX_FILES_PER_REQUEST);

    uploader(req, res, (err) => {
        if (err) {
            return res.status(400).json({ message: err.message || 'Invalid file upload' });
        }
        return next();
    });
};

// @desc    Upload multiple product/shop images
// @route   POST /api/upload
// @access  Private (Shop Owner / Admin)
router.post('/', protect, authorize('shop-owner', 'admin'), uploadLimiter, runUploadMiddleware, async (req, res) => {
    try {
        const files = req.files || [];
        if (files.length === 0) {
            return res.status(400).json({ message: 'At least one image file is required' });
        }

        const provider = getStorageProvider();
        if (provider === 'cloudinary') {
            const urls = files.map((file) => file.path);
            await recordAuditLog({
                actor: req.user,
                action: 'upload.created',
                resourceType: 'upload',
                resourceId: req.user._id,
                changes: { provider: 'cloudinary', count: urls.length },
            });
            return res.json({ urls, provider: 'cloudinary' });
        }

        const saved = [];
        const baseOrigin = `${req.protocol}://${req.get('host')}`;
        try {
            for (const file of files) {
                const stored = await saveLocalImage(req.user._id, file.buffer, file.originalname);
                saved.push(stored);
            }
        } catch (err) {
            for (const s of saved) {
                await deleteLocalImage(req.user._id, s.filename).catch(() => {});
            }
            return res.status(err.statusCode || 400).json({ message: err.message });
        }

        const urls = saved.map((s) => `${baseOrigin}${s.url}`);
        await recordAuditLog({
            actor: req.user,
            action: 'upload.created',
            resourceType: 'upload',
            resourceId: req.user._id,
            changes: { provider: 'local', count: urls.length },
        });
        return res.json({ urls, provider: 'local' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

// @desc    Serve locally stored development image safely
// @route   GET /api/upload/local/:ownerId/:filename
// @access  Public (read-only dev asset, non-executable)
router.get('/local/:ownerId/:filename', (req, res) => {
    if (process.env.NODE_ENV === 'production') {
        return res.status(404).json({ message: 'Not available in production' });
    }
    const resolved = resolveSafeLocalAssetPath(req.params.ownerId, req.params.filename);
    if (!resolved || !fs.existsSync(resolved)) {
        return res.status(404).json({ message: 'Image not found' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const ext = path.extname(resolved).toLowerCase();
    const mimeMap = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };
    res.type(mimeMap[ext] || 'application/octet-stream');
    return res.sendFile(resolved);
});

// @desc    Delete locally stored development image (owner or admin only)
// @route   DELETE /api/upload/local/:ownerId/:filename
// @access  Private (Owner or Admin)
router.delete('/local/:ownerId/:filename', protect, authorize('shop-owner', 'admin'), async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
        return res.status(404).json({ message: 'Not available in production' });
    }
    if (req.user.role !== 'admin' && req.params.ownerId !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not authorized to delete another seller\'s asset' });
    }

    try {
        const deleted = await deleteLocalImage(req.params.ownerId, req.params.filename);
        if (!deleted) {
            return res.status(404).json({ message: 'Asset not found' });
        }
        await recordAuditLog({
            actor: req.user,
            action: 'upload.deleted',
            resourceType: 'upload',
            resourceId: `${req.params.ownerId}/${req.params.filename}`,
        });
        return res.json({ message: 'Asset deleted' });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
});

module.exports = router;
