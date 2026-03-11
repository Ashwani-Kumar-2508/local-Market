import { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Badge, Form, Button, InputGroup } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Search, MapPin, Store, Star, ArrowRight, Zap, ShoppingBag, Plus } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import ShopMap from '../components/ShopMap';
import ProductsDiscovery from '../components/ProductsDiscovery';

const Home = () => {
    const [shops, setShops] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [location, setLocation] = useState(null);
    const [fetchingLocation, setFetchingLocation] = useState(false);
    const { userData } = useAuth();

    const categories = ['All', 'Groceries', 'Electronics', 'Fashion', 'Health', 'Home & Living'];

    useEffect(() => {
        fetchShops();
    }, [location]);

    const fetchShops = async () => {
        try {
            setLoading(true);
            let url = '/shops';
            if (location) {
                // To avoid hiding manually created shops that default to [0,0] coordinates,
                // we'll keep the radius large or just let the user use the button.
                // The issue was automatic filtering hid all shops from India when coordinates were [0,0].
                url += `?lat=${location.lat}&lng=${location.lng}&radius=10000`; // 10km radius
            }
            const { data } = await api.get(url);
            setShops(data);
        } catch (error) {
            console.error('Error fetching shops', error);
        } finally {
            setLoading(false);
        }
    };

    const handleNearMe = () => {
        if (!navigator.geolocation) {
           return toast.error("Geolocation not supported by your browser");
        }
        setFetchingLocation(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                setFetchingLocation(false);
            },
            (err) => {
                console.error(err);
                setFetchingLocation(false);
                alert("Please enable location access to see shops near you.");
            }
        );
    };

    const filteredShops = shops.filter(shop => {
        const matchesSearch = shop.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            shop.category.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCategory = selectedCategory === 'All' || shop.category === selectedCategory;
        return matchesSearch && matchesCategory;
    });

    // Owner View Section
    if (userData?.role === 'shop-owner') {
        return (
            <div className="bg-light min-vh-100 pb-5">
                {/* Owner Hero */}
                <div className="bg-dark text-white py-5 mb-5 position-relative overflow-hidden">
                    <div className="position-absolute top-0 start-0 w-100 h-100 opacity-25" style={{ background: 'radial-gradient(circle at 50% 50%, #6366f1 0%, transparent 70%)' }}></div>
                    <Container className="position-relative">
                        <Row className="align-items-center">
                            <Col lg={8}>
                                <Badge bg="primary" className="mb-3 px-3 py-2 rounded-pill">OWNER COMMAND CENTER</Badge>
                                <h1 className="display-4 fw-800 mb-3">Elevate Your <span className="text-gradient">Local Business</span></h1>
                                <p className="lead opacity-75 mb-4">Manage orders, track sales, and grow your customer base all from one intuitive hub.</p>
                                <div className="d-flex gap-3">
                                    <Button as={Link} to="/dashboard" variant="primary" size="lg" className="rounded-pill px-4 shadow-lg glow-trigger d-flex align-items-center gap-2">
                                        Open Dashboard <ArrowRight size={18} />
                                    </Button>
                                    <Button as={Link} to="/manage-shop" variant="outline-light" size="lg" className="rounded-pill px-4">
                                        Shop Settings
                                    </Button>
                                </div>
                            </Col>
                            <Col lg={4} className="d-none d-lg-block">
                                <div className="bg-white bg-opacity-10 p-4 rounded-4 backdrop-blur glass border-white border-opacity-10 floating">
                                    <div className="d-flex align-items-center gap-3 mb-4">
                                        <div className="bg-primary p-2 rounded-3"><Zap size={20} /></div>
                                        <h5 className="mb-0 fw-bold">Quick Insights</h5>
                                    </div>
                                    <div className="d-flex justify-content-between mb-2">
                                        <span className="opacity-75">New Orders</span>
                                        <span className="fw-bold">12</span>
                                    </div>
                                    <div className="d-flex justify-content-between">
                                        <span className="opacity-75">Total Revenue</span>
                                        <span className="fw-bold text-success">+₹2,450</span>
                                    </div>
                                </div>
                            </Col>
                        </Row>
                    </Container>
                </div>

                <Container>
                    <div className="d-flex justify-content-between align-items-center mb-4">
                        <h2 className="fw-bold mb-0">Marketplace Preview</h2>
                        <Button variant="link" className="text-primary text-decoration-none fw-bold" onClick={() => window.location.href = '/'}>
                            View as Customer
                        </Button>
                    </div>

                    <Row>
                        {filteredShops.slice(0, 4).map(shop => (
                            <Col key={shop._id} md={6} lg={3} className="mb-4">
                                <Card className="h-100 border-0 shadow-sm rounded-4 overflow-hidden grayscale">
                                    <Card.Img src={shop.image} style={{ height: '160px', objectFit: 'cover' }} />
                                    <Card.Body>
                                        <Card.Title className="fw-bold h6">{shop.name}</Card.Title>
                                        <p className="text-muted small mb-0">{shop.category}</p>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                </Container>
                <style>{`
                    .grayscale { filter: grayscale(0.5); opacity: 0.8; transition: all 0.3s; }
                    .grayscale:hover { filter: grayscale(0); opacity: 1; }
                    .fw-800 { font-weight: 800; }
                `}</style>
            </div>
        );
    }

    // Customer View
    return (
        <div className="bg-white min-vh-100">
            {/* Professional Hero Section */}
            <div className="bg-light py-5 mb-5 border-bottom overflow-hidden position-relative">
                <div className="position-absolute top-0 end-0 p-5 opacity-10 d-none d-lg-block">
                    <ShoppingBag size={400} className="text-primary" style={{ transform: 'rotate(15deg)' }} />
                </div>
                <Container className="position-relative py-lg-5">
                    <Row className="align-items-center">
                        <Col lg={8} className="mb-5 mb-lg-0 section-fade-in py-5">
                            <h1 className="display-2 fw-800 mb-4 ls-title letter-spacing-tight">
                                Marketplace for <br />
                                <span className="text-gradient">Local Excellence</span>
                            </h1>
                            <p className="lead text-secondary mb-5 pe-lg-5 fs-4 opacity-75">
                                Discover and support the heart of your city. Handpicked local shops, delivered with care.
                            </p>

                            <InputGroup className="bg-white p-2 rounded-pill shadow-lg border-0 mb-4 max-w-500">
                                <InputGroup.Text className="bg-transparent border-0 ps-3">
                                    <Search className="text-primary" size={20} />
                                </InputGroup.Text>
                                <Form.Control
                                    placeholder="What are you looking for today?"
                                    className="border-0 shadow-none ps-2"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                                <Button variant="primary" className="rounded-pill px-4 fw-bold">Explore</Button>
                            </InputGroup>

                            <div className="d-flex flex-wrap gap-2 mb-4">
                                <Button 
                                    variant={location ? "success" : "outline-primary"} 
                                    className="rounded-pill px-4 d-flex align-items-center gap-2 border-dashed"
                                    onClick={handleNearMe}
                                    disabled={fetchingLocation}
                                    style={{ borderStyle: location ? 'solid' : 'dashed' }}
                                >
                                    <MapPin size={18} /> {fetchingLocation ? "Locating..." : location ? "Filtered: Within 10km" : "Find Near Me (GPS)"}
                                </Button>
                                {location && (
                                    <Button variant="link" className="text-muted small p-0 ms-2" onClick={() => setLocation(null)}>Clear GPS</Button>
                                )}
                            </div>

                            <div className="d-flex flex-wrap gap-2">
                                {categories.map(cat => (
                                    <Button
                                        key={cat}
                                        variant={selectedCategory === cat ? 'primary' : 'outline-primary'}
                                        size="sm"
                                        className="rounded-pill px-3 border-0 bg-opacity-10"
                                        style={{ backgroundColor: selectedCategory === cat ? '' : 'rgba(99, 102, 241, 0.08)' }}
                                        onClick={() => setSelectedCategory(cat)}
                                    >
                                        {cat}
                                    </Button>
                                ))}
                            </div>
                        </Col>

                        <Col lg={4} className="d-none d-lg-block position-relative">
                            <div className="ps-lg-5">
                                <div className="bg-white p-2 rounded-4 shadow-2xl floating-slow overflow-hidden border">
                                    <img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800" className="img-fluid rounded-3" style={{ height: '350px', width: '100%', objectFit: 'cover' }} />
                                </div>
                            </div>
                        </Col>
                    </Row>
                </Container>
            </div>

            <Container className="pb-5">
                <div className="d-flex justify-content-between align-items-end mb-4">
                    <div>
                        <h2 className="fw-bold mb-1">Featured Shops</h2>
                        <p className="text-muted mb-0">The best rated stores in your area</p>
                    </div>
                    <Button variant="link" className="text-primary text-decoration-none fw-bold d-flex align-items-center gap-2">
                        View All <ArrowRight size={18} />
                    </Button>
                </div>

                <Row>
                    {loading ? (
                        <Col className="text-center py-5">
                            <Zap size={48} className="text-primary floating mb-3" />
                            <p className="fw-bold">Curating your marketplace...</p>
                        </Col>
                    ) : filteredShops.length === 0 ? (
                        <Col className="text-center py-5">
                            <Card className="border-0 bg-light p-5 rounded-4">
                                <Store size={48} className="text-muted mx-auto mb-3" />
                                <h4 className="fw-bold">No shops found</h4>
                                <p className="text-muted">Try adjusting your category or search terms.</p>
                                <Button variant="primary" className="rounded-pill px-4 mx-auto" onClick={() => { setSearchTerm(''); setSelectedCategory('All'); }}>
                                    Reset Filters
                                </Button>
                            </Card>
                        </Col>
                    ) : (
                        filteredShops.map((shop, index) => (
                            <Col key={shop._id} md={6} lg={4} className="mb-4">
                                <Card className="h-100 border-0 shadow-hover shop-card rounded-4 overflow-hidden"
                                    as={Link} to={`/shop/${shop._id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                                    <div className="position-relative">
                                        <Card.Img variant="top" src={shop.image} style={{ height: '220px', objectFit: 'cover' }} />
                                        <Badge bg="white" text="dark" className="position-absolute top-0 end-0 m-3 shadow-sm rounded-pill px-3 py-2 border">
                                            {shop.category}
                                        </Badge>
                                        {shop.isVerified && (
                                            <div className="position-absolute top-0 start-0 m-3 bg-primary text-white p-2 rounded-circle shadow">
                                                <Zap size={16} fill="white" />
                                            </div>
                                        )}
                                    </div>
                                    <Card.Body className="p-4">
                                        <div className="d-flex justify-content-between align-items-middle mb-2">
                                            <h4 className="fw-bold mb-0 text-truncate">{shop.name}</h4>
                                        </div>
                                        <p className="text-muted small mb-3 line-clamp-2">{shop.description}</p>
                                        <div className="pt-3 border-top d-flex justify-content-between align-items-center">
                                            <div className="d-flex align-items-center text-muted small">
                                                <MapPin size={14} className="me-1" /> {shop.address.city}
                                            </div>
                                            <div className="text-primary fw-bold small">Visit Store</div>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))
                    )}
                </Row>
            </Container>

            {/* Shop Map Section */}
            <ShopMap shops={filteredShops} userLocation={location} />

            {/* Products Discovery Section */}
            <ProductsDiscovery />

            {/* CTA Section */}
            <Container className="my-5">
                <Card className="bg-dark text-white p-5 rounded-4 shadow-lg border-0 overflow-hidden position-relative section-fade-in">
                    <div className="position-absolute top-0 end-0 w-50 h-100 opacity-25" style={{ background: 'linear-gradient(to left, #6366f1, transparent)' }}></div>
                    <Row className="align-items-center position-relative">
                        <Col lg={8}>
                            <h2 className="display-5 fw-bold mb-3">Own a local business?</h2>
                            <p className="lead opacity-75 mb-0">Join our network of hundreds of successful local shops and start selling online today.</p>
                        </Col>
                        <Col lg={4} className="text-lg-end mt-4 mt-lg-0">
                            <Button as={Link} to="/signup" variant="primary" size="lg" className="rounded-pill px-5 py-3 glow-trigger fw-bold d-flex align-items-center gap-2 ms-lg-auto">
                                <Plus size={20} /> Register Shop
                            </Button>
                        </Col>
                    </Row>
                </Card>
            </Container>

            <style>{`
                .ls-title { font-size: 4.5rem; line-height: 1.1; font-weight: 800; }
                .letter-spacing-tight { letter-spacing: -2px; }
                .max-w-500 { max-width: 600px; }
                .shadow-2xl { box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25); }
                .floating-slow { animation: floating 6s ease-in-out infinite; }
                @keyframes floating {
                    0% { transform: translateY(0px); }
                    50% { transform: translateY(-20px); }
                    100% { transform: translateY(0px); }
                }
                .shadow-hover { transition: all 0.4s cubic-bezier(0.165, 0.84, 0.44, 1); }
                .shadow-hover:hover { transform: translateY(-8px); box-shadow: 0 30px 60px rgba(0,0,0,0.1) !important; }
                .line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
            `}</style>
        </div>
    );
};

export default Home;
