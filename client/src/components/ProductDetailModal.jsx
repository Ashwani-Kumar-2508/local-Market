import { useState } from 'react';
import { Modal, Row, Col, Badge, Button, Form } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { ShoppingCart, Heart, Store, PackageCheck, AlertTriangle } from 'lucide-react';
import { DEFAULT_PRODUCT_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';

const ProductDetailModal = ({
    product,
    show,
    onHide,
    userData,
    onAddToCart,
    isWishlisted,
    onToggleWishlist,
}) => {
    const [quantity, setQuantity] = useState(1);
    const [selectedImage, setSelectedImage] = useState('');

    if (!product) return null;

    const stock = Number(product.stock || 0);
    const isOutOfStock = stock <= 0;
    const galleryImages = Array.from(
        new Set([product.image, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean))
    );
    const activeImage = getSafeImageUrl(selectedImage || galleryImages[0], DEFAULT_PRODUCT_IMAGE);
    const isMerchantOrAdmin = userData?.role === 'shop-owner' || userData?.role === 'admin';
    const clampedQty = Math.min(Math.max(1, quantity), Math.max(1, stock));

    const handleClose = () => {
        setQuantity(1);
        setSelectedImage('');
        onHide();
    };

    const handleAdd = async () => {
        if (isOutOfStock || isMerchantOrAdmin) return;
        await onAddToCart(product._id, clampedQty);
        handleClose();
    };

    return (
        <Modal show={show} onHide={handleClose} centered size="lg" animation={false} aria-labelledby="product-detail-title">
            <Modal.Header closeButton className="border-bottom">
                <Modal.Title id="product-detail-title" className="h5 fw-bold mb-0">
                    {product.name}
                </Modal.Title>
            </Modal.Header>
            <Modal.Body className="p-4">
                <Row className="g-4">
                    <Col md={6}>
                        <div className="rounded-3 overflow-hidden border bg-light">
                            <img
                                src={activeImage}
                                onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                alt={product.name}
                                className="w-100"
                                style={{ height: '280px', objectFit: 'cover' }}
                            />
                        </div>
                        {galleryImages.length > 1 && (
                            <div className="d-flex gap-2 mt-2 flex-wrap">
                                {galleryImages.map((imgUrl, idx) => (
                                    <button
                                        key={`${imgUrl}-${idx}`}
                                        type="button"
                                        onClick={() => setSelectedImage(imgUrl)}
                                        className="p-0 border rounded-2 overflow-hidden bg-white"
                                        style={{
                                            width: '56px',
                                            height: '56px',
                                            borderColor: activeImage === imgUrl ? 'var(--ls-green)' : 'var(--ls-border)',
                                        }}
                                        aria-label={`View image ${idx + 1} for ${product.name}`}
                                    >
                                        <img
                                            src={getSafeImageUrl(imgUrl, DEFAULT_PRODUCT_IMAGE)}
                                            onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                            alt=""
                                            className="w-100 h-100"
                                            style={{ objectFit: 'cover' }}
                                        />
                                    </button>
                                ))}
                            </div>
                        )}
                    </Col>

                    <Col md={6} className="d-flex flex-column">
                        <div className="d-flex flex-wrap gap-2 mb-2">
                            <Badge bg="light" text="dark" className="border">{product.category}</Badge>
                            {isOutOfStock ? (
                                <Badge bg="danger" className="d-inline-flex align-items-center gap-1">
                                    <AlertTriangle size={12} /> Out of stock
                                </Badge>
                            ) : (
                                <Badge bg="success" className="d-inline-flex align-items-center gap-1">
                                    <PackageCheck size={12} /> {stock} in stock
                                </Badge>
                            )}
                        </div>

                        <h3 className="h4 fw-bold mb-2">{product.name}</h3>
                        <p className="small mb-3" style={{ color: 'var(--ls-text-muted)' }}>
                            {product.description}
                        </p>

                        {product.shop && (
                            <div className="p-3 rounded-3 mb-3 border" style={{ backgroundColor: 'var(--ls-surface-muted)' }}>
                                <div className="small fw-semibold mb-1 d-flex align-items-center gap-2">
                                    <Store size={15} style={{ color: 'var(--ls-forest)' }} />
                                    <span>Sold by {product.shop.name || 'Local Shop'}</span>
                                </div>
                                {product.shop._id && (
                                    <Link to={`/shop/${product.shop._id}`} onClick={handleClose} className="small fw-semibold text-decoration-none">
                                        Visit shop storefront →
                                    </Link>
                                )}
                            </div>
                        )}

                        <div className="fs-3 fw-bold mb-3" style={{ color: 'var(--ls-forest)' }}>
                            ₹{Number(product.price || 0).toFixed(2)}
                        </div>

                        {!isMerchantOrAdmin ? (
                            <div className="mt-auto">
                                {!isOutOfStock && (
                                    <Form.Group className="mb-3" controlId="product-modal-qty">
                                        <Form.Label className="small fw-semibold">Quantity</Form.Label>
                                        <div className="d-flex align-items-center gap-2" style={{ maxWidth: '170px' }}>
                                            <Button
                                                variant="outline-secondary"
                                                size="sm"
                                                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                                disabled={clampedQty <= 1}
                                                aria-label="Decrease quantity"
                                            >
                                                −
                                            </Button>
                                            <Form.Control
                                                type="number"
                                                min={1}
                                                max={stock}
                                                value={clampedQty}
                                                onChange={(e) => {
                                                    const val = Number(e.target.value);
                                                    if (Number.isFinite(val)) setQuantity(Math.min(Math.max(1, val), stock));
                                                }}
                                                className="text-center"
                                            />
                                            <Button
                                                variant="outline-secondary"
                                                size="sm"
                                                onClick={() => setQuantity((q) => Math.min(stock, q + 1))}
                                                disabled={clampedQty >= stock}
                                                aria-label="Increase quantity"
                                            >
                                                +
                                            </Button>
                                        </div>
                                    </Form.Group>
                                )}

                                <div className="d-flex gap-2">
                                    <Button
                                        variant="primary"
                                        className="flex-grow-1"
                                        disabled={isOutOfStock}
                                        onClick={handleAdd}
                                    >
                                        <ShoppingCart size={17} />
                                        {isOutOfStock ? 'Currently Unavailable' : 'Add to Cart'}
                                    </Button>

                                    {userData?.role === 'customer' && (
                                        <Button
                                            variant={isWishlisted ? 'danger' : 'outline-secondary'}
                                            onClick={() => onToggleWishlist(product._id)}
                                            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                                        >
                                            <Heart size={17} fill={isWishlisted ? 'currentColor' : 'none'} />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <p className="small text-muted mb-0 mt-auto">
                                Customer cart and wishlist actions are disabled while signed in as {userData.role}.
                            </p>
                        )}
                    </Col>
                </Row>
            </Modal.Body>
        </Modal>
    );
};

export default ProductDetailModal;
