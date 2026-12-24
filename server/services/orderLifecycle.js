const VALID_ORDER_TRANSITIONS = {
    placed: ['processing', 'cancellation-requested', 'cancelled'],
    processing: ['shipped', 'cancellation-requested', 'cancelled'],
    shipped: ['out-for-delivery', 'delivered'],
    'out-for-delivery': ['delivered'],
    'cancellation-requested': ['cancelled', 'processing'],
    delivered: [],
    cancelled: [],
};

const FULFILLMENT_STATUSES = new Set([
    'processing',
    'shipped',
    'out-for-delivery',
    'delivered',
]);

const canTransitionOrderStatus = (currentStatus, nextStatus) => {
    const allowed = VALID_ORDER_TRANSITIONS[currentStatus] || [];
    return allowed.includes(nextStatus);
};

const requiresPaidPaymentForFulfillment = (nextStatus) => {
    return FULFILLMENT_STATUSES.has(nextStatus);
};

module.exports = {
    VALID_ORDER_TRANSITIONS,
    FULFILLMENT_STATUSES,
    canTransitionOrderStatus,
    requiresPaidPaymentForFulfillment,
};
