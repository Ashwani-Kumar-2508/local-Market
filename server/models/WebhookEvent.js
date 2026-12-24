const mongoose = require('mongoose');

const webhookEventSchema = new mongoose.Schema({
    eventId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    eventType: {
        type: String,
        required: true
    },
    checkoutId: {
        type: String,
        default: null
    },
    stripeSessionId: {
        type: String,
        default: null
    },
    status: {
        type: String,
        enum: ['received', 'processing', 'processed', 'ignored', 'failed'],
        default: 'received'
    },
    attemptCount: {
        type: Number,
        default: 0
    },
    processingStartedAt: {
        type: Date,
        default: null
    },
    processingToken: {
        type: String,
        default: null
    },
    note: {
        type: String,
        default: ''
    },
    lastError: {
        type: String,
        default: ''
    },
    receivedAt: {
        type: Date,
        default: Date.now
    },
    processedAt: {
        type: Date,
        default: null
    }
}, { timestamps: true });

webhookEventSchema.index({ status: 1, processingStartedAt: 1 });

module.exports = mongoose.model('WebhookEvent', webhookEventSchema);
