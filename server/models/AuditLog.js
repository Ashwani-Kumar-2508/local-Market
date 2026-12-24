const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    actorRole: {
        type: String,
        required: true
    },
    action: {
        type: String,
        required: true,
        index: true
    },
    resourceType: {
        type: String,
        enum: ['user', 'shop', 'product', 'order', 'upload'],
        required: true,
        index: true
    },
    resourceId: {
        type: String,
        required: true
    },
    changes: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    outcome: {
        type: String,
        enum: ['success', 'failure'],
        default: 'success'
    }
}, { timestamps: { createdAt: true, updatedAt: false } });

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ resourceType: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
