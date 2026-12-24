const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Shop = require('../models/Shop');
const Checkout = require('../models/Checkout');
const WebhookEvent = require('../models/WebhookEvent');
const sendEmail = require('../utils/sendEmail');
const { recordAuditLog } = require('../services/auditService');
const { isShopPubliclyVisible } = require('../services/shopVisibility');
const { calculateCheckoutQuote } = require('../services/pricingService');
const { loadPopulatedCart } = require('./cartController');
const {
    createCheckoutAndSession,
    releaseCheckoutReservation,
    reconcileExpiredCheckouts,
    handleStripePaymentSuccess,
    handleStripePaymentFailureOrExpiry,
    handleStripeRefund,
} = require('../services/checkoutService');
const {
    canTransitionOrderStatus,
    requiresPaidPaymentForFulfillment,
} = require('../services/orderLifecycle');

let stripeClient = process.env.STRIPE_SECRET ? require('stripe')(process.env.STRIPE_SECRET) : null;

const getStripeClient = () => {
    if (!stripeClient && process.env.STRIPE_SECRET) {
        stripeClient = require('stripe')(process.env.STRIPE_SECRET);
    }
    return stripeClient;
};

const setStripeClientForTests = (client) => {
    stripeClient = client;
};

// @desc    Get authoritative backend checkout quote from current cart
// @route   POST /api/orders/quote
// @access  Private (Customer)
const getCheckoutQuote = async (req, res) => {
    try {
        await reconcileExpiredCheckouts();
        const cart = await loadPopulatedCart(req.user._id);
        if (!cart || !cart.items || cart.items.length === 0) {
            return res.status(400).json({ message: 'Your cart is empty' });
        }

        const unavailable = [];
        const validItems = [];
        for (const item of cart.items) {
            const p = item.product;
            if (!p || p.isActive === false || !p.shop || !isShopPubliclyVisible(p.shop)) {
                unavailable.push({ name: p?.name || 'Unknown product', reason: 'Unavailable product or inactive shop' });
                continue;
            }
            if (item.quantity > p.stock) {
                unavailable.push({ name: p.name, reason: `Only ${p.stock} available in stock` });
                continue;
            }
            validItems.push(item);
        }

        if (unavailable.length > 0) {
            return res.status(409).json({
                message: 'Some items in your cart are unavailable or exceed stock',
                unavailable,
            });
        }

        const quote = calculateCheckoutQuote(validItems);
        return res.json(quote);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Create multi-vendor Checkout, reserve stock, and create Stripe Checkout Session
// @route   POST /api/orders/create-checkout-session
// @access  Private (Customer)
const createCheckoutSession = async (req, res) => {
    const client = getStripeClient();
    if (!client) {
        return res.status(503).json({ message: 'Stripe is not configured on this server' });
    }

    try {
        const idempotencyKey = req.get('Idempotency-Key') || req.body.idempotencyKey || null;
        const { addressId, shippingAddress, saveAddress = false } = req.body;

        const result = await createCheckoutAndSession({
            user: req.user,
            addressId,
            shippingAddress,
            saveAddress,
            idempotencyKey,
            stripeClient: client,
            frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
        });

        return res.status(result.reused ? 200 : 201).json({
            id: result.sessionId,
            url: result.sessionUrl,
            checkoutId: result.checkout.checkoutId,
            reused: result.reused,
            checkout: result.checkout,
            orders: result.orders,
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

const getWebhookStaleMs = () => {
    const parsed = Number(process.env.WEBHOOK_PROCESSING_STALE_MS);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    return 60 * 1000; // 60 seconds
};

const acquireWebhookEventLock = async ({ eventId, eventType, checkoutId, stripeSessionId }) => {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - getWebhookStaleMs());
    const lockToken = crypto.randomUUID();

    // 1. Reclaim any previously failed, received, or stale-processing event record atomically with fencing token
    const reclaimed = await WebhookEvent.findOneAndUpdate(
        {
            eventId,
            $or: [
                { status: { $in: ['failed', 'received'] } },
                { status: 'processing', processingStartedAt: { $lte: staleCutoff } },
            ],
        },
        {
            $set: {
                status: 'processing',
                processingStartedAt: now,
                processingToken: lockToken,
                lastError: '',
                ...(checkoutId ? { checkoutId } : {}),
                ...(stripeSessionId ? { stripeSessionId } : {}),
            },
            $inc: { attemptCount: 1 },
        },
        { returnDocument: 'after' }
    );
    if (reclaimed) return { acquired: true, doc: reclaimed, lockToken };

    // 2. Otherwise insert a fresh event record in 'processing' state with fencing token
    try {
        const created = await WebhookEvent.create({
            eventId,
            eventType,
            checkoutId,
            stripeSessionId,
            status: 'processing',
            attemptCount: 1,
            processingStartedAt: now,
            processingToken: lockToken,
        });
        return { acquired: true, doc: created, lockToken };
    } catch (err) {
        if (!err || err.code !== 11000) throw err;
    }

    // 3. Handle concurrent insert or already-completed event
    const existing = await WebhookEvent.findOne({ eventId });
    if (!existing) return { acquired: false, state: 'missing' };

    if (existing.status === 'processed' || existing.status === 'ignored') {
        return { acquired: false, state: 'duplicate_completed', doc: existing };
    }

    // Try reclaiming once more if status became failed/stale during race
    const staleAfterRace = new Date(Date.now() - getWebhookStaleMs());
    const reclaimedRace = await WebhookEvent.findOneAndUpdate(
        {
            eventId,
            $or: [
                { status: { $in: ['failed', 'received'] } },
                { status: 'processing', processingStartedAt: { $lte: staleAfterRace } },
            ],
        },
        {
            $set: {
                status: 'processing',
                processingStartedAt: new Date(),
                processingToken: lockToken,
                lastError: '',
            },
            $inc: { attemptCount: 1 },
        },
        { returnDocument: 'after' }
    );
    if (reclaimedRace) return { acquired: true, doc: reclaimedRace, lockToken };

    return { acquired: false, state: 'in_flight', doc: existing };
};

// @desc    Stripe Webhook Endpoint (raw body required for signature verification)
// @route   POST /api/orders/webhook
// @access  Public (Stripe-Signature verified)
const handleStripeWebhook = async (req, res) => {
    const client = getStripeClient();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!client || !webhookSecret) {
        return res.status(503).json({ message: 'Stripe webhook secret is not configured' });
    }

    const sig = req.headers['stripe-signature'];
    if (!sig) {
        return res.status(400).json({ message: 'Missing Stripe-Signature header' });
    }

    let event;
    try {
        event = client.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err) {
        return res.status(400).json({ message: `Webhook signature verification failed: ${err.message}` });
    }

    const obj = event.data?.object || {};
    const checkoutId = obj.metadata?.checkoutId || null;
    const stripeSessionId = event.type.startsWith('checkout.session.') ? obj.id : null;

    let lockResult;
    try {
        lockResult = await acquireWebhookEventLock({
            eventId: event.id,
            eventType: event.type,
            checkoutId,
            stripeSessionId,
        });
    } catch (err) {
        return res.status(500).json({ message: err.message });
    }

    if (!lockResult.acquired) {
        if (lockResult.state === 'duplicate_completed') {
            return res.status(200).json({
                received: true,
                duplicate: true,
                outcome: lockResult.doc?.note || lockResult.doc?.status,
            });
        }
        return res.status(409).json({
            received: false,
            retryable: true,
            message: 'Webhook event is currently being processed; retry shortly.',
        });
    }

    const webhookDoc = lockResult.doc;
    const lockToken = lockResult.lockToken;

    try {
        let outcome = { ok: true, status: 'ignored' };

        if (event.type === 'checkout.session.completed') {
            if (obj.payment_status === 'paid') {
                outcome = await handleStripePaymentSuccess({
                    checkoutId,
                    stripeSessionId: obj.id,
                    paymentIntentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id,
                    amountTotalPaise: obj.amount_total,
                    currency: obj.currency,
                });
            } else {
                outcome = { ok: true, status: 'awaiting_async_payment' };
            }
        } else if (event.type === 'checkout.session.async_payment_succeeded') {
            outcome = await handleStripePaymentSuccess({
                checkoutId,
                stripeSessionId: obj.id,
                paymentIntentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id,
                amountTotalPaise: obj.amount_total,
                currency: obj.currency,
            });
        } else if (event.type === 'checkout.session.async_payment_failed') {
            outcome = await handleStripePaymentFailureOrExpiry({
                checkoutId,
                stripeSessionId: obj.id,
                paymentIntentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id,
                targetStatus: 'failed',
                reason: 'Async Stripe payment failed',
            });
        } else if (event.type === 'checkout.session.expired') {
            outcome = await handleStripePaymentFailureOrExpiry({
                checkoutId,
                stripeSessionId: obj.id,
                targetStatus: 'expired',
                reason: 'Stripe Checkout session expired',
            });
        } else if (event.type === 'payment_intent.succeeded') {
            outcome = await handleStripePaymentSuccess({
                checkoutId,
                paymentIntentId: obj.id,
                amountTotalPaise: obj.amount_received ?? obj.amount,
                currency: obj.currency,
            });
        } else if (event.type === 'payment_intent.payment_failed') {
            outcome = await handleStripePaymentFailureOrExpiry({
                checkoutId,
                paymentIntentId: obj.id,
                targetStatus: 'failed',
                reason: obj.last_payment_error?.message || 'Stripe payment intent failed',
            });
        } else if (event.type === 'charge.refunded') {
            const firstRefundId = obj.refunds?.data?.[0]?.id || (obj.id ? `ch_ref_${obj.id}_${obj.amount_refunded ?? 'full'}` : null);
            outcome = await handleStripeRefund({
                checkoutId,
                paymentIntentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id,
                refundId: firstRefundId,
                eventId: event.id,
                amountRefundedPaise: obj.amount_refunded,
                currency: obj.currency,
            });
        } else if (event.type === 'refund.created' || event.type === 'refund.updated') {
            if (obj.status && obj.status !== 'succeeded' && obj.status !== 'pending') {
                outcome = { ok: true, status: `refund_status_${obj.status}` };
            } else {
                outcome = await handleStripeRefund({
                    checkoutId,
                    paymentIntentId: typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id,
                    refundId: obj.id,
                    eventId: event.id,
                    refundDeltaPaise: obj.amount,
                    currency: obj.currency,
                });
            }
        }

        if (outcome.status === 'not_found') {
            await WebhookEvent.findOneAndUpdate(
                { _id: webhookDoc._id, processingToken: lockToken },
                {
                    $set: {
                        status: 'failed',
                        lastError: outcome.reason || 'Referenced checkout not found',
                        note: 'not_found',
                    },
                }
            );
            return res.status(404).json({ received: false, retryable: true, outcome: 'not_found' });
        }

        const finalizedDoc = await WebhookEvent.findOneAndUpdate(
            { _id: webhookDoc._id, processingToken: lockToken },
            {
                $set: {
                    status: outcome.status === 'ignored' ? 'ignored' : 'processed',
                    note: outcome.status || '',
                    lastError: '',
                    processedAt: new Date(),
                },
            },
            { returnDocument: 'after' }
        );

        if (!finalizedDoc) {
            return res.status(409).json({
                received: false,
                retryable: true,
                message: 'Webhook lock was reclaimed by a newer worker',
            });
        }

        return res.status(200).json({ received: true, outcome: outcome.status });
    } catch (error) {
        await WebhookEvent.findOneAndUpdate(
            { _id: webhookDoc._id, processingToken: lockToken },
            {
                $set: {
                    status: 'failed',
                    lastError: error.message,
                    note: 'failed',
                },
            }
        ).catch(() => {});
        return res.status(500).json({ message: error.message, retryable: true });
    }
};

// @desc    Retrieve parent Checkout & child shop Orders status (never marks paid on redirect)
// @route   GET /api/orders/checkout/:checkoutId
// @access  Private
const getCheckoutStatus = async (req, res) => {
    try {
        await reconcileExpiredCheckouts();
        const checkout = await Checkout.findOne({ checkoutId: req.params.checkoutId }).populate({
            path: 'orders',
            populate: { path: 'shop', select: 'name category' },
        });
        if (!checkout) {
            return res.status(404).json({ message: 'Checkout not found' });
        }
        if (checkout.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized to view this checkout' });
        }
        return res.json(checkout);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Cancel an unpaid checkout and release its inventory reservation once
// @route   POST /api/orders/checkout/:checkoutId/cancel
// @access  Private (Customer)
const cancelUnpaidCheckout = async (req, res) => {
    try {
        const checkout = await Checkout.findOne({ checkoutId: req.params.checkoutId });
        if (!checkout) {
            return res.status(404).json({ message: 'Checkout not found' });
        }
        if (checkout.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to cancel this checkout' });
        }
        if (checkout.paymentStatus === 'paid') {
            return res.status(400).json({ message: 'Paid checkouts cannot be cancelled here; request order cancellation instead' });
        }

        const released = await releaseCheckoutReservation(
            checkout._id,
            'cancelled',
            'released',
            req.body?.reason || 'Cancelled by customer before payment'
        );

        const refreshed = await Checkout.findById(checkout._id).populate({
            path: 'orders',
            populate: { path: 'shop', select: 'name category' },
        });

        return res.json({
            cancelled: Boolean(released),
            checkout: refreshed,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Customer order cancellation / cancellation request
// @route   POST /api/orders/:id/cancel
// @access  Private (Customer)
const cancelOrder = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid order ID' });
    }

    try {
        const order = await Order.findById(req.params.id);
        if (!order) return res.status(404).json({ message: 'Order not found' });
        if (order.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to cancel this order' });
        }

        if (order.paymentStatus === 'pending' && order.checkout) {
            await releaseCheckoutReservation(
                order.checkout,
                'cancelled',
                'released',
                req.body?.reason || 'Cancelled by customer before payment'
            );
            const updated = await Order.findById(order._id).populate('shop', 'name category');
            return res.json(updated);
        }

        if (!['placed', 'processing'].includes(order.orderStatus)) {
            return res.status(400).json({
                message: `Orders in status '${order.orderStatus}' cannot be cancelled directly`,
            });
        }

        order.orderStatus = 'cancellation-requested';
        order.cancellation = {
            requestedAt: new Date(),
            requestedBy: req.user._id,
            reason: req.body?.reason || 'Customer requested cancellation',
            refundStatus: order.paymentStatus === 'paid' ? 'pending_manual_review' : 'none',
        };
        order.statusHistory.push({
            status: 'cancellation-requested',
            note: order.cancellation.reason,
            timestamp: new Date(),
        });
        await order.save();

        const populated = await Order.findById(order._id).populate('shop', 'name category');
        return res.json(populated);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get order by ID (customer owner, owning shop owner, or admin only)
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid order ID' });
    }

    try {
        const order = await Order.findById(req.params.id)
            .populate('user', 'name email')
            .populate('shop', 'name owner category')
            .populate('checkout', 'checkoutId paymentStatus pricingSnapshot');

        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        const isOrderCustomer = order.user?._id?.toString() === req.user._id.toString();
        const isOwningMerchant = req.user.role === 'shop-owner' && order.shop?.owner?.toString() === req.user._id.toString();

        if (!isOrderCustomer && !isOwningMerchant && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }

        return res.json(order);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get logged-in user's orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = async (req, res) => {
    try {
        await reconcileExpiredCheckouts();
        const orders = await Order.find({ user: req.user._id })
            .populate('shop', 'name category')
            .populate('checkout', 'checkoutId paymentStatus refundedAmountPaise pricingSnapshot reservationExpiresAt')
            .sort({ createdAt: -1 })
            .limit(100);
        return res.json(orders);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get logged-in user's parent checkouts with child shop orders
// @route   GET /api/orders/mycheckouts
// @access  Private
const getMyCheckouts = async (req, res) => {
    try {
        await reconcileExpiredCheckouts();
        const checkouts = await Checkout.find({ user: req.user._id })
            .populate({
                path: 'orders',
                populate: { path: 'shop', select: 'name category' },
            })
            .sort({ createdAt: -1 })
            .limit(100);
        return res.json(checkouts);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Get shop orders (owning shop-owner only)
// @route   GET /api/orders/shop/:shopId
// @access  Private (Shop Owner)
const getShopOrders = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.shopId)) {
        return res.status(400).json({ message: 'Invalid shop ID' });
    }

    try {
        const shop = await Shop.findById(req.params.shopId);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });
        if (shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to view orders for this shop' });
        }

        const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
        const paymentStatus = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus.trim() : 'all';
        const orderStatus = typeof req.query.orderStatus === 'string' ? req.query.orderStatus.trim() : 'all';
        const { startDate, endDate } = req.query;
        const query = { shop: req.params.shopId };
        if (paymentStatus && paymentStatus !== 'all') query.paymentStatus = paymentStatus;
        if (orderStatus && orderStatus !== 'all') query.orderStatus = orderStatus;
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) {
                const s = new Date(startDate);
                if (!Number.isNaN(s.getTime())) query.createdAt.$gte = s;
            }
            if (endDate) {
                const e = new Date(endDate);
                if (!Number.isNaN(e.getTime())) {
                    e.setHours(23, 59, 59, 999);
                    query.createdAt.$lte = e;
                }
            }
            if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
        }
        if (rawSearch) {
            const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.$or = [
                { checkoutReference: { $regex: escaped, $options: 'i' } },
                ...(mongoose.Types.ObjectId.isValid(rawSearch) ? [{ _id: rawSearch }] : []),
            ];
        }

        const orders = await Order.find(query)
            .populate('user', 'name')
            .sort({ createdAt: -1 })
            .limit(100);
        return res.json(orders);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Update order fulfilment status (owning shop-owner only, lifecycle enforced)
// @route   PUT /api/orders/:id/status
// @access  Private (Shop Owner)
const updateOrderStatus = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid order ID' });
    }

    const nextStatus = req.body.status;
    if (!nextStatus) {
        return res.status(400).json({ message: 'Target order status is required' });
    }

    try {
        const order = await Order.findById(req.params.id)
            .populate('user', 'name email')
            .populate('shop', 'name owner');
        if (!order) return res.status(404).json({ message: 'Order not found' });

        if (!order.shop || order.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to update orders for this shop' });
        }

        if (requiresPaidPaymentForFulfillment(nextStatus) && order.paymentStatus !== 'paid') {
            return res.status(400).json({
                message: `Cannot move order to '${nextStatus}' while paymentStatus is '${order.paymentStatus}'`,
            });
        }

        if (!canTransitionOrderStatus(order.orderStatus, nextStatus)) {
            return res.status(400).json({
                message: `Invalid status transition from '${order.orderStatus}' to '${nextStatus}'`,
            });
        }

        const previousStatus = order.orderStatus;
        order.orderStatus = nextStatus;
        order.statusHistory.push({
            status: nextStatus,
            note: String(req.body.note || '').trim().slice(0, 300),
            timestamp: new Date(),
        });

        // If merchant cancels a paid order, mark refund_pending (never falsely mark refunded)
        if (nextStatus === 'cancelled' && ['paid', 'partially_refunded'].includes(order.paymentStatus)) {
            order.paymentStatus = 'refund_pending';
            order.cancellation = {
                ...(order.cancellation || {}),
                cancelledAt: new Date(),
                cancelledBy: req.user._id,
                reason: String(req.body.note || order.cancellation?.reason || 'Cancelled by merchant').trim().slice(0, 300),
                refundStatus: 'pending_manual_review',
            };
        }

        const updatedOrder = await order.save();

        await recordAuditLog({
            actor: req.user,
            action: 'order.status_updated',
            resourceType: 'order',
            resourceId: order._id,
            changes: { from: previousStatus, to: nextStatus, paymentStatus: order.paymentStatus },
        });

        if (['shipped', 'out-for-delivery', 'delivered'].includes(nextStatus) && order.user?.email) {
            let statusMessage = 'Your order status has been updated.';
            if (nextStatus === 'shipped') statusMessage = 'Your order has been shipped and is on its way!';
            if (nextStatus === 'out-for-delivery') statusMessage = 'Your order is out for delivery!';
            if (nextStatus === 'delivered') statusMessage = 'Your order has been delivered. Enjoy your purchase!';

            const emailHtml = `
                <h2>Order Update from LocalShop Marketplace</h2>
                <p>Hello ${order.user.name},</p>
                <p>Your order from <strong>${order.shop.name}</strong> is now <strong>${nextStatus.toUpperCase()}</strong>.</p>
                <p>${statusMessage}</p>
                <p>Order ID: ${order._id}</p>
            `;

            try {
                await sendEmail({
                    email: order.user.email,
                    subject: `Your Order is ${nextStatus.toUpperCase()}`,
                    html: emailHtml,
                });
            } catch (emailErr) {
                console.error('Failed to send order status email:', emailErr);
            }
        }

        return res.json(updatedOrder);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getCheckoutQuote,
    createCheckoutSession,
    handleStripeWebhook,
    getCheckoutStatus,
    cancelUnpaidCheckout,
    cancelOrder,
    getOrderById,
    getMyOrders,
    getMyCheckouts,
    getShopOrders,
    updateOrderStatus,
    setStripeClientForTests,
};
