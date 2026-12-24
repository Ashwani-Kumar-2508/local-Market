const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_FILES_PER_REQUEST = 5;

const SAFE_ID_REGEX = /^[a-f0-9]{24}$/i;
const SAFE_FILENAME_REGEX = /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i;

const isCloudinaryConfigured = () => {
    return Boolean(
        process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    );
};

const getStorageProvider = () => {
    const explicit = (process.env.UPLOAD_STORAGE_PROVIDER || '').trim().toLowerCase();
    if (explicit) return explicit;
    return isCloudinaryConfigured() ? 'cloudinary' : 'local';
};

const assertSafeStorageConfig = () => {
    const provider = getStorageProvider();
    const isProd = process.env.NODE_ENV === 'production';

    if (isProd && provider === 'local') {
        throw new Error('Refusing to use local development image storage in production.');
    }
    if (provider === 'cloudinary' && !isCloudinaryConfigured()) {
        throw new Error('CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required for cloudinary storage.');
    }
    if (!['local', 'cloudinary'].includes(provider)) {
        throw new Error(`Unsupported UPLOAD_STORAGE_PROVIDER: ${provider}`);
    }
    return provider;
};

const getLocalUploadRoot = () => {
    const customDir = process.env.LOCAL_UPLOAD_DIR;
    return customDir ? path.resolve(customDir) : path.join(os.tmpdir(), 'localshop-dev-uploads');
};

const ALLOWED_ORIGINAL_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '']);

const hasSuspiciousPolyglotMarkers = (buf) => {
    const sampleLen = Math.min(buf.length, 1024);
    const sampleText = buf.subarray(0, sampleLen).toString('utf8').toLowerCase();
    return (
        sampleText.includes('<svg') ||
        sampleText.includes('<script') ||
        sampleText.includes('<?php') ||
        sampleText.includes('<!doctype') ||
        sampleText.includes('<html') ||
        buf.subarray(0, 2).toString('ascii') === 'MZ' ||
        (buf[0] === 0x7f && buf.subarray(1, 4).toString('ascii') === 'ELF') ||
        buf.subarray(0, 2).toString('ascii') === '#!'
    );
};

/**
 * Detect actual binary image type from magic bytes and basic structural checks
 * (never trusts filename extensions or client MIME alone).
 * Rejects executables (MZ, ELF), scripts, HTML, PHP/SVG polyglots, and truncated headers.
 * Note: Magic-byte + header checks are a lightweight filter, not a full image re-encoding sanitizer.
 */
const detectImageTypeFromBuffer = (buf, originalFilename = '') => {
    if (!Buffer.isBuffer(buf) || buf.length < 16) return null;

    if (originalFilename) {
        const cleanName = String(originalFilename).trim().toLowerCase();
        const ext = path.extname(cleanName);
        if (!ALLOWED_ORIGINAL_EXTENSIONS.has(ext)) {
            return null;
        }
        // Reject double extensions such as shell.php.jpg or evil.svg.png
        const baseWithoutExt = path.basename(cleanName, ext);
        if (/\.(exe|dll|bat|cmd|sh|php|js|mjs|html|htm|svg|ps1|py)$/i.test(baseWithoutExt)) {
            return null;
        }
    }

    if (hasSuspiciousPolyglotMarkers(buf)) {
        return null;
    }

    let detected = null;

    // JPEG: FF D8 FF followed by valid JPEG marker byte (E0..FE or DB/C0/C4)
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff && buf[3] >= 0xc0) {
        detected = { ext: '.jpg', mime: 'image/jpeg', allowedExts: new Set(['.jpg', '.jpeg', '']) };
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR chunk header at offset 12..15
    if (
        !detected &&
        buf.length >= 24 &&
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
        buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a &&
        buf.subarray(12, 16).toString('ascii') === 'IHDR'
    ) {
        detected = { ext: '.png', mime: 'image/png', allowedExts: new Set(['.png', '']) };
    }

    // GIF87a / GIF89a + non-zero logical screen dimensions
    const gifSig = buf.subarray(0, 6).toString('ascii');
    if (!detected && (gifSig === 'GIF87a' || gifSig === 'GIF89a') && buf.readUInt16LE(6) > 0 && buf.readUInt16LE(8) > 0) {
        detected = { ext: '.gif', mime: 'image/gif', allowedExts: new Set(['.gif', '']) };
    }

    // WebP: RIFF....WEBP + VP8 / VP8L / VP8X chunk
    if (
        !detected &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP' &&
        buf.subarray(12, 15).toString('ascii') === 'VP8'
    ) {
        detected = { ext: '.webp', mime: 'image/webp', allowedExts: new Set(['.webp', '']) };
    }

    if (!detected) return null;

    if (originalFilename) {
        const ext = path.extname(String(originalFilename).trim().toLowerCase());
        if (!detected.allowedExts.has(ext)) {
            return null; // Reject misleading mismatched extension (e.g. PNG bytes uploaded as .jpg)
        }
    }

    return { ext: detected.ext, mime: detected.mime };
};

const saveLocalImage = async (ownerId, buffer, originalFilename = '') => {
    assertSafeStorageConfig();
    if (getStorageProvider() !== 'local') {
        throw new Error('saveLocalImage called while provider is not local');
    }

    const ownerStr = String(ownerId);
    if (!SAFE_ID_REGEX.test(ownerStr)) {
        const err = new Error('Invalid asset owner identifier');
        err.statusCode = 400;
        throw err;
    }

    const detected = detectImageTypeFromBuffer(buffer, originalFilename);
    if (!detected) {
        const err = new Error('Unsupported, malformed, or unsafe file content. Only valid JPEG, PNG, WebP, or GIF images are allowed.');
        err.statusCode = 400;
        throw err;
    }

    const root = getLocalUploadRoot();
    const ownerDir = path.join(root, ownerStr);
    await fs.promises.mkdir(ownerDir, { recursive: true });

    const filename = `${crypto.randomUUID()}${detected.ext}`;
    const targetPath = path.join(ownerDir, filename);
    await fs.promises.writeFile(targetPath, buffer);

    return {
        filename,
        mime: detected.mime,
        url: `/api/upload/local/${ownerStr}/${filename}`,
    };
};

const resolveSafeLocalAssetPath = (ownerId, filename) => {
    if (!SAFE_ID_REGEX.test(String(ownerId)) || !SAFE_FILENAME_REGEX.test(String(filename))) {
        return null;
    }
    const root = path.resolve(getLocalUploadRoot());
    const resolved = path.resolve(root, String(ownerId), String(filename));
    if (!resolved.startsWith(root + path.sep)) {
        return null;
    }
    return resolved;
};

const deleteLocalImage = async (ownerId, filename) => {
    const resolved = resolveSafeLocalAssetPath(ownerId, filename);
    if (!resolved) {
        const err = new Error('Invalid asset path');
        err.statusCode = 400;
        throw err;
    }
    try {
        await fs.promises.unlink(resolved);
        return true;
    } catch (err) {
        if (err.code === 'ENOENT') return false;
        throw err;
    }
};

module.exports = {
    MAX_FILE_SIZE_BYTES,
    MAX_FILES_PER_REQUEST,
    isCloudinaryConfigured,
    getStorageProvider,
    assertSafeStorageConfig,
    getLocalUploadRoot,
    detectImageTypeFromBuffer,
    saveLocalImage,
    resolveSafeLocalAssetPath,
    deleteLocalImage,
};
