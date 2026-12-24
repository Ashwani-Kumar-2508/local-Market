import { Container, Row, Col } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Store, MapPin } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const Footer = () => {
    const { userData } = useAuth();
    const isMerchantOrAdmin = userData?.role === 'shop-owner' || userData?.role === 'admin';

    return (
        <footer className="bg-white border-top mt-auto py-5" style={{ borderColor: 'var(--ls-border)' }}>
            <Container>
                <Row className="gy-4">
                    <Col md={5}>
                        <div className="d-flex align-items-center gap-2 mb-3">
                            <span
                                className="d-inline-flex align-items-center justify-content-center rounded-2"
                                style={{ width: '34px', height: '34px', backgroundColor: 'var(--ls-forest)' }}
                            >
                                <Store size={18} color="#FFFFFF" />
                            </span>
                            <span className="fw-bold fs-5" style={{ color: 'var(--ls-text)' }}>
                                Local<span style={{ color: 'var(--ls-green)' }}>Shop</span>
                            </span>
                        </div>
                        <p className="small mb-2" style={{ color: 'var(--ls-text-muted)', maxWidth: '340px' }}>
                            Discover and shop from independent local businesses across groceries, electronics, fashion, wellness, and home goods.
                        </p>
                        <p className="small mb-0 d-flex align-items-center gap-1" style={{ color: 'var(--ls-text-muted)' }}>
                            <MapPin size={14} /> Hyperlocal marketplace directory &amp; storefront
                        </p>
                    </Col>

                    <Col xs={6} md={3}>
                        <h6 className="fw-bold small text-uppercase mb-3" style={{ color: 'var(--ls-text)' }}>
                            Marketplace
                        </h6>
                        <ul className="list-unstyled small d-flex flex-column gap-2 mb-0">
                            <li><Link to="/marketplace" className="text-decoration-none">Browse Shops</Link></li>
                            <li><Link to="/marketplace#products" className="text-decoration-none">Discover Products</Link></li>
                            <li><Link to="/marketplace#map" className="text-decoration-none">Shop Map</Link></li>
                        </ul>
                    </Col>

                    <Col xs={6} md={4}>
                        <h6 className="fw-bold small text-uppercase mb-3" style={{ color: 'var(--ls-text)' }}>
                            {isMerchantOrAdmin ? 'Workspace' : 'Account & Selling'}
                        </h6>
                        <ul className="list-unstyled small d-flex flex-column gap-2 mb-0">
                            {userData?.role === 'admin' ? (
                                <li><Link to="/admin" className="text-decoration-none">Admin Console</Link></li>
                            ) : userData?.role === 'shop-owner' ? (
                                <li><Link to="/dashboard" className="text-decoration-none">Merchant Dashboard</Link></li>
                            ) : (
                                <>
                                    <li><Link to="/wishlist" className="text-decoration-none">Saved Wishlist</Link></li>
                                    <li><Link to="/cart" className="text-decoration-none">Shopping Cart</Link></li>
                                    <li><Link to="/orders" className="text-decoration-none">Order History</Link></li>
                                    <li><Link to="/signup" className="text-decoration-none">Register a Local Shop</Link></li>
                                </>
                            )}
                        </ul>
                    </Col>
                </Row>

                <div
                    className="border-top mt-4 pt-3 d-flex flex-wrap justify-content-between align-items-center gap-2 small"
                    style={{ borderColor: 'var(--ls-border)', color: 'var(--ls-text-muted)' }}
                >
                    <span>© {new Date().getFullYear()} LocalShop Marketplace</span>
                    <span>Built for local merchants and shoppers</span>
                </div>
            </Container>
        </footer>
    );
};

export default Footer;
