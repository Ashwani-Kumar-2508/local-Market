import { useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Alert, Spinner } from 'react-bootstrap';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, Mail, Lock, Chrome, Eye, EyeOff } from 'lucide-react';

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
            setError('Failed to log in. Please check your credentials.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        try {
            setError('');
            setLoading(true);
            const result = await loginWithGoogle();
            // After Google login, check role for redirect
            if (result?.role === 'admin') {
                navigate('/admin');
            } else if (result?.role === 'shop-owner') {
                navigate('/dashboard');
            } else {
                navigate(redirectPath);
            }
        } catch (err) {
            setError('Failed to log in with Google.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-light min-vh-100 d-flex align-items-center py-5">
            <Container>
                <Row className="justify-content-center">
                    <Col md={8} lg={5}>
                        <Card className="border-0 shadow-lg rounded-4 overflow-hidden">
                            <div className="bg-primary p-4 text-center text-white">
                                <LogIn size={48} className="mb-2" />
                                <h2 className="fw-bold mb-0">Welcome Back</h2>
                                <p className="opacity-75 mb-0">Login to manage your orders and shops</p>
                            </div>
                            <Card.Body className="p-4 p-lg-5">
                                {error && <Alert variant="danger" className="rounded-3">{error}</Alert>}

                                <Form onSubmit={handleSubmit}>
                                    <Form.Group className="mb-4" controlId="formBasicEmail">
                                        <Form.Label className="fw-bold small text-uppercase text-muted">Email Address</Form.Label>
                                        <div className="position-relative">
                                            <Mail size={18} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                            <Form.Control
                                                type="email"
                                                placeholder="name@example.com"
                                                className="ps-5 py-3 rounded-3 shadow-none border-0 bg-light"
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                required
                                            />
                                        </div>
                                    </Form.Group>

                                    <Form.Group className="mb-4" controlId="formBasicPassword">
                                        <Form.Label className="fw-bold small text-uppercase text-muted">Password</Form.Label>
                                        <div className="position-relative">
                                            <Lock size={18} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                            <Form.Control
                                                type={showPassword ? "text" : "password"}
                                                placeholder="Enter your password"
                                                className="ps-5 pe-5 py-3 rounded-3 shadow-none border-0 bg-light"
                                                value={password}
                                                onChange={(e) => setPassword(e.target.value)}
                                                required
                                            />
                                            <div
                                                className="position-absolute top-50 end-0 translate-middle-y me-3 cursor-pointer text-muted"
                                                onClick={() => setShowPassword(!showPassword)}
                                            >
                                                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                                            </div>
                                        </div>
                                    </Form.Group>

                                    <Button
                                        variant="primary"
                                        type="submit"
                                        className="w-100 py-3 rounded-3 fw-bold shadow-sm mb-4"
                                        disabled={loading}
                                    >
                                        {loading ? <Spinner animation="border" size="sm" /> : 'Log In'}
                                    </Button>

                                    <div className="text-center mb-4 position-relative">
                                        <hr className="text-muted opacity-25" />
                                        <span className="position-absolute top-50 start-50 translate-middle bg-white px-3 text-muted small">OR</span>
                                    </div>

                                    <Button
                                        variant="outline-dark"
                                        onClick={handleGoogleLogin}
                                        className="w-100 py-3 rounded-3 fw-bold d-flex align-items-center justify-content-center gap-2 mb-4 shadow-none"
                                        disabled={loading}
                                    >
                                        <Chrome size={20} />
                                        Continue with Google
                                    </Button>
                                </Form>

                                <p className="text-center text-muted mb-0">
                                    Don't have an account? <Link to="/signup" className="text-primary fw-bold text-decoration-none">Create Account</Link>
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
