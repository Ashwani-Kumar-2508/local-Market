import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Container, Row, Col, Card, Button, Badge, Spinner, Breadcrumb } from 'react-bootstrap';
import { ShoppingCart, MapPin, Tag, Star, ArrowLeft, ShieldCheck, Zap, Info, Heart } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/WishlistContext';
import api from '../services/api';

const ShopDetails = () => {
    const { id } = useParams();
    const [shop, setShop] = useState(null);
    const [products, setProducts] = useState([]);
    const [reviewsData, setReviewsData] = useState({ reviews: [], avgRating: 0, numReviews: 0 });
    const [recommended, setRecommended] = useState([]);
    const [loading, setLoading] = useState(true);
    const { addToCart } = useCart();
    const { userData } = useAuth();
    const { addToWishlist, removeFromWishlist, isInWishlist } = useWishlist();

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                const [shopRes, productsRes, reviewsRes, recommendedRes] = await Promise.all([
                    api.get(`/shops/${id}`),
                    api.get(`/products/shop/${id}`),
                    api.get(`/reviews/shop/${id}`),
                    api.get('/products/recommended')
                ]);
                setShop(shopRes.data);
                setReviewsData(reviewsRes.data);
                setRecommended(recommendedRes.data);

                // If owner is viewing their own shop, show all products. 
                // Otherwise, only show products with stock > 0.
                const isOwner = userData?.role === 'shop-owner' && shopRes.data.owner === userData._id;
                const visibleProducts = isOwner
                    ? productsRes.data
                    : productsRes.data.filter(p => (p.stock || 0) > 0);

                setProducts(visibleProducts);
            } catch (error) {
                console.error('Error fetching shop details', error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [id, userData]);

    if (loading) return (
        <div className="d-flex justify-content-center align-items-center vh-100 bg-white">
            <Spinner animation="border" variant="primary" />
        </div>
    );

    if (!shop) return (
        <Container className="py-5 text-center">
            <div className="py-5 bg-light rounded-4">
                <Info size={48} className="text-muted mb-3" />
                <h1 className="fw-bold">Shop Not Found</h1>
                <p className="text-muted">The shop you're looking for might have been moved or removed.</p>
                <Button as={Link} to="/" variant="primary" className="rounded-pill px-4">Back to Marketplace</Button>
            </div>
        </Container>
    );

    const isOwner = userData?.role === 'shop-owner' && shop.owner === userData._id;

    return (
        <div className="bg-light min-vh-100">
            {/* Minimal Breadcrumb */}
            <div className="bg-white pt-4">
                <Container>
                    <Breadcrumb>
                        <Breadcrumb.Item linkAs={Link} linkProps={{ to: "/" }} className="small">Marketplace</Breadcrumb.Item>
                        <Breadcrumb.Item active className="small">{shop.name}</Breadcrumb.Item>
                    </Breadcrumb>
                </Container>
            </div>

            {/* Shop Header Overlay */}
            <div className="bg-white border-bottom shadow-sm py-5 position-relative overflow-hidden mb-5">
                <div className="position-absolute top-0 start-0 w-100 h-100 opacity-5" style={{ backgroundImage: `url(${shop.image})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(30px)' }}></div>
                <Container className="position-relative">
                    <Row className="align-items-center">
                        <Col md={4} lg={3} className="text-center mb-4 mb-md-0">
                            <div className="p-2 bg-white rounded-4 shadow-lg floating">
                                <img src={shop.image} alt={shop.name} className="img-fluid rounded-3" style={{ maxHeight: '280px', objectFit: 'cover', width: '100%' }} />
                            </div>
                        </Col>
                        <Col md={8} lg={9}>
                            <div className="ps-md-4">
                                <div className="d-flex align-items-center gap-2 mb-2">
                                    <Badge bg="primary" className="px-3 py-2 rounded-pill h6 mb-0">{shop.category}</Badge>
                                    {shop.isVerified && <Badge bg="success" className="px-3 py-2 rounded-pill h6 mb-0 d-flex align-items-center gap-1"><ShieldCheck size={14} /> Verified</Badge>}
                                </div>
                                <h1 className="display-4 fw-bold mb-3">{shop.name}</h1>
                                <p className="text-muted lead mb-4 pe-lg-5">{shop.description}</p>

                                <div className="d-flex flex-wrap gap-4 text-dark fw-medium">
                                    <div className="d-flex align-items-center">
                                        <div className="bg-primary bg-opacity-10 p-2 rounded-circle me-3"><MapPin size={18} className="text-primary" /></div>
                                        <span>{shop.address.street}, {shop.address.city}</span>
                                    </div>
                                    <div className="d-flex align-items-center">
                                        <div className="bg-primary bg-opacity-10 p-2 rounded-circle me-3"><Star size={18} className="text-primary" fill="currentColor" /></div>
                                        <span>{reviewsData.avgRating > 0 ? `${reviewsData.avgRating} Store Rating (${reviewsData.numReviews} Reviews)` : 'No Reviews Yet'}</span>
                                    </div>
                                </div>

                                {isOwner && (
                                    <div className="mt-4">
                                        <Button as={Link} to="/dashboard" variant="primary" className="rounded-pill px-4 shadow-sm border-0 d-flex align-items-center gap-2">
                                            <Zap size={18} /> Manage Your Shop
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </Col>
                    </Row>
                </Container>
            </div>

            <Container className="pb-5">
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <h2 className="fw-bold mb-0">Marketplace Inventory</h2>
                    <div className="text-muted small fw-bold">{products.length} Products Available</div>
                </div>

                <Row>
                    {products.length === 0 ? (
                        <Col className="text-center py-5">
                            <Card className="border-0 bg-white p-5 rounded-4 shadow-sm">
                                <ShoppingCart size={48} className="text-muted mx-auto mb-3 opacity-25" />
                                <h4 className="fw-bold">No products yet</h4>
                                <p className="text-muted">This shop hasn't listed any items for sale yet.</p>
                                {isOwner && <Button as={Link} to="/dashboard" variant="primary" className="rounded-pill px-4">Add Your First Product</Button>}
                            </Card>
                        </Col>
                    ) : (
                        products.map(product => (
                            <Col key={product._id} md={6} lg={4} xl={3} className="mb-4">
                                <Card className="border-0 shadow-sm h-100 overflow-hidden rounded-4 hover-lift bg-white">
                                    <div className="position-relative">
                                        <Card.Img variant="top" src={product.image} style={{ height: '220px', objectFit: 'cover' }} />
                                        {product.stock <= 0 && <div className="position-absolute top-0 start-0 w-100 h-100 bg-white bg-opacity-75 d-flex align-items-center justify-content-center fw-bold text-danger">SOLD OUT</div>}
                                        {userData?.role === 'customer' && (
                                            <Button 
                                                variant="white" 
                                                className="position-absolute top-0 end-0 m-2 p-2 rounded-circle shadow border-0 bg-white"
                                                onClick={() => isInWishlist(product._id) ? removeFromWishlist(product._id) : addToWishlist(product._id)}
                                            >
                                                <Heart size={18} className={isInWishlist(product._id) ? "text-danger" : "text-muted"} fill={isInWishlist(product._id) ? "currentColor" : "none"} />
                                            </Button>
                                        )}
                                    </div>
                                    <Card.Body className="p-4 d-flex flex-column">
                                        <div className="d-flex justify-content-between align-items-start mb-2">
                                            <Badge bg="light" text="primary" className="border px-2 py-1">{product.category}</Badge>
                                            {product.stock > 0 && product.stock <= 5 && <Badge bg="warning" text="dark" className="rounded-pill">Low Stock</Badge>}
                                        </div>
                                        <Card.Title className="fw-bold mb-2 h5">{product.name}</Card.Title>
                                        <Card.Text className="text-muted small flex-grow-1 line-clamp-2">{product.description}</Card.Text>

                                        <div className="d-flex justify-content-between align-items-center mt-3 pt-3 border-top">
                                            <div>
                                                <span className="h4 fw-bold text-primary mb-0">₹{product.price.toFixed(2)}</span>
                                                <p className="text-muted x-small mb-0">Inc. taxes</p>
                                            </div>

                                            {isOwner ? (
                                                <Button
                                                    variant="outline-primary"
                                                    size="sm"
                                                    className="rounded-pill px-3 fw-bold"
                                                    as={Link}
                                                    to={`/dashboard`}
                                                >
                                                    Edit
                                                </Button>
                                            ) : userData?.role === 'admin' ? (
                                                <Badge bg="light" text="muted" className="border rounded-pill px-3 py-2">View Only</Badge>
                                            ) : (
                                                <Button
                                                    variant={product.stock > 0 ? "primary" : "secondary"}
                                                    className={`rounded-circle p-2 d-flex align-items-center justify-content-center shadow-sm ${product.stock > 0 ? 'glow-trigger' : ''}`}
                                                    onClick={() => product.stock > 0 && addToCart(product._id)}
                                                    disabled={product.stock <= 0}
                                                >
                                                    <ShoppingCart size={20} />
                                                </Button>
                                            )}
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))
                    )}
                </Row>
            </Container>

            {/* Recommended Products */}
            {recommended.length > 0 && userData?.role === 'customer' && (
                <Container className="pb-5">
                    <div className="d-flex justify-content-between align-items-center mb-4">
                        <h3 className="fw-bold mb-0">Recommended For You</h3>
                    </div>
                    <Row>
                        {recommended.slice(0, 4).map(product => (
                            <Col key={product._id} md={6} lg={4} xl={3} className="mb-4">
                                <Card className="border-0 shadow-sm h-100 rounded-4 bg-white hover-lift">
                                    <div className="position-relative">
                                        <Card.Img variant="top" src={product.image} style={{ height: '180px', objectFit: 'cover' }} />
                                    </div>
                                    <Card.Body className="p-3 d-flex flex-column">
                                        <Card.Title className="fw-bold mb-1 h6">{product.name}</Card.Title>
                                        <div className="text-muted small mb-3">{product.shop?.name}</div>
                                        <div className="d-flex justify-content-between align-items-center mt-auto">
                                            <span className="fw-bold text-primary">₹{product.price}</span>
                                            <Button size="sm" variant="outline-primary" className="rounded-pill" as={Link} to={`/shop/${product.shop?._id}`}>View Shop</Button>
                                        </div>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                </Container>
            )}

            {/* Reviews Section */}
            <Container className="pb-5">
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <h2 className="fw-bold mb-0">Customer Reviews</h2>
                </div>
                
                {reviewsData.reviews.length === 0 ? (
                    <Card className="border-0 bg-white p-5 rounded-4 shadow-sm text-center">
                        <Star size={48} className="text-muted mx-auto mb-3 opacity-25" />
                        <h4 className="fw-bold">No reviews yet</h4>
                        <p className="text-muted mb-0">Be the first to leave a review after your order is delivered!</p>
                    </Card>
                ) : (
                    <Row>
                        {reviewsData.reviews.map(review => (
                            <Col md={6} lg={4} key={review._id} className="mb-4">
                                <Card className="border-0 shadow-sm rounded-4 h-100 bg-white p-4">
                                    <div className="d-flex justify-content-between align-items-center mb-3">
                                        <h6 className="fw-bold mb-0">{review.user?.name || 'Customer'}</h6>
                                        <div className="d-flex text-warning">
                                            {[...Array(5)].map((_, i) => (
                                                <Star key={i} size={14} fill={i < review.rating ? "currentColor" : "none"} strokeWidth={i < review.rating ? 0 : 2} />
                                            ))}
                                        </div>
                                    </div>
                                    <p className="text-muted small mb-0 font-italic">"{review.comment}"</p>
                                    <div className="mt-3 text-muted" style={{ fontSize: '0.7rem' }}>
                                        {new Date(review.createdAt).toLocaleDateString()}
                                    </div>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                )}
            </Container>

            <style>{`
                .line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
                .x-small { font-size: 0.7rem; }
                .z-index-1 { z-index: 1; }
                .hover-lift { transition: all 0.3s; }
                .hover-lift:hover { transform: translateY(-8px); box-shadow: 0 15px 30px rgba(0,0,0,0.1) !important; }
            `}</style>
        </div>
    );
};

export default ShopDetails;
