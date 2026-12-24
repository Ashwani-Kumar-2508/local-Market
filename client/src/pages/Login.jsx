import { useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Alert, Spinner } from 'react-bootstrap';
import { useAuth } from '../hooks/useAuth';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, Mail, Lock, Eye, EyeOff } from 'lucide-react';

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const { login, loginWithGoogle, syncWithBackend } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const redirectPath = location.state?.from || '/';

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setError('');
            setLoading(true);
            const { user } = await login(email, password);
            const syncedUser = await syncWithBackend(user);
            if (syncedUser?.role === 'admin') {
                navigate('/admin');
            } else if (syncedUser?.role === 'shop-owner') {
                navigate('/dashboard');
            } else {
                navigate(redirectPath);
            }
        } catch (err) {
            setError('Failed to sign in. Check your email and password.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        try {
            setError('');
            setLoading(true);
            const { user } = await loginWithGoogle();
            const syncedUser = await syncWithBackend(user);
            if (syncedUser?.role === 'admin') {
                navigate('/admin');
            } else if (syncedUser?.role === 'shop-owner') {
                navigate('/dashboard');
            } else {
                navigate(redirectPath);
            }
        } catch (err) {
            setError('Failed to sign in with Google.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="py-5" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <Row className="justify-content-center">
                    <Col md={8} lg={5}>
                        <Card className="ls-surface overflow-hidden">
                            <div className="p-4 text-white" style={{ backgroundColor: 'var(--ls-forest)' }}>
                                <div className="d-flex align-items-center gap-2 mb-1">
                                    <LogIn size={22} />
                                    <h1 className="h4 fw-bold text-white mb-0">Sign in to LocalShop</h1>
                                </div>
                                <p className="small mb-0 opacity-75">
                                    Access your saved wishlist, cart, orders, or merchant storefront
                                </p>
                            </div>

                            <Card.Body className="p-4">
                                {error && <Alert variant="danger" className="rounded-3 small">{error}</Alert>}

                                <Form onSubmit={handleSubmit}>
                                    <Form.Group className="mb-3" controlId="loginEmail">
                                        <Form.Label className="small fw-semibold">Email address</Form.Label>
                                        <div className="position-relative">
                                            <Mail size={16} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                            <Form.Control
                                                type="email"
                                                placeholder="name@example.com"
                                                className="ps-5"
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                autoComplete="email"
                                                required
                                            />
                                        </div>
                                    </Form.Group>

                                    <Form.Group className="mb-4" controlId="loginPassword">
                                        <Form.Label className="small fw-semibold">Password</Form.Label>
                                        <div className="position-relative">
                                            <Lock size={16} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                            <Form.Control
                                                type={showPassword ? 'text' : 'password'}
                                                placeholder="Enter your password"
                                                className="ps-5 pe-5"
                                                value={password}
                                                onChange={(e) => setPassword(e.target.value)}
                                                autoComplete="current-password"
                                                required
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword(!showPassword)}
                                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                                className="btn btn-link p-1 position-absolute top-50 end-0 translate-middle-y me-2 text-muted"
                                                style={{ minHeight: 'auto' }}
                                            >
                                                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                            </button>
                                        </div>
                                    </Form.Group>

                                    <Button variant="primary" type="submit" className="w-100 mb-3" disabled={loading}>
                                        {loading ? <Spinner animation="border" size="sm" /> : 'Sign In'}
                                    </Button>

                                    <div className="text-center my-3 position-relative">
                                        <hr className="opacity-25" />
                                        <span className="position-absolute top-50 start-50 translate-middle bg-white px-3 text-muted small">
                                            OR
                                        </span>
                                    </div>

                                    <Button
                                        variant="outline-secondary"
                                        type="button"
                                        onClick={handleGoogleLogin}
                                        className="w-100 mb-3"
                                        disabled={loading}
                                    >
                                        Continue with Google
                                    </Button>
                                </Form>

                                <p className="text-center small mb-0" style={{ color: 'var(--ls-text-muted)' }}>
                                    New to LocalShop?{' '}
                                    <Link to="/signup" className="fw-semibold text-decoration-none">
                                        Create an account
                                    </Link>
                                </p>
                            </Card.Body>
                        </Card>
                    </Col>
                </Row>
            </Container>
        </div>
    );
};

export default Login;
