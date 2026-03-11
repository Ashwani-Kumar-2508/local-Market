import { Container, Row, Col, Card, Button, Table, Spinner } from 'react-bootstrap';
import { useCart } from '../context/CartContext';
import { Trash2, Plus, Minus, CreditCard, ShoppingBag } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

const Cart = () => {
    const { cart, loading, addToCart, removeFromCart } = useCart();
    const navigate = useNavigate();

    const subtotal = cart.items.reduce((acc, item) => {
        return acc + (item.product?.price || 0) * item.quantity;
    }, 0);

    const tax = subtotal * 0.08;
    const total = subtotal + tax;

    if (loading && cart.items.length === 0) return (
        <div className="d-flex justify-content-center align-items-center vh-100">
            <Spinner animation="border" variant="primary" />
        </div>
    );

    return (
        <div className="bg-light min-vh-100 py-5">
            <Container>
                <h1 className="fw-bold mb-5 flex align-items-center">
                    <ShoppingBag className="me-3 text-primary" size={32} />
                    Your Shopping Cart
                </h1>

                {cart.items.length === 0 ? (
                    <div className="text-center bg-white p-5 rounded-4 shadow-sm">
                        <ShoppingBag size={80} className="text-muted mb-4 opacity-25" />
                        <h3 className="fw-bold">Your cart is empty</h3>
                        <p className="text-muted mb-4">Looks like you haven't added anything to your cart yet.</p>
                        <Button as={Link} to="/" variant="primary" className="px-5 py-3 rounded-pill fw-bold">
                            Start Shopping
                        </Button>
                    </div>
                ) : (
                    <Row>
                        <Col lg={8}>
                            <Card className="border-0 shadow-sm rounded-4 mb-4 overflow-hidden">
                                <Table responsive className="mb-0 align-middle">
                                    <thead className="bg-light">
                                        <tr>
                                            <th className="p-4 border-0">Product</th>
                                            <th className="p-4 border-0">Price</th>
                                            <th className="p-4 border-0">Quantity</th>
                                            <th className="p-4 border-0 text-end">Total</th>
                                            <th className="p-4 border-0"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {cart.items.map(item => (
                                            <tr key={item.product?._id}>
                                                <td className="p-4">
                                                    <div className="d-flex align-items-center">
                                                        <img
                                                            src={item.product?.image}
                                                            alt={item.product?.name}
                                                            className="rounded-3 me-3 shadow-sm"
                                                            style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                                                        />
                                                        <div>
                                                            <h6 className="fw-bold mb-0">{item.product?.name}</h6>
                                                            <span className="text-muted small">{item.product?.category}</span>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="p-4 text-muted">₹{item.product?.price.toFixed(2)}</td>
                                                <td className="p-4">
                                                    <div className="d-flex align-items-center gap-2">
                                                        <Button
                                                            variant="light"
                                                            size="sm"
                                                            className="rounded-circle border"
                                                            onClick={() => addToCart(item.product?._id, -1)}
                                                            disabled={item.quantity <= 1}
                                                        >
                                                            <Minus size={14} />
                                                        </Button>
                                                        <span className="fw-bold px-2">{item.quantity}</span>
                                                        <Button
                                                            variant="light"
                                                            size="sm"
                                                            className="rounded-circle border"
                                                            onClick={() => addToCart(item.product?._id, 1)}
                                                        >
                                                            <Plus size={14} />
                                                        </Button>
                                                    </div>
                                                </td>
                                                <td className="p-4 text-end fw-bold">
                                                    ₹{((item.product?.price || 0) * item.quantity).toFixed(2)}
                                                </td>
                                                <td className="p-4">
                                                    <Button
                                                        variant="link"
                                                        className="text-danger p-0"
                                                        onClick={() => removeFromCart(item.product?._id)}
                                                    >
                                                        <Trash2 size={20} />
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </Table>
                            </Card>
                            <Button as={Link} to="/" variant="link" className="text-decoration-none text-muted mb-4 p-0">
                                ← Continue Shopping
                            </Button>
                        </Col>

                        <Col lg={4}>
                            <Card className="border-0 shadow-sm rounded-4 p-4 sticky-top" style={{ top: '100px' }}>
                                <h4 className="fw-bold mb-4">Order Summary</h4>
                                <div className="d-flex justify-content-between mb-2">
                                    <span className="text-muted">Subtotal</span>
                                    <span className="fw-bold">₹{subtotal.toFixed(2)}</span>
                                </div>
                                <div className="d-flex justify-content-between mb-2">
                                    <span className="text-muted">Tax (8%)</span>
                                    <span className="fw-bold">₹{tax.toFixed(2)}</span>
                                </div>
                                <div className="d-flex justify-content-between mb-4">
                                    <span className="text-muted">Shipping</span>
                                    <span className="text-success fw-bold">Free</span>
                                </div>
                                <hr />
                                <div className="d-flex justify-content-between mb-4">
                                    <span className="h5 fw-bold">Total</span>
                                    <span className="h5 fw-bold text-primary">₹{total.toFixed(2)}</span>
                                </div>
                                <Button
                                    variant="primary"
                                    className="w-100 py-3 rounded-3 fw-bold shadow-sm d-flex align-items-center justify-content-center gap-2"
                                    onClick={() => navigate('/checkout')}
                                >
                                    <CreditCard size={20} />
                                    Proceed to Checkout
                                </Button>
                            </Card>
                        </Col>
                    </Row>
                )}
            </Container>
        </div>
    );
};

export default Cart;
