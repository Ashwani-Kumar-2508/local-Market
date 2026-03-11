import { useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Spinner } from 'react-bootstrap';
import { useCart } from '../context/CartContext';
import { CreditCard, MapPin } from 'lucide-react';
import api from '../services/api';

const Checkout = () => {
    const { cart } = useCart();
    const [loading, setLoading] = useState(false);
    const [address, setAddress] = useState({
        street: '',
        city: '',
        state: '',
        zipCode: ''
    });

    const subtotal = cart.items.reduce((acc, item) => (acc + (item.product?.price || 0) * item.quantity), 0);
    const tax = subtotal * 0.08;
    const total = subtotal + tax;

    const handleCheckout = async (e) => {
        e.preventDefault();
        try {
            setLoading(true);
            const { data } = await api.post('/orders/create-checkout-session', {
                items: cart.items,
                totalAmount: total
            });

            // Redirect to Stripe Checkout URL
            if (data.url) {
                window.location.href = data.url;
            }
        } catch (error) {
            console.error('Checkout error:', error);
            alert('Payment failed to initialize. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-light min-vh-100 py-5">
            <Container>
                <h1 className="fw-bold mb-5 text-center">Checkout</h1>
                <Row className="justify-content-center">
                    <Col lg={7}>
                        <Card className="border-0 shadow-sm rounded-4 p-4 mb-4">
                            <h4 className="fw-bold mb-4 d-flex align-items-center gap-2">
                                <MapPin className="text-primary" size={24} />
                                Shipping Address
                            </h4>
                            <Form onSubmit={handleCheckout}>
                                <Form.Group className="mb-3">
                                    <Form.Label>Street Address</Form.Label>
                                    <Form.Control
                                        type="text"
                                        required
                                        placeholder="123 Main St"
                                        value={address.street}
                                        onChange={(e) => setAddress({ ...address, street: e.target.value })}
                                    />
                                </Form.Group>
                                <Row>
                                    <Col md={6}>
                                        <Form.Group className="mb-3">
                                            <Form.Label>City</Form.Label>
                                            <Form.Control
                                                type="text"
                                                required
                                                placeholder="New York"
                                                value={address.city}
                                                onChange={(e) => setAddress({ ...address, city: e.target.value })}
                                            />
                                        </Form.Group>
                                    </Col>
                                    <Col md={3}>
                                        <Form.Group className="mb-3">
                                            <Form.Label>State</Form.Label>
                                            <Form.Control
                                                type="text"
                                                required
                                                placeholder="NY"
                                                value={address.state}
                                                onChange={(e) => setAddress({ ...address, state: e.target.value })}
                                            />
                                        </Form.Group>
                                    </Col>
                                    <Col md={3}>
                                        <Form.Group className="mb-3">
                                            <Form.Label>Zip Code</Form.Label>
                                            <Form.Control
                                                type="text"
                                                required
                                                placeholder="10001"
                                                value={address.zipCode}
                                                onChange={(e) => setAddress({ ...address, zipCode: e.target.value })}
                                            />
                                        </Form.Group>
                                    </Col>
                                </Row>
                                <Button
                                    type="submit"
                                    variant="primary"
                                    className="w-100 py-3 mt-4 rounded-3 fw-bold d-flex align-items-center justify-content-center gap-2"
                                    disabled={loading || cart.items.length === 0}
                                >
                                    {loading ? <Spinner size="sm" /> : <CreditCard size={20} />}
                                    Pay with Stripe
                                </Button>
                            </Form>
                        </Card>
                    </Col>
                    <Col lg={5}>
                        <Card className="border-0 shadow-sm rounded-4 p-4">
                            <h4 className="fw-bold mb-4">In Your Bag</h4>
                            <div className="mb-4">
                                {cart.items.map(item => (
                                    <div key={item.product?._id} className="d-flex justify-content-between mb-3 pb-3 border-bottom">
                                        <div className="d-flex gap-3">
                                            <img src={item.product?.image} className="rounded" style={{ width: '50px', height: '50px', objectFit: 'cover' }} />
                                            <div>
                                                <h6 className="fw-bold mb-0">{item.product?.name}</h6>
                                                <small className="text-muted">Qty: {item.quantity}</small>
                                            </div>
                                        </div>
                                        <span className="fw-bold">₹{(item.product?.price * item.quantity).toFixed(2)}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="d-flex justify-content-between mb-2">
                                <span className="text-muted">Subtotal</span>
                                <h6>₹{subtotal.toFixed(2)}</h6>
                            </div>
                            <div className="d-flex justify-content-between mb-2">
                                <span className="text-muted">Tax</span>
                                <h6>₹{tax.toFixed(2)}</h6>
                            </div>
                            <div className="d-flex justify-content-between mb-4">
                                <span className="h5 fw-bold">Total</span>
                                <h5 className="fw-bold text-primary">₹{total.toFixed(2)}</h5>
                            </div>
                        </Card>
                    </Col>
                </Row>
            </Container>
        </div>
    );
};

export default Checkout;
