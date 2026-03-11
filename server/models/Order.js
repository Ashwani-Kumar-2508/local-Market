const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    shop: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Shop',
        required: true
    },
    items: [
        {
            product: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'Product',
                required: true
            },
            name: String,
            price: Number,
            quantity: Number
        }
    ],
    totalAmount: {
        type: Number,
        required: true
    },
    paymentStatus: {
        type: String,
        enum: ['pending', 'paid', 'failed'],
        default: 'pending'
    },
    orderStatus: {
        type: String,
        enum: ['placed', 'processing', 'shipped', 'out-for-delivery', 'delivered', 'cancelled'],
        default: 'placed'
    },
    statusHistory: [{
        status: { type: String },
        timestamp: { type: Date, default: Date.now }
    }],
    shippingAddress: {
        street: String,
        city: String,
        state: String,
        zipCode: String
    },
    paymentId: String
}, { timestamps: true });

// Assign initial status history on creation
orderSchema.pre('save', function(next) {
    if (this.isNew && (!this.statusHistory || this.statusHistory.length === 0)) {
        this.statusHistory = [{ status: this.orderStatus, timestamp: new Date() }];
    }
    next();
});

module.exports = mongoose.model('Order', orderSchema);
