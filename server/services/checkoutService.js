const crypto = require('crypto');
const mongoose = require('mongoose');
const Address = require('../models/Address');
const Cart = require('../models/Cart');
const Checkout = require('../models/Checkout');
const Order = require('../models/Order');
const { validateAndNormalizeAddress } = require('../controllers/addressController');
const { calculateCheckoutQuote, fromPaise } = require('./pricingService');
const { isShopPubliclyVisible } = require('./shopVisibility');
const {
    reserveItemsAtomically,
    releaseReservedItems,
    commitReservedItems,
} = require('./inventoryService');

const getReservationTtlMs = () => {
    const parsed = Number(process.env.CHECKOUT_RESERVATION_TTL_MS);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    return 15 * 60 * 1000; // 15 minutes
};

const getStaleOperationGraceMs = () => {
    const parsed = Number(process.env.CHECKOUT_STALE_OP_MS);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    return 2 * 60 * 1000; // 2 minutes for crashed in-flight creation/release/commit
};

const generateCheckoutId = () => {
    return `CHK_${crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
};

const computeCheckoutRequestHash = ({ addressSnapshot, items }) => {
    const normalized = {
        address: {
            recipientName: addressSnapshot.recipientName,
            contactNumber: addressSnapshot.contactNumber,
            addressLine1: addressSnapshot.addressLine1,
            addressLine2: addressSnapshot.addressLine2 || '',
            city: addressSnapshot.city,
            state: addressSnapshot.state,
            postalCode: addressSnapshot.postalCode,
            country: addressSnapshot.country || 'India',
        },
        items: [...items]
            .map((i) => ({
                product: String(i.product._id || i.product),
                quantity: Number(i.quantity),
                unitPricePaise: Number(i.unitPricePaise),
            }))
            .sort((a, b) => a.product.localeCompare(b.product)),
    };
    return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
};

const resolveAddressSnapshot = async ({ userId, addressId, shippingAddress, saveAddress }) => {
    if (addressId) {
        if (!mongoose.Types.ObjectId.isValid(addressId)) {
            const err = new Error('Invalid address ID');
            err.statusCode = 400;
            throw err;
        }
        const saved = await Address.findById(addressId);
        if (!saved) {
            const err = new Error('Shipping address not found');
            err.statusCode = 404;
            throw err;
        }
        if (saved.user.toString() !== userId.toString()) {
            const err = new Error('Not authorized to use this shipping address');
            err.statusCode = 403;
            throw err;
        }
        return {
            recipientName: saved.recipientName,
            contactNumber: saved.contactNumber,
            addressLine1: saved.addressLine1,
            addressLine2: saved.addressLine2 || '',
            city: saved.city,
            state: saved.state,
            postalCode: saved.postalCode,
            country: saved.country || 'India',
            deliveryInstructions: saved.deliveryInstructions || '',
        };
    }

    const normalized = validateAndNormalizeAddress(shippingAddress || {});
    if (saveAddress) {
        const count = await Address.countDocuments({ user: userId });
        await Address.create({
            user: userId,
            ...normalized,
            isDefault: count === 0,
        });
    }
    return normalized;
};

/**
 * Idempotently release a checkout reservation using persistent two-phase status (`releasing` -> targetStatus).
 * If a previous run crashed mid-release while in `releasing`, passing `{ resumeReleasing: true }` safely
 * completes releasing any remaining items without ever double-releasing already released items.
 */
const releaseCheckoutReservation = async (
    checkoutOrId,
    targetPaymentStatus = 'expired',
    targetReservationStatus = 'expired',
    reason = '',
    options = {}
) => {
    const id = checkoutOrId._id || checkoutOrId;
    const allowedFromStatuses = options.resumeReleasing
        ? ['releasing']
        : ['not_started', 'reserving', 'reserved'];

    const locked = await Checkout.findOneAndUpdate(
        {
            _id: id,
            reservationStatus: { $in: allowedFromStatuses },
            paymentStatus: options.resumeReleasing
                ? { $in: ['pending', 'failed', 'expired', 'cancelled'] }
                : 'pending',
        },
        {
            $set: {
                reservationStatus: 'releasing',
                operationStage: 'releasing_stock',
                paymentStatus: targetPaymentStatus,
                lastRecoveryAttemptAt: new Date(),
                ...(reason ? { failureReason: reason } : {}),
            },
        },
        { returnDocument: 'after' }
    );

    if (!locked) return null;

    await releaseReservedItems(locked.reservedItems || [], locked.checkoutId, {
        failAfterCount: options.failReleaseAfterCount,
    });

    const childOrderStatus =
        targetPaymentStatus === 'cancelled' ||
        targetPaymentStatus === 'expired' ||
        targetPaymentStatus === 'failed'
            ? 'cancelled'
            : 'placed';

    await Order.updateMany(
        { _id: { $in: locked.orders || [] }, paymentStatus: 'pending' },
        {
            $set: {
                paymentStatus: targetPaymentStatus,
                orderStatus: childOrderStatus,
            },
            $push: {
                statusHistory: {
                    status: childOrderStatus,
                    note: reason || `Checkout ${targetPaymentStatus}`,
                    timestamp: new Date(),
                },
            },
        }
    );

    const finalized = await Checkout.findOneAndUpdate(
        { _id: locked._id, reservationStatus: 'releasing' },
        {
            $set: {
                reservationStatus: targetReservationStatus,
                operationStage: 'completed',
            },
        },
        { returnDocument: 'after' }
    );

    return finalized || locked;
};

/**
 * Finish finalizing a paid checkout stuck in `committing` after a process crash.
 */
const recoverCommittingCheckout = async (checkout) => {
    await commitReservedItems(checkout.reservedItems || [], checkout.checkoutId);
    await Order.updateMany(
        { _id: { $in: checkout.orders || [] }, paymentStatus: { $ne: 'paid' } },
        {
            $set: {
                paymentStatus: 'paid',
                ...(checkout.stripePaymentIntentId ? { paymentId: checkout.stripePaymentIntentId } : {}),
            },
        }
    );
    const purchasedProductIds = (checkout.reservedItems || []).map((i) => i.product);
    if (purchasedProductIds.length > 0) {
        await Cart.updateOne(
            { user: checkout.user },
            { $pull: { items: { product: { $in: purchasedProductIds } } } }
        );
    }

    return Checkout.findOneAndUpdate(
        { _id: checkout._id, reservationStatus: 'committing' },
        {
            $set: {
                reservationStatus: 'committed',
                operationStage: 'completed',
                lastRecoveryAttemptAt: new Date(),
            },
        },
        { returnDocument: 'after' }
    );
};

/**
 * Explicit idempotent cleanup & crash recovery of expired or interrupted checkouts
 * (completely independent of MongoDB TTL deletion).
 */
const reconcileExpiredCheckouts = async (options = {}) => {
    const now = new Date();
    const staleCutoff = new Date(
        now.getTime() - (Number.isFinite(options.staleMs) ? options.staleMs : getStaleOperationGraceMs())
    );

    let reconciledCount = 0;

    // 1. Recover checkouts stuck in `releasing` (crashed mid-release)
    const stuckReleasing = await Checkout.find({
        reservationStatus: 'releasing',
        updatedAt: { $lte: staleCutoff },
    });
    for (const entry of stuckReleasing) {
        const res = await releaseCheckoutReservation(
            entry._id,
            entry.paymentStatus === 'pending' ? 'expired' : entry.paymentStatus,
            entry.paymentStatus === 'cancelled' || entry.paymentStatus === 'failed' ? 'released' : 'expired',
            entry.failureReason || 'Recovered interrupted reservation release',
            { resumeReleasing: true }
        );
        if (res) reconciledCount += 1;
    }

    // 2. Recover checkouts stuck in `committing` (paid, crashed before commit finished)
    const stuckCommitting = await Checkout.find({
        reservationStatus: 'committing',
        paymentStatus: 'paid',
        updatedAt: { $lte: staleCutoff },
    });
    for (const entry of stuckCommitting) {
        const res = await recoverCommittingCheckout(entry);
        if (res) reconciledCount += 1;
    }

    // 3. Recover orphaned `not_started` / `reserving` checkouts interrupted mid-creation
    const stuckReserving = await Checkout.find({
        paymentStatus: 'pending',
        reservationStatus: { $in: ['not_started', 'reserving'] },
        updatedAt: { $lte: staleCutoff },
    }).select('_id');
    for (const entry of stuckReserving) {
        const res = await releaseCheckoutReservation(
            entry._id,
            'failed',
            'released',
            'Recovered interrupted checkout creation'
        );
        if (res) reconciledCount += 1;
    }

    // 4. Expire timed-out active reservations (`reserved`)
    const expired = await Checkout.find({
        paymentStatus: 'pending',
        reservationStatus: 'reserved',
        reservationExpiresAt: { $lte: now },
    }).select('_id');
    for (const entry of expired) {
        const res = await releaseCheckoutReservation(
            entry._id,
            'expired',
            'expired',
            'Reservation window expired before payment completion'
        );
        if (res) reconciledCount += 1;
    }

    return reconciledCount;
};

/**
 * Create a persistent Checkout record first, reserve stock using atomic single-document guards,
 * create child shop Orders, and create a Stripe Checkout Session using backend-authoritative paise totals.
 */
const createCheckoutAndSession = async ({
    user,
    addressId,
    shippingAddress,
    saveAddress = false,
    idempotencyKey = null,
    stripeClient,
    frontendUrl,
    crashInjection = {},
}) => {
    await reconcileExpiredCheckouts();

    const cleanIdemKey = idempotencyKey && String(idempotencyKey).trim()
        ? String(idempotencyKey).trim().slice(0, 128)
        : null;

    const addressSnapshot = await resolveAddressSnapshot({
        userId: user._id,
        addressId,
        shippingAddress,
        saveAddress,
    });

    const cart = await Cart.findOne({ user: user._id }).populate({
        path: 'items.product',
        populate: { path: 'shop', select: 'name category isActive isPaused registrationStatus' },
    });

    if (cleanIdemKey) {
        const existing = await Checkout.findOne({
            user: user._id,
            idempotencyKey: cleanIdemKey,
        }).populate({
            path: 'orders',
            populate: { path: 'shop', select: 'name category' },
        });

        if (existing && !['failed', 'expired', 'cancelled'].includes(existing.paymentStatus)) {
            if (existing.user.toString() !== user._id.toString()) {
                const err = new Error('Forbidden idempotency key scope');
                err.statusCode = 403;
                throw err;
            }
            if (existing.idempotencyRequestHash && cart && cart.items && cart.items.length > 0 && existing.paymentStatus === 'pending') {
                const currentHash = computeCheckoutRequestHash({
                    addressSnapshot,
                    items: cart.items.filter((e) => e.product).map((e) => ({
                        product: e.product._id,
                        quantity: e.quantity,
                        unitPricePaise: Math.round(Number(e.product.price || 0) * 100),
                    })),
                });
                if (existing.idempotencyRequestHash !== currentHash) {
                    const err = new Error('Idempotency-Key cannot be reused with a different cart or shipping address');
                    err.statusCode = 409;
                    err.code = 'IDEMPOTENCY_PAYLOAD_MISMATCH';
                    throw err;
                }
            }
            return {
                checkout: existing,
                orders: existing.orders || [],
                sessionUrl: existing.stripeSessionUrl,
                sessionId: existing.stripeSessionId,
                reused: true,
            };
        }
    }

    if (!cart || !cart.items || cart.items.length === 0) {
        const err = new Error('Your cart is empty');
        err.statusCode = 400;
        throw err;
    }

    for (const entry of cart.items) {
        if (!entry.product || entry.product.isActive === false) {
            const err = new Error('Cart contains an unavailable product');
            err.statusCode = 400;
            throw err;
        }
        if (!entry.product.shop || !isShopPubliclyVisible(entry.product.shop)) {
            const err = new Error(`Shop for ${entry.product.name} is currently unavailable for purchases`);
            err.statusCode = 400;
            throw err;
        }
    }

    const quote = calculateCheckoutQuote(cart.items);
    if (quote.totalPaise <= 0 || quote.shopBreakdowns.length === 0) {
        const err = new Error('Unable to compute a valid checkout total');
        err.statusCode = 400;
        throw err;
    }

    const reservedItemsPayload = quote.shopBreakdowns.flatMap((group) =>
        group.items.map((item) => ({
            product: item.product,
            shop: item.shop,
            name: item.name,
            image: item.image,
            quantity: item.quantity,
            unitPricePaise: item.unitPricePaise,
            lineTotalPaise: item.lineTotalPaise,
        }))
    );

    const checkoutId = generateCheckoutId();
    const reservationExpiresAt = new Date(Date.now() + getReservationTtlMs());
    const requestHash = computeCheckoutRequestHash({
        addressSnapshot,
        items: reservedItemsPayload,
    });

    // Step 1: Persist Checkout BEFORE mutating product stock so any crash leaves a recoverable record
    // and concurrent duplicate Idempotency-Key submissions fail fast before touching inventory.
    let checkout;
    try {
        checkout = await Checkout.create({
            checkoutId,
            user: user._id,
            idempotencyKey: cleanIdemKey,
            idempotencyRequestHash: cleanIdemKey ? requestHash : null,
            currency: quote.currency,
            pricingSnapshot: {
                policyMode: quote.policyMode,
                policyDescription: quote.policyDescription,
                taxRateBps: quote.taxRateBps,
                subtotalPaise: quote.subtotalPaise,
                discountPaise: quote.discountPaise,
                deliveryFeePaise: quote.deliveryFeePaise,
                taxPaise: quote.taxPaise,
                totalPaise: quote.totalPaise,
                subtotal: quote.subtotal,
                discount: quote.discount,
                deliveryFee: quote.deliveryFee,
                tax: quote.tax,
                total: quote.total,
                shopBreakdowns: quote.shopBreakdowns.map((g) => ({
                    shop: g.shop,
                    shopName: g.shopName,
                    subtotalPaise: g.subtotalPaise,
                    discountPaise: g.discountPaise,
                    deliveryFeePaise: g.deliveryFeePaise,
                    taxPaise: g.taxPaise,
                    totalPaise: g.totalPaise,
                })),
            },
            totalAmountPaise: quote.totalPaise,
            shippingAddressSnapshot: addressSnapshot,
            paymentStatus: 'pending',
            reservationStatus: 'reserving',
            operationStage: 'reserving_stock',
            reservedItems: reservedItemsPayload,
            reservationExpiresAt,
        });
    } catch (createErr) {
        if (createErr && createErr.code === 11000 && cleanIdemKey) {
            let winner = await Checkout.findOne({ user: user._id, idempotencyKey: cleanIdemKey })
                .populate({ path: 'orders', populate: { path: 'shop', select: 'name category' } });
            for (let w = 0; w < 8 && winner && !winner.stripeSessionId && winner.paymentStatus === 'pending'; w += 1) {
                await new Promise((resolve) => setTimeout(resolve, 40));
                winner = await Checkout.findOne({ user: user._id, idempotencyKey: cleanIdemKey })
                    .populate({ path: 'orders', populate: { path: 'shop', select: 'name category' } });
            }
            if (winner && winner.stripeSessionId && !['failed', 'expired', 'cancelled'].includes(winner.paymentStatus)) {
                if (winner.idempotencyRequestHash && winner.idempotencyRequestHash !== requestHash) {
                    const err = new Error('Idempotency-Key cannot be reused with a different cart or shipping address');
                    err.statusCode = 409;
                    err.code = 'IDEMPOTENCY_PAYLOAD_MISMATCH';
                    throw err;
                }
                return {
                    checkout: winner,
                    orders: winner.orders || [],
                    sessionUrl: winner.stripeSessionUrl,
                    sessionId: winner.stripeSessionId,
                    reused: true,
                };
            }
            const conflictErr = new Error('Duplicate checkout request is already in progress; retry shortly');
            conflictErr.statusCode = 409;
            throw conflictErr;
        }
        throw createErr;
    }

    const createdOrderIds = [];

    try {
        // Step 2: Atomically reserve stock per item tagged with checkoutId
        await reserveItemsAtomically(reservedItemsPayload, checkoutId, {
            failAfterCount: crashInjection.failReserveAfterCount,
            skipRollbackOnError: Boolean(crashInjection.simulateUncaughtCrash),
        });

        if (crashInjection.crashBeforeSavingReservedState) {
            const err = new Error('Simulated crash after reserving items before saving reserved state');
            err.code = 'INJECTED_CRASH';
            throw err;
        }

        checkout.reservationStatus = 'reserved';
        checkout.operationStage = 'stock_reserved';
        await checkout.save();

        // Step 3: Create independent shop Order records
        for (let i = 0; i < quote.shopBreakdowns.length; i += 1) {
            if (crashInjection.failOrderCreationAfterCount !== undefined && i >= crashInjection.failOrderCreationAfterCount) {
                const err = new Error('Simulated crash during child order creation');
                err.code = 'INJECTED_CRASH';
                throw err;
            }

            const group = quote.shopBreakdowns[i];
            const order = await Order.create({
                checkout: checkout._id,
                checkoutReference: checkout.checkoutId,
                user: user._id,
                shop: group.shop,
                items: group.items.map((item) => ({
                    product: item.product,
                    name: item.name,
                    image: item.image,
                    price: item.unitPrice,
                    unitPricePaise: item.unitPricePaise,
                    lineTotalPaise: item.lineTotalPaise,
                    quantity: item.quantity,
                })),
                currency: quote.currency,
                subtotalPaise: group.subtotalPaise,
                discountPaise: group.discountPaise,
                deliveryFeePaise: group.deliveryFeePaise,
                taxPaise: group.taxPaise,
                totalAmountPaise: group.totalPaise,
                totalAmount: fromPaise(group.totalPaise),
                shippingAddress: addressSnapshot,
                paymentStatus: 'pending',
                orderStatus: 'placed',
            });
            createdOrderIds.push(order._id);
        }

        checkout.orders = createdOrderIds;
        checkout.operationStage = 'creating_stripe_session';
        await checkout.save();

        if (crashInjection.crashBeforeStripeSession) {
            const err = new Error('Simulated crash before Stripe Checkout session creation');
            err.code = 'INJECTED_CRASH';
            throw err;
        }

        // Step 4: Create Stripe Checkout Session
        const lineItems = [];
        for (const item of reservedItemsPayload) {
            const productData = { name: item.name };
            if (item.image && /^https?:\/\//i.test(item.image)) {
                productData.images = [item.image];
            }
            lineItems.push({
                price_data: {
                    currency: quote.currency,
                    product_data: productData,
                    unit_amount: item.unitPricePaise,
                },
                quantity: item.quantity,
            });
        }

        if (quote.deliveryFeePaise > 0) {
            lineItems.push({
                price_data: {
                    currency: quote.currency,
                    product_data: { name: 'Delivery Charges' },
                    unit_amount: quote.deliveryFeePaise,
                },
                quantity: 1,
            });
        }
        if (quote.taxPaise > 0) {
            lineItems.push({
                price_data: {
                    currency: quote.currency,
                    product_data: { name: 'Configured Tax' },
                    unit_amount: quote.taxPaise,
                },
                quantity: 1,
            });
        }

        const baseUrl = frontendUrl || 'http://localhost:5173';
        const session = await stripeClient.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: lineItems,
            mode: 'payment',
            success_url: `${baseUrl}/orders?checkout_id=${checkout.checkoutId}&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${baseUrl}/orders?checkout_id=${checkout.checkoutId}&canceled=true`,
            metadata: {
                checkoutId: checkout.checkoutId,
                userId: user._id.toString(),
            },
            payment_intent_data: {
                metadata: {
                    checkoutId: checkout.checkoutId,
                    userId: user._id.toString(),
                },
            },
        }, {
            idempotencyKey: `checkout_session_${checkout.checkoutId}`,
        });

        if (crashInjection.crashAfterStripeBeforeSave) {
            const err = new Error('Simulated crash after Stripe session creation before saving reference');
            err.code = 'INJECTED_CRASH';
            throw err;
        }

        checkout.stripeSessionId = session.id;
        checkout.stripeSessionUrl = session.url || null;
        checkout.operationStage = 'awaiting_payment';
        await checkout.save();

        const populatedOrders = await Order.find({ _id: { $in: createdOrderIds } }).populate('shop', 'name category');

        return {
            checkout,
            orders: populatedOrders,
            sessionUrl: session.url,
            sessionId: session.id,
            reused: false,
        };
    } catch (error) {
        if (crashInjection.simulateUncaughtCrash) {
            // Simulate hard process kill: leave DB state unrolled so reconcileExpiredCheckouts proves crash recovery!
            throw error;
        }

        // Normal synchronous error path: clean up created orders & release any reserved items immediately
        await releaseReservedItems(reservedItemsPayload, checkoutId);
        if (createdOrderIds.length > 0) {
            await Order.deleteMany({ _id: { $in: createdOrderIds } });
        }
        await Checkout.deleteOne({ _id: checkout._id });
        throw error;
    }
};

const findCheckoutByRefs = async ({ checkoutId, stripeSessionId, paymentIntentId }) => {
    if (checkoutId) {
        const byId = await Checkout.findOne({ checkoutId });
        if (byId) return byId;
    }
    if (stripeSessionId) {
        const bySession = await Checkout.findOne({ stripeSessionId });
        if (bySession) return bySession;
    }
    if (paymentIntentId) {
        const byPi = await Checkout.findOne({ stripePaymentIntentId: paymentIntentId });
        if (byPi) return byPi;
    }
    return null;
};

/**
 * Reconcile a Stripe payment confirmation against our Checkout record.
 * Validates currency, amount, ownership, idempotency, crash recovery, and post-expiry conflicts.
 */
const handleStripePaymentSuccess = async ({
    checkoutId,
    stripeSessionId,
    paymentIntentId,
    amountTotalPaise,
    currency,
    options = {},
}) => {
    const checkout = await findCheckoutByRefs({ checkoutId, stripeSessionId, paymentIntentId });
    if (!checkout) {
        return { ok: false, status: 'not_found', reason: 'Checkout not found' };
    }

    if (checkout.paymentStatus === 'paid' && checkout.reservationStatus === 'committed') {
        if (paymentIntentId && !checkout.stripePaymentIntentId) {
            checkout.stripePaymentIntentId = paymentIntentId;
            await checkout.save();
        }
        return { ok: true, status: 'already_paid', checkout };
    }

    if (checkout.paymentStatus === 'paid' && checkout.reservationStatus === 'committing') {
        const recovered = await recoverCommittingCheckout(checkout);
        return { ok: true, status: 'committed', checkout: recovered || checkout };
    }

    const normalizedCurrency = currency ? String(currency).toLowerCase() : null;
    if (normalizedCurrency && normalizedCurrency !== checkout.currency) {
        await releaseCheckoutReservation(
            checkout._id,
            'failed',
            'released',
            `Currency mismatch: expected ${checkout.currency}, got ${normalizedCurrency}`
        );
        return { ok: false, status: 'currency_mismatch', checkout };
    }

    if (amountTotalPaise !== undefined && amountTotalPaise !== null && Number(amountTotalPaise) !== checkout.totalAmountPaise) {
        await releaseCheckoutReservation(
            checkout._id,
            'failed',
            'released',
            `Payment amount mismatch: expected ${checkout.totalAmountPaise}, got ${amountTotalPaise}`
        );
        return { ok: false, status: 'amount_mismatch', checkout };
    }

    // Two-phase commit: `reserved` (or `reserving`) -> `committing` -> `committed`
    const committing = await Checkout.findOneAndUpdate(
        { _id: checkout._id, reservationStatus: { $in: ['reserved', 'reserving'] } },
        {
            $set: {
                reservationStatus: 'committing',
                operationStage: 'committing_payment',
                paymentStatus: 'paid',
                paidAt: new Date(),
                ...(stripeSessionId ? { stripeSessionId } : {}),
                ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
            },
        },
        { returnDocument: 'after' }
    );

    if (committing) {
        await commitReservedItems(committing.reservedItems || [], committing.checkoutId, {
            failAfterCount: options.failCommitAfterCount,
        });
        await Order.updateMany(
            { _id: { $in: committing.orders || [] } },
            {
                $set: {
                    paymentStatus: 'paid',
                    ...(paymentIntentId ? { paymentId: paymentIntentId } : {}),
                },
            }
        );

        const purchasedProductIds = (committing.reservedItems || []).map((i) => i.product);
        await Cart.updateOne(
            { user: committing.user },
            { $pull: { items: { product: { $in: purchasedProductIds } } } }
        );

        const committed = await Checkout.findOneAndUpdate(
            { _id: committing._id, reservationStatus: 'committing' },
            {
                $set: {
                    reservationStatus: 'committed',
                    operationStage: 'completed',
                },
            },
            { returnDocument: 'after' }
        );

        return { ok: true, status: 'committed', checkout: committed || committing };
    }

    // Delayed payment arrived AFTER reservation expired or was cancelled -> try re-reserving
    const refreshed = await Checkout.findById(checkout._id);
    if (!refreshed) return { ok: false, status: 'not_found' };
    if (refreshed.paymentStatus === 'paid' && refreshed.reservationStatus === 'committed') {
        return { ok: true, status: 'already_paid', checkout: refreshed };
    }
    if (refreshed.paymentStatus === 'paid' && refreshed.reservationStatus === 'committing') {
        const recovered = await recoverCommittingCheckout(refreshed);
        return { ok: true, status: 'committed', checkout: recovered || refreshed };
    }

    try {
        await reserveItemsAtomically(refreshed.reservedItems || [], refreshed.checkoutId);
        await commitReservedItems(refreshed.reservedItems || [], refreshed.checkoutId);

        refreshed.reservationStatus = 'committed';
        refreshed.operationStage = 'completed';
        refreshed.paymentStatus = 'paid';
        refreshed.paidAt = new Date();
        if (paymentIntentId) refreshed.stripePaymentIntentId = paymentIntentId;
        if (stripeSessionId && !refreshed.stripeSessionId) refreshed.stripeSessionId = stripeSessionId;
        refreshed.failureReason = '';
        await refreshed.save();

        await Order.updateMany(
            { _id: { $in: refreshed.orders || [] } },
            {
                $set: {
                    paymentStatus: 'paid',
                    orderStatus: 'placed',
                    ...(paymentIntentId ? { paymentId: paymentIntentId } : {}),
                },
                $push: {
                    statusHistory: {
                        status: 'placed',
                        note: 'Payment confirmed after reservation expiry; inventory re-secured',
                        timestamp: new Date(),
                    },
                },
            }
        );

        const purchasedProductIds = (refreshed.reservedItems || []).map((i) => i.product);
        await Cart.updateOne(
            { user: refreshed.user },
            { $pull: { items: { product: { $in: purchasedProductIds } } } }
        );

        return { ok: true, status: 're_reserved_and_committed', checkout: refreshed };
    } catch (stockErr) {
        // Oversell prevention: stock is no longer available -> mark conflict / refund required
        refreshed.reservationStatus = 'conflict';
        refreshed.operationStage = 'completed';
        refreshed.paymentStatus = 'conflict_refund_required';
        if (paymentIntentId) refreshed.stripePaymentIntentId = paymentIntentId;
        refreshed.failureReason = `Payment received after reservation expired; ${stockErr.message}. Manual refund required.`;
        await refreshed.save();

        await Order.updateMany(
            { _id: { $in: refreshed.orders || [] } },
            {
                $set: {
                    paymentStatus: 'refund_pending',
                    orderStatus: 'cancelled',
                    ...(paymentIntentId ? { paymentId: paymentIntentId } : {}),
                    'cancellation.cancelledAt': new Date(),
                    'cancellation.reason': refreshed.failureReason,
                    'cancellation.refundStatus': 'pending_manual_review',
                },
                $push: {
                    statusHistory: {
                        status: 'cancelled',
                        note: refreshed.failureReason,
                        timestamp: new Date(),
                    },
                },
            }
        );

        return { ok: false, status: 'conflict_refund_required', checkout: refreshed, reason: refreshed.failureReason };
    }
};

const handleStripePaymentFailureOrExpiry = async ({
    checkoutId,
    stripeSessionId,
    paymentIntentId,
    targetStatus = 'failed',
    reason = '',
}) => {
    const checkout = await findCheckoutByRefs({ checkoutId, stripeSessionId, paymentIntentId });
    if (!checkout) return { ok: false, status: 'not_found' };

    // Never overwrite an already-paid/committed/refunded checkout on stale or out-of-order events
    if (['paid', 'partially_refunded', 'refunded'].includes(checkout.paymentStatus) || checkout.reservationStatus === 'committed') {
        return { ok: true, status: 'ignored_already_paid', checkout };
    }

    const resStatus = targetStatus === 'expired' ? 'expired' : 'released';
    const released = await releaseCheckoutReservation(checkout._id, targetStatus, resStatus, reason);
    return { ok: true, status: released ? targetStatus : 'already_released', checkout: released || checkout };
};

/**
 * Reconcile Stripe refund webhooks (`charge.refunded`, `refund.created`, `refund.updated`).
 * Enforces integer paise math, deduplicates refund records, handles partial vs full refunds,
 * caps refunded amount at original paid total, and updates child orders cleanly.
 * Note on inventory restoration policy: paid post-checkout refunds do NOT automatically
 * increment product stock because shipped/damaged goods require merchant inspection.
 */
const handleStripeRefund = async ({
    checkoutId,
    paymentIntentId,
    refundId = null,
    eventId = '',
    amountRefundedPaise = null,
    refundDeltaPaise = null,
    currency = null,
}) => {
    const checkout = await findCheckoutByRefs({ checkoutId, paymentIntentId });
    if (!checkout) return { ok: false, status: 'not_found', reason: 'Checkout not found for refund' };

    if (!['paid', 'partially_refunded', 'refund_pending', 'conflict_refund_required', 'refunded'].includes(checkout.paymentStatus)) {
        return { ok: true, status: 'ignored_unpaid_checkout', checkout };
    }

    if (currency && String(currency).toLowerCase() !== checkout.currency) {
        return { ok: false, status: 'currency_mismatch', checkout, reason: 'Refund currency mismatch' };
    }

    const dedupeKey = refundId || (eventId ? `evt:${eventId}` : null);
    if (dedupeKey && (checkout.refundRecords || []).some((r) => r.refundId === dedupeKey)) {
        return { ok: true, status: 'duplicate_refund', checkout };
    }

    const totalPaidPaise = Number(checkout.totalAmountPaise || 0);
    const currentRefundedPaise = Number(checkout.refundedAmountPaise || 0);

    let nextRefundedTotalPaise;
    let deltaRecordedPaise;

    if (amountRefundedPaise !== null && amountRefundedPaise !== undefined) {
        const parsedCumulative = Number(amountRefundedPaise);
        if (!Number.isInteger(parsedCumulative) || parsedCumulative < 0) {
            return { ok: false, status: 'invalid_refund_amount', checkout };
        }
        if (parsedCumulative > totalPaidPaise) {
            return {
                ok: false,
                status: 'refund_exceeds_payment',
                checkout,
                reason: `Refund amount ${parsedCumulative} exceeds paid total ${totalPaidPaise}`,
            };
        }
        nextRefundedTotalPaise = Math.max(currentRefundedPaise, parsedCumulative);
        deltaRecordedPaise = Math.max(0, nextRefundedTotalPaise - currentRefundedPaise);
    } else if (refundDeltaPaise !== null && refundDeltaPaise !== undefined) {
        const parsedDelta = Number(refundDeltaPaise);
        if (!Number.isInteger(parsedDelta) || parsedDelta < 0) {
            return { ok: false, status: 'invalid_refund_amount', checkout };
        }
        if (currentRefundedPaise + parsedDelta > totalPaidPaise) {
            return {
                ok: false,
                status: 'refund_exceeds_payment',
                checkout,
                reason: `Cumulative refund ${currentRefundedPaise + parsedDelta} exceeds paid total ${totalPaidPaise}`,
            };
        }
        deltaRecordedPaise = parsedDelta;
        nextRefundedTotalPaise = currentRefundedPaise + parsedDelta;
    } else {
        // Explicit full refund (no partial amount fields present on event)
        nextRefundedTotalPaise = totalPaidPaise;
        deltaRecordedPaise = Math.max(0, totalPaidPaise - currentRefundedPaise);
    }

    const isFullRefund = totalPaidPaise > 0 && nextRefundedTotalPaise >= totalPaidPaise;
    const nextPaymentStatus = isFullRefund
        ? 'refunded'
        : nextRefundedTotalPaise > 0
            ? 'partially_refunded'
            : checkout.paymentStatus;

    checkout.refundedAmountPaise = nextRefundedTotalPaise;
    checkout.paymentStatus = nextPaymentStatus;
    if (dedupeKey) {
        checkout.refundRecords.push({
            refundId: dedupeKey,
            amountPaise: deltaRecordedPaise,
            eventId: eventId || '',
            status: 'succeeded',
            createdAt: new Date(),
        });
    }
    await checkout.save();

    // Monotonically allocate only the new incremental refund delta across child orders
    // so sequential partial refunds never overwrite or shift previously allocated shop refunds.
    const orders = await Order.find({ _id: { $in: checkout.orders || [] } }).sort({ createdAt: 1 });
    if (isFullRefund) {
        for (const order of orders) {
            const ordPaise = Number(order.totalAmountPaise ?? 0);
            order.paymentStatus = 'refunded';
            order.refundedAmountPaise = ordPaise;
            order.cancellation = {
                ...(order.cancellation || {}),
                refundStatus: 'refunded',
            };
            await order.save();
        }
    } else if (deltaRecordedPaise > 0 && orders.length > 0) {
        let remainingDelta = deltaRecordedPaise;
        const prioritized = [
            ...orders.filter((o) => o.paymentStatus === 'refund_pending' || o.orderStatus === 'cancelled'),
            ...orders.filter((o) => o.paymentStatus !== 'refund_pending' && o.orderStatus !== 'cancelled'),
        ];

        for (const order of prioritized) {
            if (remainingDelta <= 0) break;
            const ordTotal = Number(order.totalAmountPaise ?? 0);
            const alreadyRefunded = Number(order.refundedAmountPaise || 0);
            const refundableRoom = Math.max(0, ordTotal - alreadyRefunded);
            if (refundableRoom <= 0) continue;

            const increment = Math.min(refundableRoom, remainingDelta);
            remainingDelta -= increment;
            const nextOrderRefunded = alreadyRefunded + increment;
            order.refundedAmountPaise = nextOrderRefunded;
            if (nextOrderRefunded >= ordTotal && ordTotal > 0) {
                order.paymentStatus = 'refunded';
                order.cancellation = { ...(order.cancellation || {}), refundStatus: 'refunded' };
            } else {
                order.paymentStatus = 'partially_refunded';
            }
            await order.save();
        }
    }

    return {
        ok: true,
        status: isFullRefund ? 'refunded' : 'partially_refunded',
        refundedAmountPaise: nextRefundedTotalPaise,
        checkout,
    };
};

module.exports = {
    getReservationTtlMs,
    getStaleOperationGraceMs,
    resolveAddressSnapshot,
    releaseCheckoutReservation,
    recoverCommittingCheckout,
    reconcileExpiredCheckouts,
    createCheckoutAndSession,
    handleStripePaymentSuccess,
    handleStripePaymentFailureOrExpiry,
    handleStripeRefund,
};
