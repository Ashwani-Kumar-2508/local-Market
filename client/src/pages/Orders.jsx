import { useState, useEffect } from 'react';
import { Container, Table, Badge, Spinner, Card, Row, Col, Button, ProgressBar, Form } from 'react-bootstrap';
import { ShoppingBag, ChevronRight, CheckCircle, Package, Truck, Calendar, ArrowLeft, ExternalLink, MapPin, Clock, CircleCheck, Box, Home as HomeIcon, Star } from 'lucide-react';
import { useLocation, Link } from 'react-router-dom';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import toast from 'react-hot-toast';

const statusSteps = [
    { key: 'placed', label: 'Order Placed', icon: CheckCircle, description: 'Your order has been received' },
    { key: 'processing', label: 'Processing', icon: Box, description: 'Shop is preparing your items' },
    { key: 'shipped', label: 'Shipped', icon: Truck, description: 'On its way to you' },
    { key: 'out-for-delivery', label: 'Out for Delivery', icon: MapPin, description: 'Arriving very soon' },
    { key: 'delivered', label: 'Delivered', icon: HomeIcon, description: 'Enjoy your purchase!' },
];

const getStepIndex = (status) => {
    if (status === 'cancelled') return -1;
    return statusSteps.findIndex(s => s.key === status);
};

const Orders = () => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [confirming, setConfirming] = useState(false);
    const [expandedOrder, setExpandedOrder] = useState(null);
    const [reviewForm, setReviewForm] = useState({ orderId: null, rating: 5, comment: '', submitting: false });
    const location = useLocation();
    const { fetchCart } = useCart();

    useEffect(() => {
        const query = new URLSearchParams(location.search);
        const success = query.get('success');
        const sessionId = query.get('session_id');

        const confirmOrder = async () => {
            if (success && sessionId) {
                try {
                    setConfirming(true);
                    await api.post('/orders/confirm', { sessionId });
                    await fetchCart();
                    toast.success('Order Confirmed! 🎉', { duration: 5000 });
                } catch (error) {
                    console.error('Confirmation error:', error);
                    toast.error('Failed to verify payment.');
                } finally {
                    setConfirming(false);
                    fetchOrders();
                }
            } else {
                fetchOrders();
            }
        };

        const fetchOrders = async () => {
            try {
                setLoading(true);
                const { data } = await api.get('/orders/myorders');
                setOrders(data);
            } catch (error) {
                console.error('Error fetching orders:', error);
            } finally {
                setLoading(false);
            }
        };

        confirmOrder();
    }, [location.search]);

    const submitReview = async (e, shopId, orderId) => {
        e.preventDefault();
        try {
            setReviewForm(prev => ({ ...prev, submitting: true }));
            await api.post('/reviews', { 
                shopId, 
                orderId, 
                rating: reviewForm.rating, 
                comment: reviewForm.comment 
            });
            toast.success('Review submitted successfully! Thank you.');
            setReviewForm({ orderId: null, rating: 5, comment: '', submitting: false });
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to submit review');
            setReviewForm(prev => ({ ...prev, submitting: false }));
        }
    };

    if (loading || confirming) return (
        <div className="d-flex justify-content-center align-items-center vh-100 bg-white">
            <div className="text-center">
                <Spinner animation="grow" variant="primary" className="mb-3" />
                <p className="fw-bold text-muted">{confirming ? 'Securing your order...' : 'Loading your history...'}</p>
            </div>
        </div>
    );

    return (
        <div className="bg-light min-vh-100 py-5">
            <Container>
                <div className="d-flex justify-content-between align-items-center mb-5 section-fade-in">
                    <div>
                        <Link to="/" className="text-decoration-none text-primary d-flex align-items-center gap-2 mb-2 small fw-bold">
                            <ArrowLeft size={16} /> Back to Marketplace
                        </Link>
                        <h1 className="fw-bold mb-0 d-flex align-items-center gap-3">
                            Purchase History
                        </h1>
                    </div>
                    <Badge bg="white" text="dark" className="border shadow-sm px-3 py-2 rounded-pill">
                        {orders.length} Orders
                    </Badge>
                </div>

                {new URLSearchParams(location.search).get('success') && (
                    <Card className="border-0 shadow-lg glow-trigger bg-primary text-white p-4 mb-5 rounded-4 overflow-hidden position-relative">
                        <div className="position-absolute top-0 end-0 p-4 opacity-25">
                            <CheckCircle size={100} />
                        </div>
                        <div className="position-relative d-flex align-items-center gap-4">
                            <div className="bg-white p-3 rounded-circle text-primary shadow-sm">
                                <CheckCircle size={32} />
                            </div>
                            <div>
                                <h3 className="fw-bold mb-1">Payment Successful!</h3>
                                <p className="mb-0 opacity-75 lead">Your order has been secured. The shop owner has been notified and is preparing your items.</p>
                            </div>
                        </div>
                    </Card>
                )}

                {orders.length === 0 ? (
                    <Card className="border-0 shadow-sm p-5 text-center rounded-4 section-fade-in bg-white">
                        <ShoppingBag size={80} className="text-light-gray mx-auto mb-4 opacity-50" />
                        <h2 className="fw-bold mb-3">No orders found</h2>
                        <p className="text-muted lead mb-5">Looks like you haven't explored our local shops yet.</p>
                        <Button as={Link} to="/" variant="primary" size="lg" className="rounded-pill px-5 shadow-sm">
                            Start Shopping
                        </Button>
                    </Card>
                ) : (
                    <Row>
                        {orders.map((order, index) => {
                            const currentStep = getStepIndex(order.orderStatus);
                            const isCancelled = order.orderStatus === 'cancelled';
                            const isExpanded = expandedOrder === order._id;

                            return (
                                <Col lg={12} key={order._id} className="mb-4">
                                    <Card className="border-0 shadow-sm rounded-4 overflow-hidden section-fade-in bg-white" style={{ animationDelay: `${index * 0.1}s` }}>
                                        {/* Order Header */}
                                        <div className="p-4 d-flex flex-wrap justify-content-between align-items-center border-bottom bg-white">
                                            <div className="d-flex align-items-center gap-3">
                                                <div className={`p-3 rounded-4 ${isCancelled ? 'bg-danger bg-opacity-10' : 'bg-primary bg-opacity-10'}`}>
                                                    <Package className={isCancelled ? 'text-danger' : 'text-primary'} size={24} />
                                                </div>
                                                <div>
                                                    <h5 className="fw-bold mb-0">#{order._id.slice(-8).toUpperCase()}</h5>
                                                    <div className="d-flex align-items-center gap-2 text-muted small mt-1">
                                                        <Calendar size={12} />
                                                        <span>{new Date(order.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                                        <span className="mx-1 opacity-25">•</span>
                                                        <span>{order.items.length} items</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="d-flex align-items-center gap-3 mt-3 mt-md-0">
                                                <div className="text-end">
                                                    <span className="text-muted x-small fw-bold text-uppercase d-block">Total Paid</span>
                                                    <h4 className="fw-bold text-primary mb-0">₹{order.totalAmount.toFixed(2)}</h4>
                                                </div>
                                                <Button 
                                                    variant="light" 
                                                    className="rounded-pill px-3 border shadow-none"
                                                    onClick={() => setExpandedOrder(isExpanded ? null : order._id)}
                                                >
                                                    <ChevronRight size={18} className={`transition-rotate ${isExpanded ? 'rotate-90' : ''}`} />
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Order Tracking Timeline (Always Visible) */}
                                        <div className="px-4 py-4 bg-white">
                                            {isCancelled ? (
                                                <div className="text-center py-3">
                                                    <Badge bg="danger" className="px-4 py-2 rounded-pill fs-6">Order Cancelled</Badge>
                                                </div>
                                            ) : (
                                                <div className="d-flex justify-content-between align-items-start position-relative px-2">
                                                    {/* Progress Line */}
                                                    <div className="position-absolute top-50 start-0 end-0" style={{ height: '3px', top: '20px', zIndex: 0 }}>
                                                        <div className="bg-light rounded-pill h-100 w-100 position-relative">
                                                            <div 
                                                                className="bg-primary rounded-pill h-100 transition-width" 
                                                                style={{ width: `${(currentStep / (statusSteps.length - 1)) * 100}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                    {statusSteps.map((step, i) => {
                                                        const StepIcon = step.icon;
                                                        const isCompleted = i <= currentStep;
                                                        const isCurrent = i === currentStep;
                                                        return (
                                                            <div key={step.key} className="text-center position-relative" style={{ zIndex: 1, flex: 1 }}>
                                                                <div className={`mx-auto d-flex align-items-center justify-content-center rounded-circle border-3 mb-2 ${
                                                                    isCompleted ? 'bg-primary text-white border-primary shadow-sm' : 'bg-white text-muted border-light'
                                                                } ${isCurrent ? 'pulse-ring' : ''}`} style={{ width: '40px', height: '40px', borderWidth: '3px', borderStyle: 'solid' }}>
                                                                    <StepIcon size={18} />
                                                                </div>
                                                                <div className={`small fw-bold ${isCompleted ? 'text-primary' : 'text-muted'}`}>{step.label}</div>
                                                                <div className="x-small text-muted d-none d-md-block">{step.description}</div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        {/* Order Details (Expandable) */}
                                        {isExpanded && (
                                            <div className="p-4 border-top bg-light">
                                                <h6 className="fw-bold text-muted text-uppercase x-small mb-3">Items Ordered</h6>
                                                <div className="bg-white p-3 rounded-4 border">
                                                    {order.items.map((item, idx) => (
                                                        <div key={idx} className="d-flex justify-content-between align-items-center py-2 border-bottom border-light-gray last-no-border">
                                                            <div className="d-flex align-items-center gap-3">
                                                                <div className="avatar small rounded-3 bg-primary bg-opacity-10 border-0 d-flex align-items-center justify-content-center fw-bold text-primary" style={{ width: '32px', height: '32px' }}>
                                                                    {item.quantity}x
                                                                </div>
                                                                <span className="fw-medium text-dark">{item.product?.name || item.name || 'Product'}</span>
                                                            </div>
                                                            <span className="fw-bold text-secondary">₹{((item.price || 0) * item.quantity).toFixed(2)}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
                                                    <div className="d-flex align-items-center gap-2 text-muted small">
                                                        <Clock size={14} />
                                                        <span>Estimated delivery: 2-5 business days</span>
                                                    </div>
                                                    <Badge bg={order.paymentStatus === 'paid' ? 'success' : 'warning'} className="px-3 py-2 rounded-pill">
                                                        Payment: {order.paymentStatus}
                                                    </Badge>
                                                </div>

                                                {order.orderStatus === 'delivered' && (
                                                    <div className="mt-4 pt-4 border-top">
                                                        <h6 className="fw-bold text-dark x-small text-uppercase mb-3">Leave a Review</h6>
                                                        {reviewForm.orderId === order._id ? (
                                                            <Form onSubmit={(e) => submitReview(e, order.shop?._id || order.shop, order._id)} className="bg-white p-4 rounded-4 border shadow-sm section-fade-in">
                                                                <div className="d-flex gap-2 mb-3">
                                                                    {[1, 2, 3, 4, 5].map(star => (
                                                                        <Star 
                                                                            key={star} 
                                                                            size={24} 
                                                                            className="cursor-pointer transition-transform"
                                                                            style={{ cursor: 'pointer', transform: reviewForm.rating >= star ? 'scale(1.1)' : 'scale(1)' }}
                                                                            fill={reviewForm.rating >= star ? '#f59e0b' : 'none'} 
                                                                            stroke={reviewForm.rating >= star ? '#f59e0b' : '#9ca3af'}
                                                                            strokeWidth={1.5}
                                                                            onClick={() => setReviewForm({ ...reviewForm, rating: star })}
                                                                        />
                                                                    ))}
                                                                </div>
                                                                <Form.Group className="mb-3">
                                                                    <Form.Control
                                                                        as="textarea"
                                                                        rows={2}
                                                                        className="border-light-gray shadow-none rounded-3"
                                                                        placeholder="Tell us about your experience..."
                                                                        value={reviewForm.comment}
                                                                        required
                                                                        onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                                                                    />
                                                                </Form.Group>
                                                                <div className="d-flex justify-content-end gap-2">
                                                                    <Button variant="light" className="rounded-pill px-4 fw-bold text-muted border" onClick={() => setReviewForm({ orderId: null, rating: 5, comment: '', submitting: false })}>Cancel</Button>
                                                                    <Button variant="primary" type="submit" className="rounded-pill px-4 fw-bold shadow-sm glow-trigger" disabled={reviewForm.submitting}>
                                                                        {reviewForm.submitting ? <Spinner size="sm" /> : 'Submit Review'}
                                                                    </Button>
                                                                </div>
                                                            </Form>
                                                        ) : (
                                                            <Button 
                                                                variant="outline-primary" 
                                                                className="rounded-pill px-4 bg-white fw-bold shadow-sm d-flex align-items-center gap-2"
                                                                onClick={() => setReviewForm({ orderId: order._id, rating: 5, comment: '', submitting: false })}
                                                            >
                                                                <Star size={16} fill="currentColor" /> Rate Shop & Products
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
            <style>{`
                .x-small { font-size: 0.65rem; }
                .text-light-gray { color: #e2e8f0; }
                .border-light-gray { border-color: #f1f5f9 !important; }
                .last-no-border:last-child { border-bottom: none !important; }
                .avatar { font-size: 0.7rem; }
                .transition-rotate { transition: transform 0.2s ease; }
                .rotate-90 { transform: rotate(90deg); }
                .transition-width { transition: width 0.6s cubic-bezier(0.165, 0.84, 0.44, 1); }
                .pulse-ring { animation: pulseRing 2s infinite; }
                @keyframes pulseRing {
                    0% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.4); }
                    70% { box-shadow: 0 0 0 10px rgba(99, 102, 241, 0); }
                    100% { box-shadow: 0 0 0 0 rgba(99, 102, 241, 0); }
                }
            `}</style>
        </div>
    );
};

export default Orders;
