import { useState, useEffect, useCallback, useRef } from 'react';
import { Container, Row, Col, Card, Form, Button, Spinner, Alert, Badge } from 'react-bootstrap';
import { useCart } from '../hooks/useCart';
import { CreditCard, MapPin, Plus, Trash2, Edit2, Store, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import toast from 'react-hot-toast';
import { DEFAULT_PRODUCT_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';

const EMPTY_ADDRESS = {
    recipientName: '',
    contactNumber: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
    deliveryInstructions: '',
};

const createAttemptKey = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return `idem_${crypto.randomUUID()}`;
    }
    return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const Checkout = () => {
    const { cart } = useCart();
    const [addresses, setAddresses] = useState([]);
    const [selectedAddressId, setSelectedAddressId] = useState('');
    const [showNewAddressForm, setShowNewAddressForm] = useState(false);
    const [editingAddressId, setEditingAddressId] = useState(null);
    const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
    const [saveAddressOnCheckout, setSaveAddressOnCheckout] = useState(true);

    const [quote, setQuote] = useState(null);
    const [quoteError, setQuoteError] = useState('');
    const [loadingData, setLoadingData] = useState(true);
    const [savingAddress, setSavingAddress] = useState(false);
    const [submittingCheckout, setSubmittingCheckout] = useState(false);
    const idempotencyKeyRef = useRef(createAttemptKey());

    const fetchAddressesAndQuote = useCallback(async () => {
        try {
            setLoadingData(true);
            setQuoteError('');
            const [addrRes, quoteRes] = await Promise.all([
                api.get('/addresses'),
                api.post('/orders/quote').catch((err) => ({ error: err })),
            ]);

            const savedList = Array.isArray(addrRes.data) ? addrRes.data : [];
            setAddresses(savedList);
            if (savedList.length > 0) {
                const defaultAddr = savedList.find((a) => a.isDefault) || savedList[0];
                setSelectedAddressId((prev) => prev || defaultAddr._id);
                setShowNewAddressForm(false);
            } else {
                setSelectedAddressId('');
                setShowNewAddressForm(true);
            }

            if (quoteRes?.error) {
                setQuote(null);
                setQuoteError(quoteRes.error.response?.data?.message || 'Unable to prepare checkout quote');
            } else {
                setQuote(quoteRes.data);
            }
        } catch (error) {
            console.error('Error loading checkout data', error);
            toast.error('Failed to load checkout details');
        } finally {
            setLoadingData(false);
        }
    }, []);

    useEffect(() => {
        fetchAddressesAndQuote();
    }, [fetchAddressesAndQuote]);

    const handleSaveAddress = async (e) => {
        e.preventDefault();
        try {
            setSavingAddress(true);
            if (editingAddressId) {
                const { data } = await api.put(`/addresses/${editingAddressId}`, addressForm);
                toast.success('Address updated');
                setSelectedAddressId(data._id);
            } else {
                const { data } = await api.post('/addresses', { ...addressForm, isDefault: addresses.length === 0 });
                toast.success('Address saved');
                setSelectedAddressId(data._id);
            }
            setAddressForm(EMPTY_ADDRESS);
            setEditingAddressId(null);
            setShowNewAddressForm(false);
            await fetchAddressesAndQuote();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not save address');
        } finally {
            setSavingAddress(false);
        }
    };

    const handleDeleteAddress = async (id) => {
        try {
            await api.delete(`/addresses/${id}`);
            toast.success('Address deleted');
            if (selectedAddressId === id) setSelectedAddressId('');
            await fetchAddressesAndQuote();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not delete address');
        }
    };

    const handleStartEditAddress = (addr) => {
        setEditingAddressId(addr._id);
        setAddressForm({
            recipientName: addr.recipientName || '',
            contactNumber: addr.contactNumber || '',
            addressLine1: addr.addressLine1 || '',
            addressLine2: addr.addressLine2 || '',
            city: addr.city || '',
            state: addr.state || '',
            postalCode: addr.postalCode || '',
            country: addr.country || 'India',
            deliveryInstructions: addr.deliveryInstructions || '',
        });
        setShowNewAddressForm(true);
    };

    const handleCheckout = async (e) => {
        e.preventDefault();
        if (submittingCheckout) return;

        try {
            setSubmittingCheckout(true);
            const payload = selectedAddressId && !showNewAddressForm
                ? { addressId: selectedAddressId, idempotencyKey: idempotencyKeyRef.current }
                : {
                    shippingAddress: addressForm,
                    saveAddress: saveAddressOnCheckout,
                    idempotencyKey: idempotencyKeyRef.current,
                };

            const { data } = await api.post('/orders/create-checkout-session', payload, {
                headers: { 'Idempotency-Key': idempotencyKeyRef.current },
            });

            if (data.url) {
                window.location.href = data.url;
            } else {
                toast.success('Checkout created; redirect URL not returned in test mode');
            }
        } catch (error) {
            console.error('Checkout error:', error);
            toast.error(error.response?.data?.message || 'Failed to start checkout. Please review your cart and address.');
            idempotencyKeyRef.current = createAttemptKey();
            await fetchAddressesAndQuote();
        } finally {
            setSubmittingCheckout(false);
        }
    };

    const items = cart?.items || [];

    if (loadingData) {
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
                    <h1 className="h3 fw-bold mb-0">Checkout</h1>
                    <Link to="/cart" className="small fw-semibold text-decoration-none">
                        ← Back to Cart
                    </Link>
                </div>

                {quoteError && (
                    <Alert variant="warning" className="mb-4">
                        {quoteError}
                    </Alert>
                )}

                <Row className="g-4">
                    <Col lg={7}>
                        <Card className="ls-surface p-4 mb-4">
                            <div className="d-flex justify-content-between align-items-center mb-3">
                                <h2 className="h5 fw-bold mb-0 d-flex align-items-center gap-2">
                                    <MapPin size={20} style={{ color: 'var(--ls-forest)' }} />
                                    Shipping Address
                                </h2>
                                {addresses.length > 0 && (
                                    <Button
                                        variant="outline-primary"
                                        size="sm"
                                        onClick={() => {
                                            setEditingAddressId(null);
                                            setAddressForm(EMPTY_ADDRESS);
                                            setShowNewAddressForm((v) => !v);
                                        }}
                                    >
                                        <Plus size={14} /> {showNewAddressForm ? 'Use Saved Address' : 'Add New Address'}
                                    </Button>
                                )}
                            </div>

                            {!showNewAddressForm && addresses.length > 0 && (
                                <div className="d-flex flex-column gap-2 mb-3">
                                    {addresses.map((addr) => {
                                        const isSelected = selectedAddressId === addr._id;
                                        return (
                                            <div
                                                key={addr._id}
                                                className={`p-3 rounded-3 border ${isSelected ? 'border-success bg-light' : 'bg-white'}`}
                                            >
                                                <div className="d-flex justify-content-between align-items-start gap-2">
                                                    <Form.Check
                                                        type="radio"
                                                        id={`addr-${addr._id}`}
                                                        name="selectedAddress"
                                                        checked={isSelected}
                                                        onChange={() => setSelectedAddressId(addr._id)}
                                                        label={
                                                            <div>
                                                                <div className="fw-bold">
                                                                    {addr.recipientName} <span className="text-muted fw-normal small">• {addr.contactNumber}</span>
                                                                    {addr.isDefault && <Badge bg="secondary" className="ms-2">Default</Badge>}
                                                                </div>
                                                                <div className="small text-muted">
                                                                    {addr.addressLine1}{addr.addressLine2 ? `, ${addr.addressLine2}` : ''}, {addr.city}, {addr.state} {addr.postalCode}, {addr.country}
                                                                </div>
                                                                {addr.deliveryInstructions && (
                                                                    <div className="small text-muted fst-italic">
                                                                        Note: {addr.deliveryInstructions}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        }
                                                    />
                                                    <div className="d-flex gap-1">
                                                        <Button
                                                            variant="link"
                                                            size="sm"
                                                            className="p-1"
                                                            onClick={() => handleStartEditAddress(addr)}
                                                            aria-label={`Edit address for ${addr.recipientName}`}
                                                        >
                                                            <Edit2 size={14} />
                                                        </Button>
                                                        <Button
                                                            variant="link"
                                                            size="sm"
                                                            className="p-1 text-danger"
                                                            onClick={() => handleDeleteAddress(addr._id)}
                                                            aria-label={`Delete address for ${addr.recipientName}`}
                                                        >
                                                            <Trash2 size={14} />
                                                        </Button>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {showNewAddressForm && (
                                <Form onSubmit={handleSaveAddress} className="border rounded-3 p-3 bg-light mb-3">
                                    <h3 className="h6 fw-bold mb-3">
                                        {editingAddressId ? 'Edit Shipping Address' : 'Enter Shipping Address'}
                                    </h3>
                                    <Row className="g-2 mb-2">
                                        <Col md={6}>
                                            <Form.Group controlId="addrRecipient">
                                                <Form.Label className="small fw-semibold">Recipient Name</Form.Label>
                                                <Form.Control
                                                    required
                                                    value={addressForm.recipientName}
                                                    onChange={(e) => setAddressForm({ ...addressForm, recipientName: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                        <Col md={6}>
                                            <Form.Group controlId="addrPhone">
                                                <Form.Label className="small fw-semibold">Contact Number</Form.Label>
                                                <Form.Control
                                                    required
                                                    value={addressForm.contactNumber}
                                                    onChange={(e) => setAddressForm({ ...addressForm, contactNumber: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                    </Row>
                                    <Form.Group className="mb-2" controlId="addrLine1">
                                        <Form.Label className="small fw-semibold">Address Line 1</Form.Label>
                                        <Form.Control
                                            required
                                            value={addressForm.addressLine1}
                                            onChange={(e) => setAddressForm({ ...addressForm, addressLine1: e.target.value })}
                                        />
                                    </Form.Group>
                                    <Form.Group className="mb-2" controlId="addrLine2">
                                        <Form.Label className="small fw-semibold">Address Line 2 (Optional)</Form.Label>
                                        <Form.Control
                                            value={addressForm.addressLine2}
                                            onChange={(e) => setAddressForm({ ...addressForm, addressLine2: e.target.value })}
                                        />
                                    </Form.Group>
                                    <Row className="g-2 mb-2">
                                        <Col md={4}>
                                            <Form.Group controlId="addrCity">
                                                <Form.Label className="small fw-semibold">City</Form.Label>
                                                <Form.Control
                                                    required
                                                    value={addressForm.city}
                                                    onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                        <Col md={4}>
                                            <Form.Group controlId="addrState">
                                                <Form.Label className="small fw-semibold">State</Form.Label>
                                                <Form.Control
                                                    required
                                                    value={addressForm.state}
                                                    onChange={(e) => setAddressForm({ ...addressForm, state: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                        <Col md={4}>
                                            <Form.Group controlId="addrPostal">
                                                <Form.Label className="small fw-semibold">Postal Code</Form.Label>
                                                <Form.Control
                                                    required
                                                    value={addressForm.postalCode}
                                                    onChange={(e) => setAddressForm({ ...addressForm, postalCode: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                    </Row>
                                    <Row className="g-2 mb-3">
                                        <Col md={6}>
                                            <Form.Group controlId="addrCountry">
                                                <Form.Label className="small fw-semibold">Country</Form.Label>
                                                <Form.Control
                                                    required
                                                    value={addressForm.country}
                                                    onChange={(e) => setAddressForm({ ...addressForm, country: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                        <Col md={6}>
                                            <Form.Group controlId="addrInstructions">
                                                <Form.Label className="small fw-semibold">Delivery Instructions (Optional)</Form.Label>
                                                <Form.Control
                                                    value={addressForm.deliveryInstructions}
                                                    onChange={(e) => setAddressForm({ ...addressForm, deliveryInstructions: e.target.value })}
                                                />
                                            </Form.Group>
                                        </Col>
                                    </Row>

                                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                        {!editingAddressId && (
                                            <Form.Check
                                                type="checkbox"
                                                id="saveAddrChk"
                                                label="Save to address book"
                                                checked={saveAddressOnCheckout}
                                                onChange={(e) => setSaveAddressOnCheckout(e.target.checked)}
                                            />
                                        )}
                                        <Button type="submit" variant="outline-primary" size="sm" disabled={savingAddress}>
                                            {savingAddress ? <Spinner size="sm" /> : editingAddressId ? 'Save Changes' : 'Save Address'}
                                        </Button>
                                    </div>
                                </Form>
                            )}

                            <div className="p-3 rounded-3 border bg-light mb-3">
                                <div className="small fw-bold mb-1 d-flex align-items-center gap-2">
                                    <ShieldCheck size={16} style={{ color: 'var(--ls-forest)' }} />
                                    Payment Method: Stripe Checkout (Test Mode)
                                </div>
                                <p className="small text-muted mb-0">
                                    One payment covers all shops in this checkout. Each shop receives an independent fulfillment order once Stripe confirms payment.
                                </p>
                            </div>

                            <Form onSubmit={handleCheckout}>
                                <Button
                                    type="submit"
                                    variant="primary"
                                    className="w-100"
                                    disabled={
                                        submittingCheckout ||
                                        items.length === 0 ||
                                        !quote ||
                                        Boolean(quoteError) ||
                                        (!showNewAddressForm && !selectedAddressId)
                                    }
                                >
                                    {submittingCheckout ? <Spinner size="sm" /> : <CreditCard size={18} />}
                                    {quote
                                        ? `Reserve Stock & Pay ₹${Number(quote.total || 0).toFixed(2)}`
                                        : 'Continue to Stripe Checkout'}
                                </Button>
                            </Form>
                        </Card>
                    </Col>

                    <Col lg={5}>
                        <Card className="ls-surface p-4">
                            <h2 className="h5 fw-bold mb-3">Authoritative Shop Breakdown</h2>
                            {!quote || quote.shopBreakdowns?.length === 0 ? (
                                <Alert variant="warning" className="small mb-0">
                                    Your cart has no checkout-eligible items.
                                </Alert>
                            ) : (
                                <>
                                    <div className="d-flex flex-column gap-3 mb-3">
                                        {quote.shopBreakdowns.map((group) => (
                                            <div key={group.shopId} className="border rounded-3 p-3 bg-light">
                                                <div className="d-flex justify-content-between align-items-center mb-2">
                                                    <span className="fw-bold small d-flex align-items-center gap-1">
                                                        <Store size={14} style={{ color: 'var(--ls-forest)' }} />
                                                        {group.shopName}
                                                    </span>
                                                    <span className="small fw-bold">
                                                        ₹{Number(group.total || 0).toFixed(2)}
                                                    </span>
                                                </div>
                                                {group.items.map((item) => (
                                                    <div key={item.product} className="d-flex justify-content-between align-items-center py-1 small">
                                                        <div className="d-flex align-items-center gap-2">
                                                            <img
                                                                src={getSafeImageUrl(item.image, DEFAULT_PRODUCT_IMAGE)}
                                                                onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                                alt={item.name}
                                                                className="rounded border"
                                                                style={{ width: '36px', height: '36px', objectFit: 'cover' }}
                                                            />
                                                            <span>{item.name} × {item.quantity}</span>
                                                        </div>
                                                        <span className="fw-semibold">₹{Number(item.lineTotal || 0).toFixed(2)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        ))}
                                    </div>

                                    <div className="d-flex justify-content-between mb-2 small">
                                        <span className="text-muted">Subtotal</span>
                                        <span>₹{Number(quote.subtotal || 0).toFixed(2)}</span>
                                    </div>
                                    {quote.discount > 0 && (
                                        <div className="d-flex justify-content-between mb-2 small text-success">
                                            <span>Discount</span>
                                            <span>−₹{Number(quote.discount).toFixed(2)}</span>
                                        </div>
                                    )}
                                    <div className="d-flex justify-content-between mb-2 small">
                                        <span className="text-muted">Delivery Charges</span>
                                        <span>₹{Number(quote.deliveryFee || 0).toFixed(2)}</span>
                                    </div>
                                    <div className="d-flex justify-content-between mb-2 small">
                                        <span className="text-muted">Tax</span>
                                        <span>₹{Number(quote.tax || 0).toFixed(2)}</span>
                                    </div>
                                    <p className="small text-muted mb-3" style={{ fontSize: '0.78rem' }}>
                                        {quote.policyDescription}
                                    </p>
                                    <div className="d-flex justify-content-between border-top pt-3">
                                        <span className="fw-bold">Authoritative Total</span>
                                        <span className="h5 fw-bold mb-0" style={{ color: 'var(--ls-forest)' }}>
                                            ₹{Number(quote.total || 0).toFixed(2)}
                                        </span>
                                    </div>
                                </>
                            )}
                        </Card>
                    </Col>
                </Row>
            </Container>
        </div>
    );
};

export default Checkout;
