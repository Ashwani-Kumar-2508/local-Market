const mongoose = require('mongoose');

const shopSchema = new mongoose.Schema({
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    name: {
        type: String,
        required: true
    },
    description: {
        type: String,
        required: true
    },
    category: {
        type: String,
        required: true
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
    },
    image: {
        type: String,
        default: 'https://via.placeholder.com/300x200?text=Shop+Image'
    },
    isVerified: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

shopSchema.index({ "address.location": "2dsphere" });

module.exports = mongoose.model('Shop', shopSchema);
