const mongoose = require('mongoose');

const addressSnapshotSchema = new mongoose.Schema({
    recipientName: { type: String, required: true },
    contactNumber: { type: String, required: true },
    addressLine1: { type: String, required: true },
    addressLine2: { type: String, default: '' },
    city: { type: String, required: true },
    state: { type: String, required: true },
    postalCode: { type: String, required: true },
    country: { type: String, required: true, default: 'India' },
    deliveryInstructions: { type: String, default: '' }
}, { _id: false });

const reservedItemSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    shop: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop', required: true },
    name: { type: String, required: true },
    image: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unitPricePaise: { type: Number, required: true, min: 0 },
    lineTotalPaise: { type: Number, required: true, min: 0 }
}, { _id: false });

const checkoutSchema = new mongoose.Schema({
    checkoutId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    idempotencyKey: {
        type: String,
        default: null
    },
    idempotencyRequestHash: {
        type: String,
        default: null
    },
    currency: {
        type: String,
        required: true,
        default: 'inr',
        lowercase: true
    },
    pricingSnapshot: {
        policyMode: { type: String, required: true },
        policyDescription: { type: String, default: '' },
        taxRateBps: { type: Number, default: 0 },
        subtotalPaise: { type: Number, required: true },
        discountPaise: { type: Number, default: 0 },
        deliveryFeePaise: { type: Number, default: 0 },
        taxPaise: { type: Number, default: 0 },
        totalPaise: { type: Number, required: true },
        subtotal: { type: Number, required: true },
        discount: { type: Number, default: 0 },
        deliveryFee: { type: Number, default: 0 },
        tax: { type: Number, default: 0 },
        total: { type: Number, required: true },
        shopBreakdowns: [{
            shop: { type: mongoose.Schema.Types.ObjectId, ref: 'Shop' },
            shopName: String,
            subtotalPaise: Number,
            discountPaise: Number,
            deliveryFeePaise: Number,
            taxPaise: Number,
            totalPaise: Number
        }]
    },
    totalAmountPaise: {
        type: Number,
        required: true,
        min: 0
    },
    shippingAddressSnapshot: {
        type: addressSnapshotSchema,
        required: true
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid', 'failed', 'expired', 'cancelled', 'conflict_refund_required', 'refund_pending', 'partially_refunded', 'refunded'],
        default: 'pending'
    },
    refundedAmountPaise: {
        type: Number,
        default: 0,
        min: 0
    },
    refundRecords: [{
        _id: false,
        refundId: { type: String, required: true },
        amountPaise: { type: Number, required: true, min: 0 },
        eventId: { type: String, default: '' },
        status: { type: String, default: 'succeeded' },
        createdAt: { type: Date, default: Date.now }
    }],
    reservationStatus: {
        type: String,
        enum: ['not_started', 'reserving', 'reserved', 'committing', 'committed', 'releasing', 'released', 'expired', 'conflict'],
        default: 'not_started'
    },
    operationStage: {
        type: String,
        enum: ['created', 'reserving_stock', 'stock_reserved', 'creating_stripe_session', 'awaiting_payment', 'committing_payment', 'releasing_stock', 'completed'],
        default: 'created'
    },
    lastRecoveryAttemptAt: {
        type: Date,
        default: null
    },
    reservedItems: [reservedItemSchema],
    reservationExpiresAt: {
        type: Date,
        required: true,
        index: true
    },
    stripeSessionId: {
        type: String,
        default: null,
        index: true
    },
    stripeSessionUrl: {
        type: String,
        default: null
    },
    stripePaymentIntentId: {
        type: String,
        default: null,
        index: true
    },
    orders: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order'
    }],
    failureReason: {
        type: String,
        default: ''
    },
    paidAt: {
        type: Date,
        default: null
    }
}, { timestamps: true });

checkoutSchema.index(
    { user: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Checkout', checkoutSchema);
