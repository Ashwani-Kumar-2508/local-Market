const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
    checkout: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Checkout',
        default: null,
        index: true
    },
    checkoutReference: {
        type: String,
        default: null,
        index: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    shop: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Shop',
        required: true,
        index: true
    },
    items: [
        {
            product: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Product',
                required: true
            },
            name: String,
            image: String,
            price: Number,
            unitPricePaise: Number,
            lineTotalPaise: Number,
            quantity: Number
        }
    ],
    currency: {
        type: String,
        default: 'inr',
        lowercase: true
    },
    subtotalPaise: {
        type: Number,
        default: null
    },
    discountPaise: {
        type: Number,
        default: 0
    },
    deliveryFeePaise: {
        type: Number,
        default: 0
    },
    taxPaise: {
        type: Number,
        default: 0
    },
    totalAmountPaise: {
        type: Number,
        default: null
    },
    totalAmount: {
        type: Number,
        required: true
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid', 'failed', 'expired', 'cancelled', 'refund_pending', 'partially_refunded', 'refunded'],
        default: 'pending'
    },
    refundedAmountPaise: {
        type: Number,
        default: 0,
        min: 0
    },
    orderStatus: {
        type: String,
        enum: ['placed', 'processing', 'shipped', 'out-for-delivery', 'delivered', 'cancellation-requested', 'cancelled'],
        default: 'placed'
    },
    statusHistory: [{
        status: { type: String },
        note: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now }
    }],
    shippingAddress: {
        // New immutable snapshot fields
        recipientName: String,
        contactNumber: String,
        addressLine1: String,
        addressLine2: String,
        city: String,
        state: String,
        postalCode: String,
        country: String,
        deliveryInstructions: String,
        // Legacy fields preserved for historical compatibility
        street: String,
        zipCode: String
    },
    cancellation: {
        requestedAt: Date,
        requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        cancelledAt: Date,
        cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        refundStatus: {
            type: String,
            enum: ['none', 'pending_manual_review', 'refunded'],
            default: 'none'
        }
    },
    paymentId: String
}, { timestamps: true });

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ shop: 1, createdAt: -1 });
orderSchema.index({ paymentId: 1 });

// Assign initial status history on creation (Mongoose 9 synchronous hook)
orderSchema.pre('save', function() {
    if (this.isNew && (!this.statusHistory || this.statusHistory.length === 0)) {
        this.statusHistory = [{ status: this.orderStatus, timestamp: new Date() }];
    }
});

module.exports = mongoose.model('Order', orderSchema);
