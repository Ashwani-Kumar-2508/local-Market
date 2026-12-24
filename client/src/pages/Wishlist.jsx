import { Container, Row, Col, Card, Button } from 'react-bootstrap';
import { useWishlist } from '../hooks/useWishlist';
import { useCart } from '../hooks/useCart';
import { Heart, ShoppingCart, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DEFAULT_PRODUCT_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';

const Wishlist = () => {
    const { wishlist, removeFromWishlist } = useWishlist();
    const { addToCart } = useCart();

    const handleMoveToCart = async (product) => {
        if (!product?._id || (product.stock || 0) <= 0) return;
        await addToCart(product._id, 1);
        await removeFromWishlist(product._id);
    };

    return (
        <div className="py-5" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <div className="d-flex align-items-center gap-2">
                        <Heart size={26} style={{ color: 'var(--ls-danger)' }} fill="currentColor" />
                        <h1 className="h3 fw-bold mb-0">My Wishlist</h1>
                    </div>
                    <span className="ls-pill ls-pill-neutral">{wishlist.length} saved</span>
                </div>

                {wishlist.length === 0 ? (
                    <div className="ls-empty-state">
                        <Heart size={44} className="mx-auto mb-3 opacity-50" />
                        <h2 className="h5 fw-bold">Your wishlist is empty</h2>
                        <p className="small text-muted mb-3">
                            Save items while browsing shops so you can compare and move them to your cart later.
                        </p>
                        <Button as={Link} to="/" variant="primary">Browse Marketplace</Button>
                    </div>
                ) : (
                    <Row className="g-3">
                        {wishlist.map((item) => {
                            const product = item.product;
                            const inStock = (product?.stock || 0) > 0;
                            return (
                                <Col md={6} lg={4} xl={3} key={item._id}>
                                    <Card className="ls-card h-100 overflow-hidden">
                                        <div className="position-relative">
                                            <Card.Img
                                                variant="top"
                                                loading="lazy"
                                                src={getSafeImageUrl(product?.image, DEFAULT_PRODUCT_IMAGE)}
                                                onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                alt={product?.name || 'Saved product'}
                                                style={{ height: '190px', objectFit: 'cover' }}
                                            />
                                            <Button
                                                variant="light"
                                                size="sm"
                                                className="position-absolute top-0 end-0 m-2 rounded-circle border shadow-sm text-danger p-2"
                                                onClick={() => removeFromWishlist(product?._id)}
                                                aria-label={`Remove ${product?.name || 'item'} from wishlist`}
                                            >
                                                <Trash2 size={16} />
                                            </Button>
                                        </div>
                                        <Card.Body className="d-flex flex-column p-3">
                                            <h3 className="h6 fw-bold mb-1">{product?.name}</h3>
                                            <p className="small text-muted mb-3 ls-line-clamp-2">{product?.description}</p>
                                            <div className="d-flex justify-content-between align-items-center mt-auto pt-2 border-top mb-3">
                                                <span className="fw-bold fs-5" style={{ color: 'var(--ls-forest)' }}>
                                                    ₹{Number(product?.price || 0).toFixed(2)}
                                                </span>
                                                <span className="small" style={{ color: inStock ? 'var(--ls-green)' : 'var(--ls-danger)' }}>
                                                    {inStock ? `${product.stock} in stock` : 'Out of stock'}
                                                </span>
                                            </div>
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                className="w-100"
                                                disabled={!inStock}
                                                onClick={() => handleMoveToCart(product)}
                                            >
                                                <ShoppingCart size={15} />
                                                {inStock ? 'Move to Cart' : 'Unavailable'}
                                            </Button>
                                        </Card.Body>
                                    </Card>
                                </Col>
                            );
                        })}
                    </Row>
                )}
            </Container>
        </div>
    );
};

export default Wishlist;
