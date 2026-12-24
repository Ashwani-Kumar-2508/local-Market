const mongoose = require('mongoose');
const crypto = require('crypto');

const systemLockSchema = new mongoose.Schema({
    key: {
        type: String,
        required: true,
        unique: true,
    },
    owner: {
        type: String,
        required: true,
    },
    expiresAt: {
        type: Date,
        required: true,
    },
}, { timestamps: true });

const SystemLock = mongoose.model('SystemLock', systemLockSchema);

/**
 * Acquire an exclusive named distributed lock in MongoDB with TTL lease expiry.
 * Returns lock `{ key, owner }` or `null` if currently held by another active worker.
 */
const acquireSystemLock = async (key, ttlMs = 15000) => {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);
    const owner = crypto.randomUUID();

    try {
        const doc = await SystemLock.findOneAndUpdate(
            {
                key,
                expiresAt: { $lte: now },
            },
            {
                $set: { owner, expiresAt },
            },
            { returnDocument: 'after' }
        );
        if (doc && doc.owner === owner) {
            return { key, owner };
        }
    } catch {
        // Fall through to fresh insert if expired doc didn't exist
    }

    try {
        await SystemLock.create({ key, owner, expiresAt });
        return { key, owner };
    } catch (err) {
        if (err && err.code === 11000) {
            return null;
        }
        throw err;
    }
};

const releaseSystemLock = async (lock) => {
    if (!lock) return;
    await SystemLock.deleteOne({ key: lock.key, owner: lock.owner }).catch(() => {});
};

module.exports = { SystemLock, acquireSystemLock, releaseSystemLock };
