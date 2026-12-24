import { useState, useEffect, useCallback } from 'react';
import { Container, Badge, Spinner, Card, Row, Col, Button, Form, Alert } from 'react-bootstrap';
import {
    ShoppingBag,
    ChevronRight,
    CheckCircle,
    Package,
    Truck,
    Calendar,
    ArrowLeft,
    MapPin,
    Clock,
    Box,
    Home as HomeIcon,
    Star,
    RefreshCw,
    Store,
} from 'lucide-react';
import { useLocation, Link } from 'react-router-dom';
import api from '../services/api';
import { useCart } from '../hooks/useCart';
import toast from 'react-hot-toast';

const statusSteps = [
    { key: 'placed', label: 'Order Placed', icon: CheckCircle },
    { key: 'processing', label: 'Processing', icon: Box },
    { key: 'shipped', label: 'Shipped', icon: Truck },
    { key: 'out-for-delivery', label: 'Out for Delivery', icon: MapPin },
    { key: 'delivered', label: 'Delivered', icon: HomeIcon },
];

const getStepIndex = (status) => {
    if (status === 'cancelled' || status === 'cancellation-requested') return -1;
    return statusSteps.findIndex((s) => s.key === status);
};

const formatShippingAddress = (addr) => {
    if (!addr) return null;
    if (addr.addressLine1) {
        return `${addr.recipientName} (${addr.contactNumber}) — ${addr.addressLine1}${addr.addressLine2 ? `, ${addr.addressLine2}` : ''}, ${addr.city}, ${addr.state} ${addr.postalCode}, ${addr.country || 'India'}`;
    }
    if (addr.street || addr.city) {
        return [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ');
    }
    return null;
};

const Orders = () => {
    const [orders, setOrders] = useState([]);
    const [activeCheckout, setActiveCheckout] = useState(null);
    const [loading, setLoading] = useState(true);
    const [expandedOrder, setExpandedOrder] = useState(null);
    const [reviewForm, setReviewForm] = useState({ orderId: null, rating: 5, comment: '', submitting: false });
    const location = useLocation();
    const { fetchCart } = useCart();

    const query = new URLSearchParams(location.search);
    const checkoutIdParam = query.get('checkout_id');
    const canceledParam = query.get('canceled');

    const loadOrdersAndCheckout = useCallback(async () => {
        try {
            setLoading(true);
            const [ordersRes, checkoutRes] = await Promise.all([
                api.get('/orders/myorders'),
                checkoutIdParam
                    ? api.get(`/orders/checkout/${checkoutIdParam}`).catch(() => null)
                    : Promise.resolve(null),
            ]);
            setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : []);
            if (checkoutRes?.data) {
                setActiveCheckout(checkoutRes.data);
                if (checkoutRes.data.paymentStatus === 'paid') {
                    await fetchCart();
                }
            }
        } catch (error) {
            console.error('Error fetching orders:', error);
        } finally {
            setLoading(false);
        }
    }, [checkoutIdParam, fetchCart]);

    useEffect(() => {
        loadOrdersAndCheckout();
    }, [loadOrdersAndCheckout]);

    const handleCancelUnpaidCheckout = async (checkoutId) => {
        try {
            await api.post(`/orders/checkout/${checkoutId}/cancel`, {
                reason: 'Customer cancelled from checkout status page',
            });
            toast.success('Unpaid checkout cancelled and stock reservation released.');
            await loadOrdersAndCheckout();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not cancel checkout');
        }
    };

    const handleCancelOrder = async (orderId) => {
        try {
            await api.post(`/orders/${orderId}/cancel`, {
                reason: 'Customer requested cancellation',
            });
            toast.success('Cancellation updated.');
            await loadOrdersAndCheckout();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not cancel order');
        }
    };

    const submitReview = async (e, shopId, orderId) => {
        e.preventDefault();
        try {
            setReviewForm((prev) => ({ ...prev, submitting: true }));
            await api.post('/reviews', {
                shopId,
                orderId,
                rating: reviewForm.rating,
                comment: reviewForm.comment,
            });
            toast.success('Review submitted.');
            setReviewForm({ orderId: null, rating: 5, comment: '', submitting: false });
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to submit review');
            setReviewForm((prev) => ({ ...prev, submitting: false }));
        }
    };

    if (loading) {
        return (
            <div className="d-flex flex-column justify-content-center align-items-center py-5 my-5">
                <Spinner animation="border" variant="primary" className="mb-2" />
                <p className="small text-muted mb-0">Loading order history...</p>
            </div>
        );
    }

    return (
        <div className="py-5" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <div className="d-flex justify-content-between align-items-end mb-4">
                    <div>
                        <Link to="/" className="small fw-semibold text-decoration-none d-inline-flex align-items-center gap-1 mb-1">
                            <ArrowLeft size={14} /> Back to Marketplace
                        </Link>
                        <h1 className="h3 fw-bold mb-0">Order History</h1>
                    </div>
                    <span className="ls-pill ls-pill-neutral">{orders.length} shop orders</span>
                </div>

                {activeCheckout && (
                    <Alert
                        variant={
                            activeCheckout.paymentStatus === 'paid'
                                ? 'success'
                                : activeCheckout.paymentStatus === 'conflict_refund_required' || activeCheckout.paymentStatus === 'failed'
                                    ? 'danger'
                                    : activeCheckout.paymentStatus === 'cancelled' || activeCheckout.paymentStatus === 'expired'
                                        ? 'secondary'
                                        : 'warning'
                        }
                        className="mb-4"
                    >
                        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                            <div>
                                <div className="fw-bold">
                                    Checkout {activeCheckout.checkoutId} — Payment Status: {activeCheckout.paymentStatus.toUpperCase()}
                                </div>
                                <div className="small">
                                    {activeCheckout.paymentStatus === 'paid'
                                        ? 'Payment confirmed by Stripe webhook. Your shop orders are now ready for merchant fulfillment.'
                                        : activeCheckout.paymentStatus === 'pending'
                                            ? canceledParam
                                                ? 'You returned from Stripe before completing payment. You can cancel to release reserved stock immediately.'
                                                : 'Awaiting Stripe webhook confirmation. Orders will not be fulfilled until payment is confirmed by the backend.'
                                            : activeCheckout.failureReason || 'This checkout is no longer active.'}
                                </div>
                            </div>
                            <div className="d-flex gap-2">
                                {activeCheckout.paymentStatus === 'pending' && (
                                    <>
                                        <Button size="sm" variant="outline-dark" onClick={loadOrdersAndCheckout}>
                                            <RefreshCw size={14} /> Refresh Status
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline-danger"
                                            onClick={() => handleCancelUnpaidCheckout(activeCheckout.checkoutId)}
                                        >
                                            Cancel Unpaid Checkout
                                        </Button>
                                    </>
                                )}
                            </div>
                        </div>
                    </Alert>
                )}

                {orders.length === 0 ? (
                    <div className="ls-empty-state">
                        <ShoppingBag size={44} className="mx-auto mb-3 opacity-50" />
                        <h2 className="h5 fw-bold">No orders yet</h2>
                        <p className="small text-muted mb-3">Orders placed through checkout will appear here.</p>
                        <Button as={Link} to="/" variant="primary">Browse Marketplace</Button>
                    </div>
                ) : (
                    <Row className="g-3">
                        {orders.map((order) => {
                            const currentStep = getStepIndex(order.orderStatus);
                            const isCancelled = order.orderStatus === 'cancelled';
                            const isCancelRequested = order.orderStatus === 'cancellation-requested';
                            const isExpanded = expandedOrder === order._id;
                            const addrText = formatShippingAddress(order.shippingAddress);
                            const canCustomerCancel = ['placed', 'processing'].includes(order.orderStatus)
                                && ['pending', 'paid'].includes(order.paymentStatus);

                            return (
                                <Col lg={12} key={order._id}>
                                    <Card className="ls-surface overflow-hidden">
                                        <div className="p-3 p-md-4 d-flex flex-wrap justify-content-between align-items-center border-bottom gap-3">
                                            <div className="d-flex align-items-center gap-3">
                                                <div className="p-2 rounded-3 border bg-light">
                                                    <Package size={22} style={{ color: isCancelled ? 'var(--ls-danger)' : 'var(--ls-forest)' }} />
                                                </div>
                                                <div>
                                                    <div className="fw-bold d-flex flex-wrap align-items-center gap-2">
                                                        <span>Order #{order._id.slice(-8).toUpperCase()}</span>
                                                        {order.shop?.name && (
                                                            <span className="ls-pill ls-pill-neutral">
                                                                <Store size={12} /> {order.shop.name}
                                                            </span>
                                                        )}
                                                        {(order.checkoutReference || order.checkout?.checkoutId) && (
                                                            <span className="small text-muted fw-normal">
                                                                Checkout: {order.checkoutReference || order.checkout?.checkoutId}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="small text-muted d-flex align-items-center gap-2 mt-1">
                                                        <Calendar size={12} />
                                                        <span>{new Date(order.createdAt).toLocaleDateString()}</span>
                                                        <span>•</span>
                                                        <span>{order.items.length} items</span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="d-flex align-items-center gap-3">
                                                <div className="text-end">
                                                    <div className="d-flex justify-content-end gap-1 mb-1">
                                                        <Badge
                                                            bg={
                                                                order.paymentStatus === 'paid'
                                                                    ? 'success'
                                                                    : order.paymentStatus === 'refund_pending' || order.paymentStatus === 'partially_refunded'
                                                                        ? 'warning'
                                                                        : order.paymentStatus === 'refunded'
                                                                            ? 'info'
                                                                            : 'secondary'
                                                            }
                                                        >
                                                            Payment: {order.paymentStatus}
                                                        </Badge>
                                                        <Badge bg={isCancelled ? 'danger' : isCancelRequested ? 'warning' : 'primary'}>
                                                            Fulfilment: {order.orderStatus}
                                                        </Badge>
                                                    </div>
                                                    {Number(order.refundedAmountPaise || 0) > 0 && (
                                                        <div className="small text-muted">
                                                            Refunded: ₹{(Number(order.refundedAmountPaise) / 100).toFixed(2)}
                                                        </div>
                                                    )}
                                                    <div className="fw-bold fs-5" style={{ color: 'var(--ls-forest)' }}>
                                                        ₹{Number(order.totalAmount || 0).toFixed(2)}
                                                    </div>
                                                </div>
                                                <Button
                                                    variant="outline-secondary"
                                                    size="sm"
                                                    onClick={() => setExpandedOrder(isExpanded ? null : order._id)}
                                                    aria-expanded={isExpanded}
                                                    aria-label="Toggle order details"
                                                >
                                                    <ChevronRight size={17} style={{ transform: isExpanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }} />
                                                </Button>
                                            </div>
                                        </div>

                                        <div className="p-3 p-md-4">
                                            {isCancelled ? (
                                                <Badge bg="danger">Order Cancelled</Badge>
                                            ) : isCancelRequested ? (
                                                <Badge bg="warning" text="dark">
                                                    Cancellation Requested (Refund pending review)
                                                </Badge>
                                            ) : (
                                                <div className="d-flex justify-content-between flex-wrap gap-2">
                                                    {statusSteps.map((step, i) => {
                                                        const StepIcon = step.icon;
                                                        const isCompleted = i <= currentStep;
                                                        return (
                                                            <div key={step.key} className="d-flex align-items-center gap-2 small">
                                                                <span
                                                                    className="d-inline-flex align-items-center justify-content-center rounded-circle"
                                                                    style={{
                                                                        width: '28px',
                                                                        height: '28px',
                                                                        backgroundColor: isCompleted ? 'var(--ls-forest)' : 'var(--ls-surface-muted)',
                                                                        color: isCompleted ? '#FFFFFF' : 'var(--ls-text-muted)',
                                                                    }}
                                                                >
                                                                    <StepIcon size={14} />
                                                                </span>
                                                                <span className={isCompleted ? 'fw-semibold' : 'text-muted'}>
                                                                    {step.label}
                                                                </span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        {isExpanded && (
                                            <div className="p-3 p-md-4 border-top" style={{ backgroundColor: 'var(--ls-surface-muted)' }}>
                                                {addrText && (
                                                    <div className="bg-white rounded-3 border p-3 mb-3 small">
                                                        <div className="fw-bold mb-1 d-flex align-items-center gap-1">
                                                            <MapPin size={14} style={{ color: 'var(--ls-forest)' }} />
                                                            Delivery Address Snapshot
                                                        </div>
                                                        <div className="text-muted">{addrText}</div>
                                                    </div>
                                                )}

                                                <h6 className="small fw-bold text-uppercase mb-2">Items Ordered</h6>
                                                <div className="bg-white rounded-3 border p-3 mb-3">
                                                    {order.items.map((item, idx) => (
                                                        <div key={idx} className="d-flex justify-content-between py-1 small">
                                                            <span>
                                                                <strong>{item.quantity}×</strong> {item.product?.name || item.name || 'Product'}
                                                            </span>
                                                            <span className="fw-semibold">
                                                                ₹{((item.price || 0) * item.quantity).toFixed(2)}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 small">
                                                    <span className="text-muted d-flex align-items-center gap-1">
                                                        <Clock size={14} /> Fulfillment status is updated by {order.shop?.name || 'the shop owner'}
                                                    </span>

                                                    {canCustomerCancel && (
                                                        <Button
                                                            variant="outline-danger"
                                                            size="sm"
                                                            onClick={() => handleCancelOrder(order._id)}
                                                        >
                                                            {order.paymentStatus === 'paid' ? 'Request Cancellation' : 'Cancel Unpaid Order'}
                                                        </Button>
                                                    )}
                                                </div>

                                                {order.orderStatus === 'delivered' && (
                                                    <div className="mt-3 pt-3 border-top">
                                                        {reviewForm.orderId === order._id ? (
                                                            <Form
                                                                onSubmit={(e) => submitReview(e, order.shop?._id || order.shop, order._id)}
                                                                className="bg-white p-3 rounded-3 border"
                                                            >
                                                                <div className="d-flex gap-2 mb-2">
                                                                    {[1, 2, 3, 4, 5].map((star) => (
                                                                        <button
                                                                            key={star}
                                                                            type="button"
                                                                            className="btn btn-link p-0"
                                                                            style={{ minHeight: 'auto' }}
                                                                            aria-label={`Rate ${star} stars`}
                                                                            onClick={() => setReviewForm({ ...reviewForm, rating: star })}
                                                                        >
                                                                            <Star
                                                                                size={20}
                                                                                fill={reviewForm.rating >= star ? '#D97706' : 'none'}
                                                                                stroke={reviewForm.rating >= star ? '#D97706' : '#9ca3af'}
                                                                            />
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                                <Form.Control
                                                                    as="textarea"
                                                                    rows={2}
                                                                    className="mb-2"
                                                                    placeholder="Share feedback on your order..."
                                                                    value={reviewForm.comment}
                                                                    required
                                                                    onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                                                                />
                                                                <div className="d-flex justify-content-end gap-2">
                                                                    <Button
                                                                        variant="outline-secondary"
                                                                        size="sm"
                                                                        onClick={() => setReviewForm({ orderId: null, rating: 5, comment: '', submitting: false })}
                                                                    >
                                                                        Cancel
                                                                    </Button>
                                                                    <Button variant="primary" size="sm" type="submit" disabled={reviewForm.submitting}>
                                                                        {reviewForm.submitting ? <Spinner size="sm" /> : 'Submit Review'}
                                                                    </Button>
                                                                </div>
                                                            </Form>
                                                        ) : (
                                                            <Button
                                                                variant="outline-primary"
                                                                size="sm"
                                                                onClick={() => setReviewForm({ orderId: order._id, rating: 5, comment: '', submitting: false })}
                                                            >
                                                                <Star size={14} /> Rate Shop
                                                            </Button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </Card>
                                </Col>
                            );
                        })}
                    </Row>
                )}
            </Container>
        </div>
    );
};

export default Orders;
