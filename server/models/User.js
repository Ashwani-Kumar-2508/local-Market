const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    firebaseId: {
        type: String,
        required: true,
        unique: true
    },
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    role: {
        type: String,
        enum: ['customer', 'shop-owner', 'admin'],
        default: 'customer'
    },
    status: {
        type: String,
        enum: ['active', 'suspended'],
        default: 'active'
    },
    suspensionReason: {
        type: String,
        default: ''
    },
    suspendedAt: {
        type: Date,
        default: null
    },
    address: {
        street: String,
        city: String,
        state: String,
        zipCode: String,
        location: {
            type: { type: String, default: 'Point' },
            coordinates: [Number] // [longitude, latitude]
        }
    }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
