import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Navbar, Nav, Container, NavDropdown, Badge, Button, Form, InputGroup } from 'react-bootstrap';
import { ShoppingCart, User, LogOut, Store, Shield, Heart, Search, MapPin } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { useWishlist } from '../hooks/useWishlist';

const SHOP_CATEGORIES = ['Groceries', 'Electronics', 'Fashion', 'Health', 'Home & Living'];

const AppNavbar = () => {
    const { currentUser, userData, logout } = useAuth();
    const { cart } = useCart();
    const { wishlist } = useWishlist();
    const [navSearch, setNavSearch] = useState('');
    const navigate = useNavigate();

    const handleLogout = async () => {
        try {
            await logout();
            navigate('/login');
        } catch (error) {
            console.error('Failed to log out', error);
        }
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const query = navSearch.trim();
        navigate(query ? `/marketplace?search=${encodeURIComponent(query)}#products` : '/marketplace#products');
    };

    const cartCount = cart?.items?.reduce((acc, item) => acc + (item.quantity || 0), 0) || 0;
    const wishlistCount = wishlist?.length || 0;
    const isAdmin = userData?.role === 'admin';
    const isOwner = userData?.role === 'shop-owner';

    return (
        <Navbar expand="lg" sticky="top" className="ls-navbar py-2">
            <Container>
                <Navbar.Brand as={Link} to="/" className="d-flex align-items-center gap-2 me-3">
                    <span
                        className="d-inline-flex align-items-center justify-content-center rounded-2"
                        style={{ width: '36px', height: '36px', backgroundColor: 'var(--ls-forest)' }}
                    >
                        <Store size={19} color="#FFFFFF" />
                    </span>
                    <span className="fw-bold fs-5" style={{ color: 'var(--ls-text)' }}>
                        Local<span style={{ color: 'var(--ls-green)' }}>Shop</span>
                    </span>
                </Navbar.Brand>

                <Navbar.Toggle aria-controls="main-navbar-nav" aria-label="Toggle navigation" />

                <Navbar.Collapse id="main-navbar-nav" className="mt-2 mt-lg-0">
                    {!isAdmin && !isOwner && (
                        <Form onSubmit={handleSearchSubmit} className="ls-nav-search w-100 me-lg-3 mb-2 mb-lg-0">
                            <InputGroup size="sm">
                                <Form.Control
                                    type="search"
                                    aria-label="Search products"
                                    placeholder="Search local products..."
                                    value={navSearch}
                                    onChange={(e) => setNavSearch(e.target.value)}
                                />
                                <Button type="submit" variant="outline-primary" aria-label="Submit product search">
                                    <Search size={16} />
                                </Button>
                            </InputGroup>
                        </Form>
                    )}

                    <Nav className="me-auto align-items-lg-center gap-lg-1">
                        <Nav.Link as={Link} to="/marketplace" className="fw-medium px-2">
                            Shops
                        </Nav.Link>

                        {!isAdmin && !isOwner && (
                            <>
                                <Nav.Link as={Link} to="/marketplace#map" className="fw-medium px-2 d-flex align-items-center gap-1">
                                    <MapPin size={15} /> Map
                                </Nav.Link>
                                <NavDropdown title="Categories" id="nav-categories-dropdown" className="fw-medium">
                                    <NavDropdown.Item as={Link} to="/marketplace">All Categories</NavDropdown.Item>
                                    <NavDropdown.Divider />
                                    {SHOP_CATEGORIES.map((category) => (
                                        <NavDropdown.Item
                                            key={category}
                                            as={Link}
                                            to={`/marketplace?shopCategory=${encodeURIComponent(category)}#products`}
                                        >
                                            {category}
                                        </NavDropdown.Item>
                                    ))}
                                </NavDropdown>
                            </>
                        )}
                    </Nav>

                    <Nav className="ms-auto align-items-lg-center gap-2 pt-2 pt-lg-0">
                        {currentUser ? (
                            <>
                                {isAdmin ? (
                                    <Button as={Link} to="/admin" variant="outline-danger" size="sm">
                                        <Shield size={16} /> Admin Panel
                                    </Button>
                                ) : isOwner ? (
                                    <Button as={Link} to="/dashboard" variant="outline-primary" size="sm">
                                        <Store size={16} /> Seller Dashboard
                                    </Button>
                                ) : (
                                    <div className="d-flex align-items-center gap-2">
                                        <Button
                                            as={Link}
                                            to="/wishlist"
                                            variant="light"
                                            size="sm"
                                            className="border position-relative"
                                            aria-label={`Wishlist (${wishlistCount} items)`}
                                        >
                                            <Heart size={17} style={{ color: 'var(--ls-danger)' }} />
                                            <span className="d-lg-none">Wishlist</span>
                                            {wishlistCount > 0 && (
                                                <Badge bg="danger" pill>{wishlistCount}</Badge>
                                            )}
                                        </Button>

                                        <Button
                                            as={Link}
                                            to="/cart"
                                            variant="light"
                                            size="sm"
                                            className="border position-relative"
                                            aria-label={`Shopping cart (${cartCount} items)`}
                                        >
                                            <ShoppingCart size={17} style={{ color: 'var(--ls-forest)' }} />
                                            <span className="d-lg-none">Cart</span>
                                            {cartCount > 0 && (
                                                <Badge bg="success" pill>{cartCount}</Badge>
                                            )}
                                        </Button>
                                    </div>
                                )}

                                <NavDropdown
                                    title={
                                        <span className="d-inline-flex align-items-center gap-2 fw-medium">
                                            <User size={16} />
                                            <span>{userData?.name || 'Account'}</span>
                                        </span>
                                    }
                                    id="user-dropdown"
                                    align="end"
                                >
                                    <div className="px-3 py-2 border-bottom small">
                                        <div className="text-muted">Signed in as</div>
                                        <div className="fw-bold text-capitalize">
                                            {userData?.role?.replace('-', ' ') || 'Member'}
                                        </div>
                                    </div>

                                    {isAdmin ? (
                                        <>
                                            <NavDropdown.Item as={Link} to="/admin">Admin Panel</NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/marketplace">View Marketplace</NavDropdown.Item>
                                        </>
                                    ) : isOwner ? (
                                        <NavDropdown.Item as={Link} to="/dashboard">Merchant Dashboard</NavDropdown.Item>
                                    ) : (
                                        <>
                                            <NavDropdown.Item as={Link} to="/orders">My Orders</NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/wishlist">My Wishlist</NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/cart">My Cart</NavDropdown.Item>
                                        </>
                                    )}

                                    <NavDropdown.Divider />
                                    <NavDropdown.Item onClick={handleLogout} className="text-danger d-flex align-items-center gap-2">
                                        <LogOut size={15} /> Logout
                                    </NavDropdown.Item>
                                </NavDropdown>
                            </>
                        ) : (
                            <div className="d-flex align-items-center gap-2">
                                <Button as={Link} to="/login" variant="outline-primary" size="sm">
                                    Login
                                </Button>
                                <Button as={Link} to="/signup" variant="primary" size="sm">
                                    Create Account
                                </Button>
                            </div>
                        )}
                    </Nav>
                </Navbar.Collapse>
            </Container>
        </Navbar>
    );
};

export default AppNavbar;
