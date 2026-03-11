import { useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Alert, Spinner, ProgressBar } from 'react-bootstrap';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, Mail, Lock, User, UserCheck, Check, XCircle, Eye, EyeOff, Store } from 'lucide-react';

const Signup = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [name, setName] = useState('');
    const [role, setRole] = useState('customer');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const { signup, syncWithBackend } = useAuth();
    const navigate = useNavigate();

    // Password strength checker
    const getPasswordStrength = (pwd) => {
        const checks = {
            length: pwd.length >= 8,
            uppercase: /[A-Z]/.test(pwd),
            lowercase: /[a-z]/.test(pwd),
            number: /[0-9]/.test(pwd),
            special: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd),
        };
        const passed = Object.values(checks).filter(Boolean).length;
        return { checks, passed, total: 5 };
    };

    const strength = getPasswordStrength(password);
    const strengthPercent = (strength.passed / strength.total) * 100;
    const strengthColor = strengthPercent <= 20 ? 'danger' : strengthPercent <= 40 ? 'danger' : strengthPercent <= 60 ? 'warning' : strengthPercent <= 80 ? 'info' : 'success';
    const strengthLabel = strengthPercent <= 20 ? 'Very Weak' : strengthPercent <= 40 ? 'Weak' : strengthPercent <= 60 ? 'Fair' : strengthPercent <= 80 ? 'Good' : 'Strong';

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (strength.passed < 4) {
            return setError('Password is too weak. Please meet at least 4 of the 5 security requirements.');
        }

        if (password !== confirmPassword) {
            return setError('Passwords do not match');
        }

        try {
            setError('');
            setLoading(true);
            const { user } = await signup(email, password);
            await syncWithBackend(user, role, name);
            if (role === 'shop-owner') {
                navigate('/dashboard');
            } else {
                navigate('/');
            }
        } catch (err) {
            setError('Failed to create an account. ' + err.message);
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-light min-vh-100 d-flex align-items-center py-5">
            <Container>
                <Row className="justify-content-center">
                    <Col md={10} lg={6}>
                        <Card className="border-0 shadow-lg rounded-4 overflow-hidden">
                            <Row className="g-0">
                                <Col md={5} className="bg-primary d-none d-md-flex flex-column align-items-center justify-content-center text-white p-5">
                                    <UserPlus size={64} className="mb-4" />
                                    <h2 className="fw-bold text-center mb-3">Join Us</h2>
                                    <p className="text-center opacity-75">Join our community of local shoppers and sellers.</p>
                                </Col>
                                <Col md={7}>
                                    <Card.Body className="p-4 p-lg-5">
                                        <h3 className="fw-bold mb-4">Create Account</h3>
                                        {error && <Alert variant="danger">{error}</Alert>}

                                        <Form onSubmit={handleSubmit}>
                                            <Form.Group className="mb-3">
                                                <Form.Label className="small fw-bold text-muted text-uppercase">Full Name</Form.Label>
                                                <div className="position-relative">
                                                    <User size={18} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                                    <Form.Control
                                                        type="text"
                                                        placeholder="Ashwani Kumar"
                                                        className="ps-5 py-2 rounded-3 border-0 bg-light shadow-none"
                                                        value={name}
                                                        onChange={(e) => setName(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                            </Form.Group>

                                            <Form.Group className="mb-3">
                                                <Form.Label className="small fw-bold text-muted text-uppercase">Email</Form.Label>
                                                <div className="position-relative">
                                                    <Mail size={18} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                                    <Form.Control
                                                        type="email"
                                                        placeholder="name@example.com"
                                                        className="ps-5 py-2 rounded-3 border-0 bg-light shadow-none"
                                                        value={email}
                                                        onChange={(e) => setEmail(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                            </Form.Group>

                                            <Form.Group className="mb-4">
                                                <Form.Label className="small fw-bold text-muted text-uppercase mb-3 d-block">I want to join as a...</Form.Label>
                                                <Row className="g-3">
                                                    <Col xs={6}>
                                                        <div 
                                                            className={`p-3 rounded-4 cursor-pointer text-center transition-all ${role === 'customer' ? 'border border-primary bg-primary bg-opacity-10 shadow-sm' : 'bg-light opacity-75'}`}
                                                            onClick={() => setRole('customer')}
                                                        >
                                                            <User size={24} className={`mb-2 ${role === 'customer' ? 'text-primary' : 'text-muted'}`} />
                                                            <div className={`small fw-bold ${role === 'customer' ? 'text-primary' : 'text-muted'}`}>Customer</div>
                                                        </div>
                                                    </Col>
                                                    <Col xs={6}>
                                                        <div 
                                                            className={`p-3 rounded-4 cursor-pointer text-center transition-all ${role === 'shop-owner' ? 'border border-primary bg-primary bg-opacity-10 shadow-sm' : 'bg-light opacity-75'}`}
                                                            onClick={() => setRole('shop-owner')}
                                                        >
                                                            <Store size={24} className={`mb-2 ${role === 'shop-owner' ? 'text-primary' : 'text-muted'}`} />
                                                            <div className={`small fw-bold ${role === 'shop-owner' ? 'text-primary' : 'text-muted'}`}>Shop Owner</div>
                                                        </div>
                                                    </Col>
                                                </Row>
                                            </Form.Group>

                                            <Form.Group className="mb-3">
                                                <Form.Label className="small fw-bold text-muted text-uppercase">Password</Form.Label>
                                                <div className="position-relative">
                                                    <Lock size={18} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                                    <Form.Control
                                                        type={showPassword ? "text" : "password"}
                                                        placeholder="Create a strong password"
                                                        className="ps-5 pe-5 py-2 rounded-3 border-0 bg-light shadow-none"
                                                        value={password}
                                                        onChange={(e) => setPassword(e.target.value)}
                                                        required
                                                    />
                                                    <div
                                                        className="position-absolute top-50 end-0 translate-middle-y me-3 cursor-pointer text-muted"
                                                        onClick={() => setShowPassword(!showPassword)}
                                                    >
                                                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                                    </div>
                                                </div>
                                                {password && (
                                                    <div className="mt-2">
                                                        <div className="d-flex justify-content-between align-items-center mb-1">
                                                            <span className="x-small fw-bold text-muted">STRENGTH</span>
                                                            <span className={`x-small fw-bold text-${strengthColor}`}>{strengthLabel}</span>
                                                        </div>
                                                        <ProgressBar now={strengthPercent} variant={strengthColor} style={{ height: '4px' }} className="rounded-pill mb-2" />
                                                        <div className="d-flex flex-wrap gap-1">
                                                            {[
                                                                { key: 'length', label: '8+ chars' },
                                                                { key: 'uppercase', label: 'A-Z' },
                                                                { key: 'lowercase', label: 'a-z' },
                                                                { key: 'number', label: '0-9' },
                                                                { key: 'special', label: '@#$!' },
                                                            ].map(({ key, label }) => (
                                                                <span key={key} className={`badge rounded-pill px-2 py-1 ${strength.checks[key] ? 'bg-success bg-opacity-10 text-success' : 'bg-light text-muted'}`} style={{ fontSize: '0.6rem' }}>
                                                                    {strength.checks[key] ? <Check size={10} className="me-1" /> : null}{label}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </Form.Group>

                                            <Form.Group className="mb-4">
                                                <Form.Label className="small fw-bold text-muted text-uppercase">Confirm Password</Form.Label>
                                                <div className="position-relative">
                                                    <UserCheck size={18} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                                    <Form.Control
                                                        type={showPassword ? "text" : "password"}
                                                        placeholder="••••••••"
                                                        className={`ps-5 pe-5 py-2 rounded-3 border-0 bg-light shadow-none ${confirmPassword ? (password === confirmPassword ? 'is-valid' : 'is-invalid') : ''
                                                            }`}
                                                        value={confirmPassword}
                                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                                        required
                                                    />
                                                    <div className="position-absolute top-50 end-0 translate-middle-y me-3 d-flex align-items-center gap-2">
                                                        {confirmPassword && (
                                                            password === confirmPassword
                                                                ? <Check size={18} className="text-success" />
                                                                : <XCircle size={18} className="text-danger" />
                                                        )}
                                                    </div>
                                                </div>
                                                {confirmPassword && password !== confirmPassword && (
                                                    <Form.Text className="text-danger small">Passwords don't match yet.</Form.Text>
                                                )}
                                            </Form.Group>

                                            <Button
                                                variant="primary"
                                                type="submit"
                                                className="w-100 py-3 rounded-3 fw-bold shadow-sm"
                                                disabled={loading || strength.passed < 4}
                                            >
                                                {loading ? <Spinner animation="border" size="sm" /> : 'Get Started'}
                                            </Button>
                                        </Form>

                                        <p className="text-center text-muted mt-4 mb-0">
                                            Already have an account? <Link to="/login" className="text-primary fw-bold text-decoration-none">Login</Link>
                                        </p>
                                    </Card.Body>
                                </Col>
                            </Row>
                        </Card>
                    </Col>
                </Row>
            </Container>
            <style>{`
                .cursor-pointer { cursor: pointer; }
                .transition-all { transition: all 0.2s ease; }
                .x-small { font-size: 0.65rem; }
            `}</style>
        </div>
    );
};

export default Signup;
