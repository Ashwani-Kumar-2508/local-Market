import { Container, Row, Col, Card, Button, Spinner, Alert, Badge } from 'react-bootstrap';
import { useCart } from '../hooks/useCart';
import { Trash2, Plus, Minus, CreditCard, ShoppingBag, Store, AlertTriangle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { DEFAULT_PRODUCT_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';

const Cart = () => {
    const { cart, loading, updateQuantity, removeFromCart, clearCart } = useCart();
    const navigate = useNavigate();

    const groups = cart?.groupedByShop || [];
    const items = cart?.items || [];
    const pricing = cart?.pricing || {};
    const itemCount = cart?.itemCount ?? items.reduce((acc, item) => acc + item.quantity, 0);

    if (loading && items.length === 0) {
        return (
            <div className="d-flex justify-content-center align-items-center py-5 my-5">
                <Spinner animation="border" variant="primary" />
            </div>
        );
    }

    return (
        <div className="py-5" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
                    <h1 className="h3 fw-bold mb-0 d-flex align-items-center gap-2">
                        <ShoppingBag size={26} style={{ color: 'var(--ls-forest)' }} />
                        Shopping Cart
                    </h1>
                    <div className="d-flex align-items-center gap-2">
                        <span className="ls-pill ls-pill-neutral">{itemCount} items</span>
                        {items.length > 0 && (
                            <Button variant="outline-danger" size="sm" onClick={clearCart}>
                                Clear Cart
                            </Button>
                        )}
                    </div>
                </div>

                {items.length === 0 ? (
                    <div className="ls-empty-state">
                        <ShoppingBag size={46} className="mx-auto mb-3 opacity-50" />
                        <h2 className="h5 fw-bold">Your cart is empty</h2>
                        <p className="small text-muted mb-3">
                            Browse local shops to add items to your cart.
                        </p>
                        <Button as={Link} to="/" variant="primary">
                            Browse Marketplace
                        </Button>
                    </div>
                ) : (
                    <Row className="g-4">
                        <Col lg={8}>
                            {cart.hasUnavailableItems && (
                                <Alert variant="warning" className="d-flex align-items-center gap-2 small">
                                    <AlertTriangle size={18} className="flex-shrink-0" />
                                    <span>
                                        Some items in your cart are unavailable or exceed current stock. Update quantities or remove flagged items before checkout.
                                    </span>
                                </Alert>
                            )}

                            <div className="d-flex flex-column gap-3 mb-3">
                                {groups.map((group) => (
                                    <Card key={group.shopId} className="ls-surface overflow-hidden">
                                        <Card.Header className="bg-white border-bottom p-3 d-flex justify-content-between align-items-center">
                                            <div className="d-flex align-items-center gap-2">
                                                <Store size={18} style={{ color: 'var(--ls-forest)' }} />
                                                <span className="fw-bold">{group.shopName}</span>
                                                {group.shopCategory && (
                                                    <span className="ls-pill ls-pill-neutral">{group.shopCategory}</span>
                                                )}
                                            </div>
                                            <span className="small fw-semibold">
                                                Shop subtotal: ₹{Number(group.subtotal || 0).toFixed(2)}
                                            </span>
                                        </Card.Header>

                                        <Card.Body className="p-0">
                                            {group.items.map((entry, idx) => {
                                                const product = entry.product;
                                                const lineTotal = ((product?.price || 0) * entry.quantity).toFixed(2);
                                                return (
                                                    <div
                                                        key={product?._id || idx}
                                                        className={`p-3 d-flex flex-wrap align-items-center justify-content-between gap-3 ${idx > 0 ? 'border-top' : ''}`}
                                                    >
                                                        <div className="d-flex align-items-center gap-3 flex-grow-1" style={{ minWidth: '220px' }}>
                                                            <img
                                                                src={getSafeImageUrl(product?.image, DEFAULT_PRODUCT_IMAGE)}
                                                                onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                                alt={product?.name || 'Cart product'}
                                                                className="rounded-3 border"
                                                                style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                                                            />
                                                            <div>
                                                                <div className="fw-bold">{product?.name}</div>
                                                                <div className="small text-muted">
                                                                    ₹{Number(product?.price || 0).toFixed(2)} each • {entry.availableStock} available
                                                                </div>
                                                                {entry.availabilityMessage && (
                                                                    <Badge bg="danger" className="mt-1">{entry.availabilityMessage}</Badge>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="d-flex align-items-center gap-2">
                                                            <Button
                                                                variant="outline-secondary"
                                                                size="sm"
                                                                onClick={() => updateQuantity(product._id, entry.quantity - 1)}
                                                                disabled={entry.quantity <= 1}
                                                                aria-label={`Decrease quantity for ${product?.name}`}
                                                            >
                                                                <Minus size={14} />
                                                            </Button>
                                                            <span className="fw-bold px-2">{entry.quantity}</span>
                                                            <Button
                                                                variant="outline-secondary"
                                                                size="sm"
                                                                onClick={() => updateQuantity(product._id, entry.quantity + 1)}
                                                                disabled={!entry.isAvailable || entry.quantity >= entry.availableStock}
                                                                aria-label={`Increase quantity for ${product?.name}`}
                                                            >
                                                                <Plus size={14} />
                                                            </Button>
                                                        </div>

                                                        <div className="d-flex align-items-center gap-3">
                                                            <span className="fw-bold" style={{ minWidth: '80px', textAlign: 'right' }}>
                                                                ₹{lineTotal}
                                                            </span>
                                                            <Button
                                                                variant="link"
                                                                className="text-danger p-1"
                                                                onClick={() => removeFromCart(product._id)}
                                                                aria-label={`Remove ${product?.name} from cart`}
                                                            >
                                                                <Trash2 size={18} />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </Card.Body>
                                    </Card>
                                ))}
                            </div>

                            <Link to="/" className="small fw-semibold text-decoration-none">
                                ← Continue shopping
                            </Link>
                        </Col>

                        <Col lg={4}>
                            <Card className="ls-surface p-4 sticky-top" style={{ top: '80px', zIndex: 1 }}>
                                <h2 className="h5 fw-bold mb-3">Order Summary</h2>
                                <div className="d-flex justify-content-between mb-2 small">
                                    <span className="text-muted">Items Subtotal ({groups.length} {groups.length === 1 ? 'shop' : 'shops'})</span>
                                    <span className="fw-semibold">₹{Number(pricing.subtotal || 0).toFixed(2)}</span>
                                </div>
                                {pricing.discount > 0 && (
                                    <div className="d-flex justify-content-between mb-2 small text-success">
                                        <span>Discount</span>
                                        <span>−₹{Number(pricing.discount).toFixed(2)}</span>
                                    </div>
                                )}
                                <div className="d-flex justify-content-between mb-2 small">
                                    <span className="text-muted">Delivery Charges</span>
                                    <span>₹{Number(pricing.deliveryFee || 0).toFixed(2)}</span>
                                </div>
                                <div className="d-flex justify-content-between mb-2 small">
                                    <span className="text-muted">Tax</span>
                                    <span>₹{Number(pricing.tax || 0).toFixed(2)}</span>
                                </div>
                                <p className="small text-muted mb-3" style={{ fontSize: '0.78rem' }}>
                                    {pricing.policyDescription}
                                </p>
                                <hr />
                                <div className="d-flex justify-content-between mb-3">
                                    <span className="fw-bold">Total Payable</span>
                                    <span className="h5 fw-bold mb-0" style={{ color: 'var(--ls-forest)' }}>
                                        ₹{Number(pricing.total || 0).toFixed(2)}
                                    </span>
                                </div>
                                <p className="small text-muted mb-3" style={{ fontSize: '0.78rem' }}>
                                    {cart.stockNote}
                                </p>
                                <Button
                                    variant="primary"
                                    className="w-100"
                                    disabled={cart.hasUnavailableItems}
                                    onClick={() => navigate('/checkout')}
                                >
                                    <CreditCard size={18} />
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
