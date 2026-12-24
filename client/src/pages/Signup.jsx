import { useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Alert, Spinner, ProgressBar } from 'react-bootstrap';
import { useAuth } from '../hooks/useAuth';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, Mail, Lock, User, Check, XCircle, Eye, EyeOff, Store } from 'lucide-react';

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

    const getPasswordStrength = (pwd) => {
        const checks = {
            length: pwd.length >= 8,
            uppercase: /[A-Z]/.test(pwd),
            lowercase: /[a-z]/.test(pwd),
            number: /[0-9]/.test(pwd),
            special: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pwd),
        };
        const passed = Object.values(checks).filter(Boolean).length;
        return { checks, passed, total: 5 };
    };

    const strength = getPasswordStrength(password);
    const strengthPercent = (strength.passed / strength.total) * 100;
    const strengthColor =
        strengthPercent <= 40 ? 'danger' : strengthPercent <= 60 ? 'warning' : strengthPercent <= 80 ? 'info' : 'success';
    const strengthLabel =
        strengthPercent <= 20
            ? 'Very Weak'
            : strengthPercent <= 40
                ? 'Weak'
                : strengthPercent <= 60
                    ? 'Fair'
                    : strengthPercent <= 80
                        ? 'Good'
                        : 'Strong';

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (strength.passed < 4) {
            return setError('Password is too weak. Meet at least 4 of the 5 security requirements.');
        }

        if (password !== confirmPassword) {
            return setError('Passwords do not match.');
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
            setError('Failed to create account. ' + err.message);
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="py-5" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <Row className="justify-content-center">
                    <Col md={10} lg={7}>
                        <Card className="ls-surface overflow-hidden">
                            <Row className="g-0">
                                <Col
                                    md={5}
                                    className="d-none d-md-flex flex-column justify-content-center text-white p-4"
                                    style={{ backgroundColor: 'var(--ls-forest)' }}
                                >
                                    <UserPlus size={36} className="mb-3" />
                                    <h2 className="h4 fw-bold text-white mb-2">Join LocalShop</h2>
                                    <p className="small opacity-75 mb-0">
                                        Shop from neighborhood merchants or register your local storefront in minutes.
                                    </p>
                                </Col>

                                <Col md={7}>
                                    <Card.Body className="p-4">
                                        <h1 className="h4 fw-bold mb-3">Create Account</h1>
                                        {error && <Alert variant="danger" className="small">{error}</Alert>}

                                        <Form onSubmit={handleSubmit}>
                                            <Form.Group className="mb-3" controlId="signupName">
                                                <Form.Label className="small fw-semibold">Full Name</Form.Label>
                                                <div className="position-relative">
                                                    <User size={16} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                                    <Form.Control
                                                        type="text"
                                                        placeholder="Your full name"
                                                        className="ps-5"
                                                        value={name}
                                                        onChange={(e) => setName(e.target.value)}
                                                        autoComplete="name"
                                                        required
                                                    />
                                                </div>
                                            </Form.Group>

                                            <Form.Group className="mb-3" controlId="signupEmail">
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

                                            <fieldset className="mb-3">
                                                <legend className="small fw-semibold mb-2">Account type</legend>
                                                <Row className="g-2">
                                                    <Col xs={6}>
                                                        <button
                                                            type="button"
                                                            onClick={() => setRole('customer')}
                                                            aria-pressed={role === 'customer'}
                                                            className={`w-100 p-3 rounded-3 border text-center bg-white ${
                                                                role === 'customer' ? 'border-success' : ''
                                                            }`}
                                                            style={{
                                                                backgroundColor: role === 'customer' ? 'var(--ls-green-soft)' : '#FFFFFF',
                                                            }}
                                                        >
                                                            <User size={20} className="mb-1" style={{ color: role === 'customer' ? 'var(--ls-forest)' : 'var(--ls-text-muted)' }} />
                                                            <div className="small fw-bold">Customer</div>
                                                        </button>
                                                    </Col>
                                                    <Col xs={6}>
                                                        <button
                                                            type="button"
                                                            onClick={() => setRole('shop-owner')}
                                                            aria-pressed={role === 'shop-owner'}
                                                            className={`w-100 p-3 rounded-3 border text-center bg-white ${
                                                                role === 'shop-owner' ? 'border-success' : ''
                                                            }`}
                                                            style={{
                                                                backgroundColor: role === 'shop-owner' ? 'var(--ls-green-soft)' : '#FFFFFF',
                                                            }}
                                                        >
                                                            <Store size={20} className="mb-1" style={{ color: role === 'shop-owner' ? 'var(--ls-forest)' : 'var(--ls-text-muted)' }} />
                                                            <div className="small fw-bold">Shop Owner</div>
                                                        </button>
                                                    </Col>
                                                </Row>
                                            </fieldset>

                                            <Form.Group className="mb-3" controlId="signupPassword">
                                                <Form.Label className="small fw-semibold">Password</Form.Label>
                                                <div className="position-relative">
                                                    <Lock size={16} className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted" />
                                                    <Form.Control
                                                        type={showPassword ? 'text' : 'password'}
                                                        placeholder="Strong password"
                                                        className="ps-5 pe-5"
                                                        value={password}
                                                        onChange={(e) => setPassword(e.target.value)}
                                                        autoComplete="new-password"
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

                                                {password && (
                                                    <div className="mt-2">
                                                        <div className="d-flex justify-content-between align-items-center mb-1 small">
                                                            <span className="text-muted">Strength</span>
                                                            <span className={`fw-bold text-${strengthColor}`}>{strengthLabel}</span>
                                                        </div>
                                                        <ProgressBar now={strengthPercent} variant={strengthColor} style={{ height: '4px' }} className="mb-2" />
                                                        <div className="d-flex flex-wrap gap-1">
                                                            {[
                                                                { key: 'length', label: '8+ chars' },
                                                                { key: 'uppercase', label: 'A-Z' },
                                                                { key: 'lowercase', label: 'a-z' },
                                                                { key: 'number', label: '0-9' },
                                                                { key: 'special', label: 'Symbol' },
                                                            ].map(({ key, label }) => (
                                                                <span
                                                                    key={key}
                                                                    className={`ls-pill ${strength.checks[key] ? 'ls-pill-verified' : 'ls-pill-neutral'}`}
                                                                >
                                                                    {strength.checks[key] && <Check size={10} />} {label}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </Form.Group>

                                            <Form.Group className="mb-4" controlId="signupConfirmPassword">
                                                <Form.Label className="small fw-semibold">Confirm Password</Form.Label>
                                                <div className="position-relative">
                                                    <Form.Control
                                                        type={showPassword ? 'text' : 'password'}
                                                        placeholder="Re-enter password"
                                                        className={`pe-5 ${confirmPassword ? (password === confirmPassword ? 'is-valid' : 'is-invalid') : ''}`}
                                                        value={confirmPassword}
                                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                                        autoComplete="new-password"
                                                        required
                                                    />
                                                    {confirmPassword && (
                                                        <span className="position-absolute top-50 end-0 translate-middle-y me-3">
                                                            {password === confirmPassword
                                                                ? <Check size={17} className="text-success" />
                                                                : <XCircle size={17} className="text-danger" />}
                                                        </span>
                                                    )}
                                                </div>
                                                {confirmPassword && password !== confirmPassword && (
                                                    <Form.Text className="text-danger small">Passwords do not match.</Form.Text>
                                                )}
                                            </Form.Group>

                                            <Button
                                                variant="primary"
                                                type="submit"
                                                className="w-100"
                                                disabled={loading || strength.passed < 4}
                                            >
                                                {loading ? <Spinner animation="border" size="sm" /> : 'Create Account'}
                                            </Button>
                                        </Form>

                                        <p className="text-center small mt-3 mb-0" style={{ color: 'var(--ls-text-muted)' }}>
                                            Already have an account?{' '}
                                            <Link to="/login" className="fw-semibold text-decoration-none">
                                                Sign in
                                            </Link>
                                        </p>
                                    </Card.Body>
                                </Col>
                            </Row>
                        </Card>
                    </Col>
                </Row>
            </Container>
        </div>
    );
};

export default Signup;
