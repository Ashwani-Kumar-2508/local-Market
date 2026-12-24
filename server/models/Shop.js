const mongoose = require('mongoose');

const shopSchema = new mongoose.Schema({
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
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
    category: {
        type: String,
        required: true
    },
    contactPhone: {
        type: String,
        default: '',
        trim: true
    },
    contactEmail: {
        type: String,
        default: '',
        trim: true
    },
    openingHours: {
        type: String,
        default: '',
        trim: true
    },
    fulfilmentOptions: {
        pickup: { type: Boolean, default: true },
        delivery: { type: Boolean, default: true }
    },
    address: {
        street: String,
        city: String,
        state: String,
        zipCode: String,
        location: {
            type: { type: String, default: 'Point' },
            coordinates: [Number] // GeoJSON [longitude, latitude]
        }
    },
    image: {
        type: String,
        default: '/demo/fallback-shop.svg'
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },
    isPaused: {
        type: Boolean,
        default: false
    },
    registrationStatus: {
        type: String,
        enum: ['draft', 'pending', 'approved', 'rejected', 'suspended'],
        default: 'approved'
    },
    rejectionReason: {
        type: String,
        default: ''
    },
    suspensionReason: {
        type: String,
        default: ''
    },
    reviewedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    reviewedAt: {
        type: Date,
        default: null
    }
}, { timestamps: true });

shopSchema.index({ "address.location": "2dsphere" });
shopSchema.index({ owner: 1, registrationStatus: 1 });

module.exports = mongoose.model('Shop', shopSchema);
