import { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { Container, Row, Col, Card, Form, Button, InputGroup, ButtonGroup, Spinner } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { Search, MapPin, Store, ArrowRight, CheckCircle2, List, Map as MapIcon } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';
import ProductsDiscovery from '../components/ProductsDiscovery';
import { DEFAULT_SHOP_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';
import { calculateDistanceKm } from '../utils/geo';

const ShopMap = lazy(() => import('../components/ShopMap'));

const CATEGORIES = ['All', 'Groceries', 'Electronics', 'Fashion', 'Health', 'Home & Living'];

const Home = () => {
    const [shops, setShops] = useState([]);
    const [loading, setLoading] = useState(true);
    const [shopsError, setShopsError] = useState('');
    const [locationError, setLocationError] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [location, setLocation] = useState(null);
    const [fetchingLocation, setFetchingLocation] = useState(false);
    const [selectedShopId, setSelectedShopId] = useState(null);
    const [mobileViewMode, setMobileViewMode] = useState('list');
    const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
        typeof window !== 'undefined' ? window.matchMedia('(min-width: 992px)').matches : true
    );
    const { userData } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const mql = window.matchMedia('(min-width: 992px)');
        const onChange = (e) => setIsDesktopViewport(e.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, []);

    const fetchShops = useCallback(async () => {
        try {
            setLoading(true);
            setShopsError('');
            let url = '/shops';
            if (location) {
                url += `?lat=${location.lat}&lng=${location.lng}&radius=10000`;
            }
            const { data } = await api.get(url);
            setShops(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching shops', error);
            setShopsError(error.response?.data?.message || 'Unable to load shops right now.');
        } finally {
            setLoading(false);
        }
    }, [location]);

    useEffect(() => {
        fetchShops();
    }, [fetchShops]);

    const handleNearMe = () => {
        if (!navigator.geolocation) {
            const msg = 'Geolocation is not supported by your browser.';
            setLocationError(msg);
            return toast.error(msg);
        }
        setFetchingLocation(true);
        setLocationError('');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                setFetchingLocation(false);
            },
            (err) => {
                console.error(err);
                setFetchingLocation(false);
                const msg = err.code === 1
                    ? 'Location permission denied. Showing all featured shops.'
                    : 'Unable to determine your location. Showing all featured shops.';
                setLocationError(msg);
                toast.error(msg);
            }
        );
    };

    const handleHeroSearchSubmit = (e) => {
        e.preventDefault();
        const q = searchTerm.trim();
        if (q) {
            navigate(`/marketplace?search=${encodeURIComponent(q)}#products`);
        }
    };

    const filteredShops = shops.filter((shop) => {
        const q = searchTerm.toLowerCase();
        const matchesSearch =
            (shop.name || '').toLowerCase().includes(q) ||
            (shop.category || '').toLowerCase().includes(q) ||
            (shop.address?.city || '').toLowerCase().includes(q);
        const matchesCategory = selectedCategory === 'All' || shop.category === selectedCategory;
        return matchesSearch && matchesCategory;
    });

    const mapFallback = (
        <div className="ls-surface p-5 text-center" style={{ height: '440px' }}>
            <Spinner animation="border" variant="primary" className="mb-2" />
            <div className="small text-muted">Loading interactive map...</div>
        </div>
    );

    return (
        <div style={{ backgroundColor: 'var(--ls-bg)' }}>
            {/* Compact Shopping Hero */}
            <section className="bg-white border-bottom py-4" style={{ borderColor: 'var(--ls-border)' }}>
                <Container>
                    <Row className="align-items-center g-4">
                        <Col lg={7}>
                            <span className="ls-pill ls-pill-verified mb-2">
                                <Store size={13} /> LocalShop Marketplace
                            </span>
                            <h1 className="fw-bold mb-2" style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', lineHeight: 1.15 }}>
                                Discover and shop from local businesses.
                            </h1>
                            <p className="mb-3" style={{ color: 'var(--ls-text-muted)', maxWidth: '580px' }}>
                                Browse independent neighborhood stores, filter products by category or price, and order directly from verified merchants.
                            </p>

                            <Form onSubmit={handleHeroSearchSubmit} className="mb-3" style={{ maxWidth: '560px' }}>
                                <InputGroup>
                                    <InputGroup.Text className="bg-white">
                                        <Search size={17} />
                                    </InputGroup.Text>
                                    <Form.Control
                                        type="search"
                                        aria-label="Search shops or products"
                                        placeholder="Search shops, cities, or products..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                    />
                                    <Button type="submit" variant="primary">
                                        Search Products
                                    </Button>
                                </InputGroup>
                            </Form>

                            <div className="d-flex flex-wrap align-items-center gap-2">
                                <Button
                                    variant={location ? 'success' : 'outline-primary'}
                                    size="sm"
                                    onClick={handleNearMe}
                                    disabled={fetchingLocation}
                                >
                                    <MapPin size={15} />
                                    {fetchingLocation
                                        ? 'Locating...'
                                        : location
                                            ? 'Filtered: Within 10 km'
                                            : 'Use My Location'}
                                </Button>
                                {location && (
                                    <Button
                                        variant="link"
                                        size="sm"
                                        className="text-decoration-none"
                                        onClick={() => {
                                            setLocation(null);
                                            setLocationError('');
                                        }}
                                    >
                                        Show All Featured Shops
                                    </Button>
                                )}
                                {!location && !locationError && (
                                    <span className="small" style={{ color: 'var(--ls-text-muted)' }}>
                                        Showing featured shops across cities
                                    </span>
                                )}
                            </div>
                            {locationError && (
                                <p className="small text-danger mt-2 mb-0">{locationError}</p>
                            )}
                        </Col>

                        <Col lg={5}>
                            <div className="p-3 rounded-3 border" style={{ backgroundColor: 'var(--ls-surface-muted)', borderColor: 'var(--ls-border)' }}>
                                <div className="small fw-bold text-uppercase mb-2" style={{ color: 'var(--ls-text-muted)' }}>
                                    Shop Categories
                                </div>
                                <div className="d-flex flex-wrap gap-2">
                                    {CATEGORIES.map((cat) => (
                                        <Button
                                            key={cat}
                                            variant={selectedCategory === cat ? 'primary' : 'light'}
                                            size="sm"
                                            className="border"
                                            onClick={() => setSelectedCategory(cat)}
                                        >
                                            {cat}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                        </Col>
                    </Row>
                </Container>
            </section>

            {/* Shop Directory & Synchronized Map */}
            <section id="shops" className="py-4">
                <Container>
                    <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-3">
                        <div>
                            <h2 className="ls-section-title">
                                {location ? 'Shops Near Your Location' : 'Featured Local Shops'}
                            </h2>
                            <p className="ls-section-subtitle">
                                {loading
                                    ? 'Loading storefronts...'
                                    : `${filteredShops.length} ${filteredShops.length === 1 ? 'shop' : 'shops'} available`}
                            </p>
                        </div>

                        <div className="d-flex align-items-center gap-2">
                            <ButtonGroup className="d-lg-none" aria-label="Switch between shop list and map">
                                <Button
                                    size="sm"
                                    variant={mobileViewMode === 'list' ? 'primary' : 'outline-primary'}
                                    onClick={() => setMobileViewMode('list')}
                                >
                                    <List size={15} /> List
                                </Button>
                                <Button
                                    size="sm"
                                    variant={mobileViewMode === 'map' ? 'primary' : 'outline-primary'}
                                    onClick={() => setMobileViewMode('map')}
                                >
                                    <MapIcon size={15} /> Map
                                </Button>
                            </ButtonGroup>

                            {(searchTerm || selectedCategory !== 'All' || location) && (
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    onClick={() => {
                                        setSearchTerm('');
                                        setSelectedCategory('All');
                                        setLocation(null);
                                        setLocationError('');
                                    }}
                                >
                                    Reset Shop Filters
                                </Button>
                            )}
                        </div>
                    </div>

                    <Row className="g-4">
                        {/* Shop List */}
                        <Col lg={6} className={mobileViewMode === 'map' ? 'd-none d-lg-block' : ''}>
                            {loading ? (
                                <div className="ls-empty-state">
                                    <Spinner animation="border" variant="primary" className="mb-2" />
                                    <div className="small text-muted">Loading local shops...</div>
                                </div>
                            ) : filteredShops.length === 0 ? (
                                <div className="ls-empty-state">
                                    <Store size={36} className="mx-auto mb-2 opacity-50" />
                                    <h3 className="h6 fw-bold">No shops match your filter</h3>
                                    <p className="small mb-3" style={{ color: 'var(--ls-text-muted)' }}>
                                        Try another category or clear your search query.
                                    </p>
                                    <Button
                                        variant="primary"
                                        size="sm"
                                        onClick={() => {
                                            setSearchTerm('');
                                            setSelectedCategory('All');
                                            setLocation(null);
                                        }}
                                    >
                                        Show All Shops
                                    </Button>
                                </div>
                            ) : (
                                <Row className="g-3">
                                    {filteredShops.map((shop) => {
                                        const distKm = calculateDistanceKm(location, shop);
                                        const addressLine = [shop.address?.street, shop.address?.city, shop.address?.state]
                                            .filter(Boolean)
                                            .join(', ');
                                        const isSelected = selectedShopId === shop._id;

                                        return (
                                            <Col sm={6} key={shop._id}>
                                                <Card
                                                    className={`ls-card h-100 overflow-hidden ${isSelected ? 'ls-card-selected' : ''}`}
                                                >
                                                    <div className="position-relative">
                                                        <Card.Img
                                                            variant="top"
                                                            loading="lazy"
                                                            src={getSafeImageUrl(shop.image, DEFAULT_SHOP_IMAGE)}
                                                            onError={(e) => handleImageError(e, DEFAULT_SHOP_IMAGE)}
                                                            alt={shop.name}
                                                            style={{ height: '148px', objectFit: 'cover' }}
                                                        />
                                                        <span className="ls-pill ls-pill-neutral position-absolute top-0 end-0 m-2">
                                                            {shop.category}
                                                        </span>
                                                        {shop.isVerified && (
                                                            <span className="ls-pill ls-pill-verified position-absolute top-0 start-0 m-2">
                                                                <CheckCircle2 size={12} /> Verified
                                                            </span>
                                                        )}
                                                    </div>
                                                    <Card.Body className="p-3 d-flex flex-column">
                                                        <h3 className="h6 fw-bold mb-1 text-truncate">{shop.name}</h3>
                                                        <p className="small mb-2 ls-line-clamp-2" style={{ color: 'var(--ls-text-muted)' }}>
                                                            {shop.description}
                                                        </p>
                                                        {addressLine && (
                                                            <div className="small mb-2 d-flex align-items-start gap-1" style={{ color: 'var(--ls-text-muted)' }}>
                                                                <MapPin size={14} className="mt-1 flex-shrink-0" />
                                                                <span>{addressLine}</span>
                                                            </div>
                                                        )}
                                                        {distKm !== null && (
                                                            <div className="small fw-semibold mb-2" style={{ color: 'var(--ls-green)' }}>
                                                                {distKm.toFixed(1)} km away
                                                            </div>
                                                        )}

                                                        <div className="d-flex gap-2 mt-auto pt-2 border-top">
                                                            <Button
                                                                as={Link}
                                                                to={`/shop/${shop._id}`}
                                                                variant="primary"
                                                                size="sm"
                                                                className="flex-grow-1"
                                                            >
                                                                Visit Shop <ArrowRight size={14} />
                                                            </Button>
                                                            <Button
                                                                variant="outline-secondary"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setSelectedShopId(shop._id);
                                                                    setMobileViewMode('map');
                                                                }}
                                                                aria-label={`Locate ${shop.name} on map`}
                                                            >
                                                                <MapPin size={14} />
                                                            </Button>
                                                        </div>
                                                    </Card.Body>
                                                </Card>
                                            </Col>
                                        );
                                    })}
                                </Row>
                            )}
                        </Col>

                        {/* Synchronized Interactive Map */}
                        <Col lg={6} id="map" className={mobileViewMode === 'list' ? 'd-none d-lg-block' : ''}>
                            <div className="sticky-top" style={{ top: '80px', zIndex: 1 }}>
                                {(isDesktopViewport || mobileViewMode === 'map') && (
                                    <Suspense fallback={mapFallback}>
                                        <ShopMap
                                            shops={filteredShops}
                                            userLocation={location}
                                            loading={loading}
                                            error={shopsError}
                                            selectedShopId={selectedShopId}
                                            onSelectShop={setSelectedShopId}
                                            compact
                                        />
                                    </Suspense>
                                )}
                            </div>
                        </Col>
                    </Row>
                </Container>
            </section>

            {/* Product Discovery Section */}
            <ProductsDiscovery />

            {/* Merchant Onboarding Callout (for guests/customers) */}
            {userData?.role !== 'shop-owner' && userData?.role !== 'admin' && (
                <section className="py-5">
                    <Container>
                        <Card
                            className="border-0 p-4 p-md-5 rounded-4 text-white"
                            style={{ backgroundColor: 'var(--ls-forest)' }}
                        >
                            <Row className="align-items-center g-3">
                                <Col lg={8}>
                                    <h2 className="h3 fw-bold text-white mb-2">Own a local store?</h2>
                                    <p className="mb-0 opacity-75">
                                        Create a seller account to list your storefront, publish inventory, and manage incoming local orders.
                                    </p>
                                </Col>
                                <Col lg={4} className="text-lg-end">
                                    <Button as={Link} to="/signup" variant="light" size="lg">
                                        Register Your Shop <ArrowRight size={17} />
                                    </Button>
                                </Col>
                            </Row>
                        </Card>
                    </Container>
                </section>
            )}
        </div>
    );
};

export default Home;
