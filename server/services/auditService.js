const AuditLog = require('../models/AuditLog');

const SENSITIVE_KEY_PATTERN = /(password|token|secret|privatekey|apikey|street|addressline|postalcode|zipcode|contactnumber|email|card)/i;

const sanitizeAuditChanges = (value, depth = 0) => {
    if (depth > 8 || value === null || value === undefined) return value;
    if (Array.isArray(value)) {
        return value.map((item) => sanitizeAuditChanges(item, depth + 1));
    }
    if (typeof value === 'object' && !(value instanceof Date)) {
        const clean = {};
        for (const [k, v] of Object.entries(value)) {
            if (SENSITIVE_KEY_PATTERN.test(k)) {
                clean[k] = '[REDACTED]';
            } else {
                clean[k] = sanitizeAuditChanges(v, depth + 1);
            }
        }
        return clean;
    }
    return value;
};

/**
 * Record an administrative or seller audit log entry without storing sensitive credentials,
 * tokens, payment card numbers, or private customer street addresses.
 * When `critical: true`, audit persistence failures propagate so critical mutations do not
 * complete silently without an audit record.
 */
const recordAuditLog = async ({
    actor,
    actorRole,
    action,
    resourceType,
    resourceId,
    changes = {},
    outcome = 'success',
    critical = false,
}) => {
    try {
        if (!actor || !action || !resourceType || !resourceId) {
            if (critical) {
                const err = new Error('Audit log requires actor, action, resourceType, and resourceId');
                err.statusCode = 500;
                throw err;
            }
            return null;
        }
        const safeChanges = sanitizeAuditChanges(changes);
        return await AuditLog.create({
            actor: actor._id || actor,
            actorRole: actorRole || actor.role || 'unknown',
            action,
            resourceType,
            resourceId: String(resourceId),
            changes: safeChanges,
            outcome,
        });
    } catch (error) {
        console.error('AuditLog write error:', error.message);
        if (critical) {
            const err = new Error('Critical audit logging failed; operation aborted');
            err.statusCode = 500;
            err.code = 'AUDIT_LOG_FAILURE';
            throw err;
        }
        return null;
    }
};

module.exports = { recordAuditLog, sanitizeAuditChanges };
