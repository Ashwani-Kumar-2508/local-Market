import { Link, useNavigate } from 'react-router-dom';
import { Navbar, Nav, Container, NavDropdown, Badge, Button } from 'react-bootstrap';
import { ShoppingCart, User, LogOut, Store, Edit, MapPin, Search, Shield, Heart } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';

const AppNavbar = () => {
    const { currentUser, userData, logout } = useAuth();
    const { cart } = useCart();
    const { wishlist } = useWishlist();
    const navigate = useNavigate();

    const handleLogout = async () => {
        try {
            await logout();
            navigate('/login');
        } catch (error) {
            console.error('Failed to log out', error);
        }
    };

    const cartCount = cart?.items?.reduce((acc, item) => acc + item.quantity, 0) || 0;

    return (
        <Navbar expand="lg" sticky="top" className="glass py-3 border-0 transition-all duration-300">
            <Container>
                <Navbar.Brand as={Link} to="/" className="d-flex align-items-center gap-2">
                    <div className="bg-primary p-2 rounded-3 shadow-sm d-flex align-items-center justify-content-center">
                        <Store size={22} className="text-white" />
                    </div>
                    <span className="fw-bold fs-4 text-dark text-gradient">Local<span className="text-dark">Shop</span></span>
                </Navbar.Brand>

                <Navbar.Toggle aria-controls="basic-navbar-nav" className="border-0 shadow-none" />

                <Navbar.Collapse id="basic-navbar-nav">
                    <Nav className="ms-auto align-items-center gap-2">
                        <Nav.Link as={Link} to="/marketplace" className="fw-medium px-3">Marketplace</Nav.Link>

                        {currentUser ? (
                            <>
                                {/* Quick Access Button - varies by role */}
                                {userData?.role === 'admin' ? (
                                    <Nav.Link as={Link} to="/admin" className="p-2 mx-2">
                                        <div className="bg-danger bg-opacity-10 p-2 rounded-pill shadow-sm d-flex align-items-center justify-content-center hover-scale px-3 gap-2">
                                            <Shield size={18} className="text-danger" />
                                            <span className="fw-bold small text-danger d-none d-lg-inline">Admin Panel</span>
                                        </div>
                                    </Nav.Link>
                                ) : userData?.role === 'shop-owner' ? (
                                    <Nav.Link as={Link} to="/dashboard" className="p-2 mx-2">
                                        <div className="bg-warning bg-opacity-10 p-2 rounded-pill shadow-sm d-flex align-items-center justify-content-center hover-scale px-3 gap-2">
                                            <Store size={18} className="text-warning" />
                                            <span className="fw-bold small text-dark d-none d-lg-inline">Dashboard</span>
                                        </div>
                                    </Nav.Link>
                                ) : (
                                    <>
                                        <Nav.Link as={Link} to="/wishlist" className="position-relative p-2 mx-1">
                                            <div className="bg-light p-2 rounded-pill shadow-sm d-flex align-items-center justify-content-center hover-scale">
                                                <Heart size={20} className="text-danger" />
                                                {wishlist?.length > 0 && (
                                                    <Badge pill bg="danger" className="position-absolute top-0 end-0 translate-middle-y mt-2" style={{ fontSize: '0.65rem' }}>
                                                        {wishlist.length}
                                                    </Badge>
                                                )}
                                            </div>
                                        </Nav.Link>
                                        <Nav.Link as={Link} to="/cart" className="position-relative p-2 mx-1 me-2">
                                            <div className="bg-light p-2 rounded-pill shadow-sm d-flex align-items-center justify-content-center hover-scale">
                                                <ShoppingCart size={20} className="text-primary" />
                                                {cartCount > 0 && (
                                                    <Badge pill bg="accent" className="position-absolute top-0 end-0 translate-middle-y mt-2" style={{ fontSize: '0.65rem' }}>
                                                        {cartCount}
                                                    </Badge>
                                                )}
                                            </div>
                                        </Nav.Link>
                                    </>
                                )}

                                <NavDropdown
                                    title={
                                        <div className="d-inline-flex align-items-center gap-2 bg-white px-3 py-1 rounded-pill shadow-sm border">
                                            <User size={18} className={userData?.role === 'admin' ? 'text-danger' : 'text-primary'} />
                                            <span className="fw-bold small">{userData?.name || 'Account'}</span>
                                            {userData?.role === 'shop-owner' && (
                                                <Badge bg="warning" text="dark" className="ms-1" style={{ fontSize: '0.6rem' }}>OWNER</Badge>
                                            )}
                                            {userData?.role === 'admin' && (
                                                <Badge bg="danger" className="ms-1" style={{ fontSize: '0.6rem' }}>ADMIN</Badge>
                                            )}
                                        </div>
                                    }
                                    id="user-dropdown"
                                    align="end"
                                    className="custom-dropdown border-0"
                                >
                                    <div className="px-4 py-3 border-bottom mb-2">
                                        <p className="small text-muted mb-0">Signed in as</p>
                                        <p className="fw-bold mb-0 text-capitalize">{userData?.role?.replace('-', ' ')}</p>
                                    </div>

                                    {userData?.role === 'admin' ? (
                                        <>
                                            <NavDropdown.Item as={Link} to="/admin" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <Shield size={16} className="text-danger" /> Admin Panel
                                            </NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/marketplace" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <Store size={16} className="text-primary" /> View Marketplace
                                            </NavDropdown.Item>
                                        </>
                                    ) : userData?.role === 'shop-owner' ? (
                                        <>
                                            <NavDropdown.Item as={Link} to="/dashboard" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <Store size={16} className="text-primary" /> My Dashboard
                                            </NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/manage-shop" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <Edit size={16} className="text-primary" /> Shop Settings
                                            </NavDropdown.Item>
                                        </>
                                    ) : (
                                        <>
                                            <NavDropdown.Item as={Link} to="/wishlist" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <Heart size={16} className="text-danger" /> My Wishlist
                                            </NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/orders" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <ShoppingCart size={16} className="text-primary" /> My Orders
                                            </NavDropdown.Item>
                                            <NavDropdown.Item as={Link} to="/cart" className="py-2 px-4 d-flex align-items-center gap-3 rounded-2 mx-2">
                                                <ShoppingCart size={16} className="text-primary" /> My Cart
                                            </NavDropdown.Item>
                                        </>
                                    )}

                                    <NavDropdown.Divider className="mx-2" />

                                    <NavDropdown.Item onClick={handleLogout} className="py-2 px-4 d-flex align-items-center gap-3 text-danger rounded-2 mx-2">
                                        <LogOut size={16} /> Logout
                                    </NavDropdown.Item>
                                </NavDropdown>
                            </>
                        ) : (
                            <div className="d-flex gap-2 ms-3">
                                <Button as={Link} to="/login" variant="link" className="text-dark text-decoration-none fw-bold">Login</Button>
                                <Button as={Link} to="/signup" variant="primary" className="rounded-pill px-4 shadow-sm">Join</Button>
                            </div>
                        )}
                    </Nav>
                </Navbar.Collapse>
            </Container>
            <style>{`
                .text-gradient {
                    background: linear-gradient(135deg, #6366f1 0%, #f43f5e 100%);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .hover-scale { transition: transform 0.2s; }
                .hover-scale:hover { transform: scale(1.1); }
                .custom-dropdown .dropdown-menu {
                    border: none;
                    box-shadow: 0 10px 40px rgba(0,0,0,0.1);
                    border-radius: 16px;
                    padding: 8px;
                    min-width: 200px;
                    margin-top: 15px;
                }
                .custom-dropdown .dropdown-item:hover {
                    background-color: #f1f5f9;
                    color: #6366f1;
                }
                .dropdown-toggle::after { display: none; }
            `}</style>
        </Navbar>
    );
};

export default AppNavbar;
