const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    recipientName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120
    },
    contactNumber: {
        type: String,
        required: true,
        trim: true,
        maxlength: 25
    },
    addressLine1: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    addressLine2: {
        type: String,
        trim: true,
        default: '',
        maxlength: 200
    },
    city: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    state: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    postalCode: {
        type: String,
        required: true,
        trim: true,
        maxlength: 20
    },
    country: {
        type: String,
        required: true,
        trim: true,
        default: 'India',
        maxlength: 100
    },
    deliveryInstructions: {
        type: String,
        trim: true,
        default: '',
        maxlength: 300
    },
    isDefault: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

module.exports = mongoose.model('Address', addressSchema);
