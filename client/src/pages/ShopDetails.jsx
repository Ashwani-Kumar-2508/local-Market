import { useState, useEffect, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Container, Row, Col, Card, Button, Badge, Spinner, Breadcrumb, Form, InputGroup } from 'react-bootstrap';
import { ShoppingCart, MapPin, Star, ShieldCheck, Zap, Info, Heart, Search, Eye, Clock, Truck } from 'lucide-react';
import { useCart } from '../hooks/useCart';
import { useAuth } from '../hooks/useAuth';
import { useWishlist } from '../hooks/useWishlist';
import api from '../services/api';
import { DEFAULT_PRODUCT_IMAGE, DEFAULT_SHOP_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';
import { isShopOwner } from '../utils/ownership';
import ProductDetailModal from '../components/ProductDetailModal';

const ShopDetails = () => {
    const { id } = useParams();
    const [shop, setShop] = useState(null);
    const [products, setProducts] = useState([]);
    const [reviewsData, setReviewsData] = useState({ reviews: [], avgRating: 0, numReviews: 0 });
    const [recommended, setRecommended] = useState([]);
    const [loading, setLoading] = useState(true);
    const [shopSearch, setShopSearch] = useState('');
    const [shopCategoryFilter, setShopCategoryFilter] = useState('All');
    const [selectedProduct, setSelectedProduct] = useState(null);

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
                    api.get('/products/recommended'),
                ]);
                setShop(shopRes.data);
                setReviewsData(reviewsRes.data);
                setRecommended(recommendedRes.data);

                const ownerViewing = isShopOwner(shopRes.data, userData);
                const visibleProducts = ownerViewing
                    ? productsRes.data
                    : productsRes.data.filter((p) => (p.stock || 0) > 0);

                setProducts(visibleProducts);
            } catch (error) {
                console.error('Error fetching shop details', error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [id, userData]);

    const productCategories = useMemo(() => {
        const cats = Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort();
        return ['All', ...cats];
    }, [products]);

    const filteredProducts = useMemo(() => {
        const q = shopSearch.trim().toLowerCase();
        return products.filter((product) => {
            const matchesText =
                !q ||
                (product.name || '').toLowerCase().includes(q) ||
                (product.description || '').toLowerCase().includes(q);
            const matchesCat = shopCategoryFilter === 'All' || product.category === shopCategoryFilter;
            return matchesText && matchesCat;
        });
    }, [products, shopSearch, shopCategoryFilter]);

    if (loading) {
        return (
            <div className="d-flex justify-content-center align-items-center py-5 my-5">
                <Spinner animation="border" variant="primary" />
            </div>
        );
    }

    if (!shop) {
        return (
            <Container className="py-5">
                <div className="ls-empty-state">
                    <Info size={42} className="mb-3 opacity-50" />
                    <h1 className="h4 fw-bold">Shop Not Found</h1>
                    <p className="text-muted">The shop you are looking for might have been moved or removed.</p>
                    <Button as={Link} to="/" variant="primary">Back to Marketplace</Button>
                </div>
            </Container>
        );
    }

    const isOwner = isShopOwner(shop, userData);
    const isAdmin = userData?.role === 'admin';
    const shopLocationLabel = [shop.address?.street, shop.address?.city, shop.address?.state]
        .filter(Boolean)
        .join(', ');

    return (
        <div style={{ backgroundColor: 'var(--ls-bg)' }}>
            {/* Storefront Header */}
            <div className="bg-white border-bottom py-4 mb-4" style={{ borderColor: 'var(--ls-border)' }}>
                <Container>
                    <Breadcrumb className="small mb-3">
                        <Breadcrumb.Item linkAs={Link} linkProps={{ to: '/' }}>Marketplace</Breadcrumb.Item>
                        <Breadcrumb.Item active>{shop.name}</Breadcrumb.Item>
                    </Breadcrumb>

                    <Row className="align-items-center g-4">
                        <Col md={4} lg={3}>
                            <div className="rounded-3 overflow-hidden border bg-light">
                                <img
                                    src={getSafeImageUrl(shop.image, DEFAULT_SHOP_IMAGE)}
                                    onError={(e) => handleImageError(e, DEFAULT_SHOP_IMAGE)}
                                    alt={shop.name}
                                    className="w-100"
                                    style={{ height: '210px', objectFit: 'cover' }}
                                />
                            </div>
                        </Col>
                        <Col md={8} lg={9}>
                            <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                                <span className="ls-pill ls-pill-neutral">{shop.category}</span>
                                {shop.isVerified && (
                                    <span className="ls-pill ls-pill-verified">
                                        <ShieldCheck size={13} /> Verified Merchant
                                    </span>
                                )}
                            </div>

                            <h1 className="h2 fw-bold mb-2">{shop.name}</h1>
                            <p className="mb-3" style={{ color: 'var(--ls-text-muted)', maxWidth: '700px' }}>
                                {shop.description}
                            </p>

                            <div className="d-flex flex-wrap gap-3 small fw-medium mb-3">
                                {shopLocationLabel && (
                                    <div className="d-flex align-items-center gap-1">
                                        <MapPin size={15} style={{ color: 'var(--ls-forest)' }} />
                                        <span>{shopLocationLabel}</span>
                                    </div>
                                )}
                                <div className="d-flex align-items-center gap-1">
                                    <Star size={15} style={{ color: 'var(--ls-amber)' }} fill="currentColor" />
                                    <span>
                                        {reviewsData.avgRating > 0
                                            ? `${reviewsData.avgRating} (${reviewsData.numReviews} ${reviewsData.numReviews === 1 ? 'review' : 'reviews'})`
                                            : 'No reviews yet'}
                                    </span>
                                </div>
                                <div className="d-flex align-items-center gap-1" style={{ color: 'var(--ls-text-muted)' }}>
                                    <Clock size={15} />
                                    <span>{shop.openingHours ? `Hours: ${shop.openingHours}` : 'Hours not published by merchant'}</span>
                                </div>
                                <div className="d-flex align-items-center gap-1" style={{ color: 'var(--ls-text-muted)' }}>
                                    <Truck size={15} />
                                    <span>
                                        {[
                                            shop.fulfilmentOptions?.delivery !== false ? 'Delivery' : null,
                                            shop.fulfilmentOptions?.pickup !== false ? 'Store Pickup' : null,
                                        ].filter(Boolean).join(' & ') || 'Contact store for fulfilment'}
                                    </span>
                                </div>
                            </div>

                            {isOwner && (
                                <Button as={Link} to="/dashboard" variant="primary" size="sm">
                                    <Zap size={15} /> Manage Your Shop
                                </Button>
                            )}
                        </Col>
                    </Row>
                </Container>
            </div>

            {/* In-Store Product Catalog */}
            <Container className="pb-5">
                <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-3">
                    <div>
                        <h2 className="ls-section-title">Store Catalog</h2>
                        <p className="ls-section-subtitle">
                            {filteredProducts.length} {filteredProducts.length === 1 ? 'product' : 'products'} available
                        </p>
                    </div>

                    {products.length > 0 && (
                        <div className="d-flex flex-wrap gap-2">
                            <InputGroup size="sm" style={{ width: '220px' }}>
                                <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                <Form.Control
                                    type="search"
                                    aria-label="Search within this shop"
                                    placeholder="Search in shop..."
                                    value={shopSearch}
                                    onChange={(e) => setShopSearch(e.target.value)}
                                />
                            </InputGroup>
                            <Form.Select
                                size="sm"
                                aria-label="Filter by product category"
                                style={{ width: 'auto', minWidth: '140px' }}
                                value={shopCategoryFilter}
                                onChange={(e) => setShopCategoryFilter(e.target.value)}
                            >
                                {productCategories.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </Form.Select>
                        </div>
                    )}
                </div>

                {filteredProducts.length === 0 ? (
                    <div className="ls-empty-state mb-5">
                        <ShoppingCart size={38} className="mx-auto mb-3 opacity-50" />
                        <h3 className="h6 fw-bold">
                            {products.length === 0 ? 'No products available yet' : 'No matching items in this shop'}
                        </h3>
                        <p className="small text-muted mb-3">
                            {products.length === 0
                                ? 'This shop has not published in-stock products yet.'
                                : 'Try clearing your in-shop search or category filter.'}
                        </p>
                        {products.length > 0 ? (
                            <Button
                                size="sm"
                                variant="outline-primary"
                                onClick={() => {
                                    setShopSearch('');
                                    setShopCategoryFilter('All');
                                }}
                            >
                                Reset Shop Filters
                            </Button>
                        ) : (
                            isOwner && <Button as={Link} to="/dashboard" size="sm" variant="primary">Add Product</Button>
                        )}
                    </div>
                ) : (
                    <Row className="g-3 mb-5">
                        {filteredProducts.map((product) => {
                            const outOfStock = (product.stock || 0) <= 0;
                            const wishlisted = isInWishlist(product._id);

                            return (
                                <Col key={product._id} md={6} lg={4} xl={3}>
                                    <Card className="ls-card h-100 overflow-hidden">
                                        <div className="position-relative">
                                            <Card.Img
                                                variant="top"
                                                loading="lazy"
                                                src={getSafeImageUrl(product.image, DEFAULT_PRODUCT_IMAGE)}
                                                onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                alt={product.name}
                                                style={{ height: '196px', objectFit: 'cover', cursor: 'pointer' }}
                                                onClick={() => setSelectedProduct({ ...product, shop })}
                                            />
                                            {outOfStock && (
                                                <Badge bg="dark" className="position-absolute bottom-0 start-0 m-2">
                                                    Sold Out
                                                </Badge>
                                            )}
                                            {userData?.role === 'customer' && (
                                                <Button
                                                    variant="light"
                                                    size="sm"
                                                    className="position-absolute top-0 end-0 m-2 p-2 rounded-circle border shadow-sm"
                                                    onClick={() => wishlisted ? removeFromWishlist(product._id) : addToWishlist(product._id)}
                                                    aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
                                                >
                                                    <Heart
                                                        size={16}
                                                        style={{ color: wishlisted ? 'var(--ls-danger)' : 'var(--ls-text-muted)' }}
                                                        fill={wishlisted ? 'currentColor' : 'none'}
                                                    />
                                                </Button>
                                            )}
                                        </div>

                                        <Card.Body className="p-3 d-flex flex-column">
                                            <div className="d-flex justify-content-between align-items-center mb-2">
                                                <span className="ls-pill ls-pill-neutral">{product.category}</span>
                                                {product.stock > 0 && product.stock <= 5 && (
                                                    <span className="ls-pill ls-pill-amber">Low Stock</span>
                                                )}
                                            </div>
                                            <h3 className="h6 fw-bold mb-1">{product.name}</h3>
                                            <p className="small flex-grow-1 ls-line-clamp-2 mb-3" style={{ color: 'var(--ls-text-muted)' }}>
                                                {product.description}
                                            </p>

                                            <div className="d-flex justify-content-between align-items-center pt-2 border-top">
                                                <span className="fw-bold fs-5" style={{ color: 'var(--ls-forest)' }}>
                                                    ₹{Number(product.price || 0).toFixed(2)}
                                                </span>

                                                {isOwner ? (
                                                    <Button as={Link} to="/dashboard" variant="outline-primary" size="sm">
                                                        Edit
                                                    </Button>
                                                ) : isAdmin ? (
                                                    <span className="small text-muted">View Only</span>
                                                ) : (
                                                    <div className="d-flex gap-1">
                                                        <Button
                                                            variant="outline-secondary"
                                                            size="sm"
                                                            onClick={() => setSelectedProduct({ ...product, shop })}
                                                            aria-label={`View details for ${product.name}`}
                                                        >
                                                            <Eye size={15} />
                                                        </Button>
                                                        <Button
                                                            variant="primary"
                                                            size="sm"
                                                            onClick={() => !outOfStock && addToCart(product._id)}
                                                            disabled={outOfStock}
                                                            aria-label={`Add ${product.name} to cart`}
                                                        >
                                                            <ShoppingCart size={15} />
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        </Card.Body>
                                    </Card>
                                </Col>
                            );
                        })}
                    </Row>
                )}

                {/* Recommended Products */}
                {recommended.length > 0 && userData?.role === 'customer' && (
                    <div className="mb-5">
                        <h2 className="ls-section-title mb-3">More Across LocalShop</h2>
                        <Row className="g-3">
                            {recommended.slice(0, 4).map((product) => (
                                <Col key={product._id} md={6} lg={3}>
                                    <Card className="ls-card h-100 overflow-hidden">
                                        <Card.Img
                                            variant="top"
                                            loading="lazy"
                                            src={getSafeImageUrl(product.image, DEFAULT_PRODUCT_IMAGE)}
                                            onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                            alt={product.name}
                                            style={{ height: '160px', objectFit: 'cover' }}
                                        />
                                        <Card.Body className="p-3 d-flex flex-column">
                                            <h3 className="h6 fw-bold mb-1 text-truncate">{product.name}</h3>
                                            <div className="small text-muted mb-3 text-truncate">{product.shop?.name}</div>
                                            <div className="d-flex justify-content-between align-items-center mt-auto">
                                                <span className="fw-bold" style={{ color: 'var(--ls-forest)' }}>₹{product.price}</span>
                                                {product.shop?._id && (
                                                    <Button size="sm" variant="outline-primary" as={Link} to={`/shop/${product.shop._id}`}>
                                                        View Shop
                                                    </Button>
                                                )}
                                            </div>
                                        </Card.Body>
                                    </Card>
                                </Col>
                            ))}
                        </Row>
                    </div>
                )}

                {/* Customer Reviews */}
                <div>
                    <h2 className="ls-section-title mb-3">Customer Reviews</h2>
                    {reviewsData.reviews.length === 0 ? (
                        <div className="ls-empty-state">
                            <Star size={36} className="mx-auto mb-2 opacity-50" />
                            <h3 className="h6 fw-bold">No reviews yet</h3>
                            <p className="small text-muted mb-0">
                                Reviews can be submitted after an order from this shop is delivered.
                            </p>
                        </div>
                    ) : (
                        <Row className="g-3">
                            {reviewsData.reviews.map((review) => (
                                <Col md={6} lg={4} key={review._id}>
                                    <Card className="ls-surface h-100 p-3">
                                        <div className="d-flex justify-content-between align-items-center mb-2">
                                            <h6 className="fw-bold mb-0">{review.user?.name || 'Customer'}</h6>
                                            <div className="d-flex" style={{ color: 'var(--ls-amber)' }}>
                                                {[...Array(5)].map((_, i) => (
                                                    <Star key={i} size={14} fill={i < review.rating ? 'currentColor' : 'none'} />
                                                ))}
                                            </div>
                                        </div>
                                        <p className="small mb-2" style={{ color: 'var(--ls-text-muted)' }}>
                                            “{review.comment}”
                                        </p>
                                        <div className="small text-muted mt-auto">
                                            {new Date(review.createdAt).toLocaleDateString()}
                                        </div>
                                    </Card>
                                </Col>
                            ))}
                        </Row>
                    )}
                </div>
            </Container>

            <ProductDetailModal
                product={selectedProduct}
                show={Boolean(selectedProduct)}
                onHide={() => setSelectedProduct(null)}
                userData={userData}
                onAddToCart={addToCart}
                isWishlisted={selectedProduct ? isInWishlist(selectedProduct._id) : false}
                onToggleWishlist={(pid) => isInWishlist(pid) ? removeFromWishlist(pid) : addToWishlist(pid)}
            />
        </div>
    );
};

export default ShopDetails;
