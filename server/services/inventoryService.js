const Product = require('../models/Product');

/**
 * Atomically reserve inventory across multiple items using deterministic product ID ordering
 * and conditional single-document updates (`stock >= qty` and per-checkout ledger guard).
 * Recording `pendingReservations` inside the same single-document Product update prevents
 * duplicate reservations, duplicate releases, negative stock, and silent leaks across crashes
 * on standalone MongoDB without requiring replica-set multi-document transactions.
 */
const reserveItemsAtomically = async (items, checkoutId = null, options = {}) => {
    const sorted = [...items].sort((a, b) =>
        String(a.product._id || a.product).localeCompare(String(b.product._id || b.product))
    );

    const effectiveCheckoutId = checkoutId ? String(checkoutId) : null;
    const failAfterCount = Number.isInteger(options.failAfterCount) ? options.failAfterCount : null;

    const reserved = [];
    try {
        for (let idx = 0; idx < sorted.length; idx += 1) {
            const item = sorted[idx];
            const productId = item.product._id || item.product;
            const quantity = Number(item.quantity);
            if (!Number.isInteger(quantity) || quantity < 1) {
                const err = new Error(`Invalid reservation quantity for product ${productId}`);
                err.statusCode = 400;
                throw err;
            }

            if (failAfterCount !== null && idx >= failAfterCount) {
                const injected = new Error('Simulated process interruption during multi-item reservation');
                injected.code = 'INJECTED_CRASH';
                injected.statusCode = 500;
                throw injected;
            }

            if (effectiveCheckoutId) {
                // Idempotent check if recovering a partial reservation for this checkoutId
                const alreadyReserved = await Product.findOne({
                    _id: productId,
                    'pendingReservations.checkoutId': effectiveCheckoutId,
                }).select('_id');

                if (alreadyReserved) {
                    reserved.push({ product: productId, quantity });
                    continue;
                }

                const updated = await Product.findOneAndUpdate(
                    {
                        _id: productId,
                        isActive: { $ne: false },
                        stock: { $gte: quantity },
                        'pendingReservations.checkoutId': { $ne: effectiveCheckoutId },
                    },
                    {
                        $inc: { stock: -quantity, reservedStock: quantity },
                        $push: {
                            pendingReservations: {
                                checkoutId: effectiveCheckoutId,
                                quantity,
                                createdAt: new Date(),
                            },
                        },
                    },
                    { returnDocument: 'after' }
                );

                if (!updated) {
                    const current = await Product.findById(productId).select('name stock isActive');
                    const label = current?.name || item.name || String(productId);
                    const reason = !current || current.isActive === false
                        ? `${label} is no longer available`
                        : `Insufficient stock for ${label} (available: ${current.stock}, requested: ${quantity})`;
                    const err = new Error(reason);
                    err.statusCode = 409;
                    throw err;
                }
            } else {
                const updated = await Product.findOneAndUpdate(
                    {
                        _id: productId,
                        isActive: { $ne: false },
                        stock: { $gte: quantity },
                    },
                    {
                        $inc: { stock: -quantity, reservedStock: quantity },
                    },
                    { returnDocument: 'after' }
                );

                if (!updated) {
                    const current = await Product.findById(productId).select('name stock isActive');
                    const label = current?.name || item.name || String(productId);
                    const reason = !current || current.isActive === false
                        ? `${label} is no longer available`
                        : `Insufficient stock for ${label} (available: ${current.stock}, requested: ${quantity})`;
                    const err = new Error(reason);
                    err.statusCode = 409;
                    throw err;
                }
            }

            reserved.push({ product: productId, quantity });
        }

        return reserved;
    } catch (error) {
        if (reserved.length > 0 && !options.skipRollbackOnError) {
            await releaseReservedItems(reserved, effectiveCheckoutId);
        }
        throw error;
    }
};

/**
 * Idempotent compensating release: when `checkoutId` is supplied, uses the atomic
 * `pendingReservations.checkoutId` guard so duplicate or crash-retried calls never
 * release the same reservation twice or drive `reservedStock` negative.
 */
const releaseReservedItems = async (items, checkoutId = null, options = {}) => {
    const effectiveCheckoutId = checkoutId ? String(checkoutId) : null;
    const failAfterCount = Number.isInteger(options.failAfterCount) ? options.failAfterCount : null;

    for (let idx = 0; idx < items.length; idx += 1) {
        if (failAfterCount !== null && idx >= failAfterCount) {
            const injected = new Error('Simulated crash during reservation release');
            injected.code = 'INJECTED_CRASH';
            throw injected;
        }

        const item = items[idx];
        const productId = item.product._id || item.product;
        const quantity = Number(item.quantity || 0);
        if (quantity <= 0) continue;

        if (effectiveCheckoutId) {
            const updated = await Product.findOneAndUpdate(
                {
                    _id: productId,
                    'pendingReservations.checkoutId': effectiveCheckoutId,
                    reservedStock: { $gte: quantity },
                },
                {
                    $inc: { stock: quantity, reservedStock: -quantity },
                    $pull: { pendingReservations: { checkoutId: effectiveCheckoutId } },
                },
                { returnDocument: 'after' }
            );

            if (!updated) {
                // Handle legacy/skewed reservedStock cleanly while still removing ledger entry once
                await Product.findOneAndUpdate(
                    {
                        _id: productId,
                        'pendingReservations.checkoutId': effectiveCheckoutId,
                    },
                    [
                        {
                            $set: {
                                stock: { $add: ['$stock', quantity] },
                                reservedStock: { $max: [0, { $subtract: ['$reservedStock', quantity] }] },
                                pendingReservations: {
                                    $filter: {
                                        input: '$pendingReservations',
                                        as: 'r',
                                        cond: { $ne: ['$$r.checkoutId', effectiveCheckoutId] },
                                    },
                                },
                            },
                        },
                    ],
                    { updatePipeline: true }
                );
            }
        } else {
            const decWithGuard = await Product.findOneAndUpdate(
                { _id: productId, reservedStock: { $gte: quantity } },
                { $inc: { stock: quantity, reservedStock: -quantity } },
                { returnDocument: 'after' }
            );

            if (!decWithGuard) {
                await Product.findByIdAndUpdate(productId, {
                    $inc: { stock: quantity },
                    $set: { reservedStock: 0 },
                });
            }
        }
    }
};

/**
 * Idempotently finalize committed reservation after payment succeeds
 * (`stock` was already decremented at reservation time).
 */
const commitReservedItems = async (items, checkoutId = null, options = {}) => {
    const effectiveCheckoutId = checkoutId ? String(checkoutId) : null;
    const failAfterCount = Number.isInteger(options.failAfterCount) ? options.failAfterCount : null;

    for (let idx = 0; idx < items.length; idx += 1) {
        if (failAfterCount !== null && idx >= failAfterCount) {
            const injected = new Error('Simulated crash during reservation commit');
            injected.code = 'INJECTED_CRASH';
            throw injected;
        }

        const item = items[idx];
        const productId = item.product._id || item.product;
        const quantity = Number(item.quantity || 0);
        if (quantity <= 0) continue;

        if (effectiveCheckoutId) {
            const updated = await Product.findOneAndUpdate(
                {
                    _id: productId,
                    'pendingReservations.checkoutId': effectiveCheckoutId,
                    reservedStock: { $gte: quantity },
                },
                {
                    $inc: { reservedStock: -quantity },
                    $pull: { pendingReservations: { checkoutId: effectiveCheckoutId } },
                },
                { returnDocument: 'after' }
            );

            if (!updated) {
                await Product.findOneAndUpdate(
                    {
                        _id: productId,
                        'pendingReservations.checkoutId': effectiveCheckoutId,
                    },
                    [
                        {
                            $set: {
                                reservedStock: { $max: [0, { $subtract: ['$reservedStock', quantity] }] },
                                pendingReservations: {
                                    $filter: {
                                        input: '$pendingReservations',
                                        as: 'r',
                                        cond: { $ne: ['$$r.checkoutId', effectiveCheckoutId] },
                                    },
                                },
                            },
                        },
                    ],
                    { updatePipeline: true }
                );
            }
        } else {
            const updated = await Product.findOneAndUpdate(
                { _id: productId, reservedStock: { $gte: quantity } },
                { $inc: { reservedStock: -quantity } },
                { returnDocument: 'after' }
            );

            if (!updated) {
                await Product.findByIdAndUpdate(productId, { $set: { reservedStock: 0 } });
            }
        }
    }
};

module.exports = {
    reserveItemsAtomically,
    releaseReservedItems,
    commitReservedItems,
};
