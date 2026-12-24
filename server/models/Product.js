const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
    shop: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Shop',
        required: true,
        index: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        required: true,
        trim: true
    },
    price: {
        type: Number,
        required: true,
        min: 0
    },
    category: {
        type: String,
        required: true,
        trim: true
    },
    stock: {
        type: Number,
        required: true,
        default: 0,
        min: 0
    },
    reservedStock: {
        type: Number,
        default: 0,
        min: 0
    },
    pendingReservations: [{
        _id: false,
        checkoutId: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        createdAt: { type: Date, default: Date.now }
    }],
    lowStockThreshold: {
        type: Number,
        default: 5,
        min: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    archivedAt: {
        type: Date,
        default: null
    },
    archivedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    archiveReason: {
        type: String,
        default: ''
    },
    image: {
        type: String,
        default: '/demo/fallback-product.svg'
    },
    images: [{
        type: String
    }]
}, { timestamps: true });

productSchema.index({ isActive: 1, category: 1, price: 1 });
productSchema.index({ shop: 1, isActive: 1 });
productSchema.index({ 'pendingReservations.checkoutId': 1 });

module.exports = mongoose.model('Product', productSchema);
