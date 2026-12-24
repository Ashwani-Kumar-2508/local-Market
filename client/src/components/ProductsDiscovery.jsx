import { useState, useEffect, useMemo } from 'react';
import { Row, Col, Card, Form, Badge, Button, InputGroup, Pagination, Alert } from 'react-bootstrap';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Filter, ShoppingCart, Heart, ArrowUpDown, Eye } from 'lucide-react';
import api from '../services/api';
import { useCart } from '../hooks/useCart';
import { useAuth } from '../hooks/useAuth';
import { useWishlist } from '../hooks/useWishlist';
import { DEFAULT_PRODUCT_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';
import ProductDetailModal from './ProductDetailModal';

const SHOP_CATEGORIES = ['All', 'Groceries', 'Electronics', 'Fashion', 'Health', 'Home & Living'];
const PAGE_SIZE = 6;

const ProductsDiscovery = () => {
    const [searchParams] = useSearchParams();
    const initialSearch = searchParams.get('search') || '';
    const initialShopCat = searchParams.get('shopCategory') || 'All';

    const [products, setProducts] = useState([]);
    const [productCategories, setProductCategories] = useState(['All']);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // Filters (keep product category and shop category separate)
    const [searchTerm, setSearchTerm] = useState(initialSearch);
    const [productCategory, setProductCategory] = useState('All');
    const [shopCategory, setShopCategory] = useState(initialShopCat);
    const [minPrice, setMinPrice] = useState('');
    const [maxPrice, setMaxPrice] = useState('');
    const [sortBy, setSortBy] = useState('default');
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedProduct, setSelectedProduct] = useState(null);

    const { addToCart } = useCart();
    const { userData } = useAuth();
    const { addToWishlist, removeFromWishlist, isInWishlist } = useWishlist();

    useEffect(() => {
        setSearchTerm(searchParams.get('search') || '');
        setShopCategory(searchParams.get('shopCategory') || 'All');
    }, [searchParams]);

    useEffect(() => {
        let cancelled = false;
        const loadCategories = async () => {
            try {
                const { data } = await api.get('/products/categories');
                if (!cancelled && Array.isArray(data)) {
                    setProductCategories(['All', ...data]);
                }
            } catch (err) {
                console.error('Failed to load product categories', err);
            }
        };
        loadCategories();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        const delayDebounceFn = setTimeout(async () => {
            try {
                setLoading(true);
                setError('');
                const params = new URLSearchParams();
                if (searchTerm.trim()) params.set('search', searchTerm.trim());
                if (productCategory !== 'All') params.set('category', productCategory);
                if (shopCategory !== 'All') params.set('shopCategory', shopCategory);
                if (minPrice !== '') params.set('minPrice', minPrice);
                if (maxPrice !== '') params.set('maxPrice', maxPrice);

                const query = params.toString();
                const { data } = await api.get(`/products/search${query ? `?${query}` : ''}`);
                if (!cancelled) {
                    setProducts(Array.isArray(data) ? data : []);
                    setCurrentPage(1);
                }
            } catch (err) {
                console.error('Failed to search products', err);
                if (!cancelled) {
                    setError('Unable to load products right now.');
                    setProducts([]);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        }, 250);

        return () => {
            cancelled = true;
            clearTimeout(delayDebounceFn);
        };
    }, [searchTerm, productCategory, shopCategory, minPrice, maxPrice]);

    const sortedProducts = useMemo(() => {
        const list = [...products];
        if (sortBy === 'price-asc') {
            list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
        } else if (sortBy === 'price-desc') {
            list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
        } else if (sortBy === 'name-asc') {
            list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        }
        return list;
    }, [products, sortBy]);

    const handleClearFilters = () => {
        setSearchTerm('');
        setProductCategory('All');
        setShopCategory('All');
        setMinPrice('');
        setMaxPrice('');
        setSortBy('default');
        setCurrentPage(1);
    };

    const totalPages = Math.max(1, Math.ceil(sortedProducts.length / PAGE_SIZE));
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * PAGE_SIZE;
    const paginatedProducts = sortedProducts.slice(startIdx, startIdx + PAGE_SIZE);
    const isMerchantOrAdmin = userData?.role === 'shop-owner' || userData?.role === 'admin';

    return (
        <section id="products" className="py-5 border-top" style={{ backgroundColor: 'var(--ls-surface-muted)', borderColor: 'var(--ls-border)' }}>
            <div className="container">
                <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-4">
                    <div>
                        <h2 className="ls-section-title">Discover Products</h2>
                        <p className="ls-section-subtitle">
                            {loading
                                ? 'Searching catalog...'
                                : sortedProducts.length === 0
                                    ? '0 products match your filters'
                                    : `Showing ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, sortedProducts.length)} of ${sortedProducts.length} ${sortedProducts.length === 1 ? 'product' : 'products'}`}
                        </p>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                        <label htmlFor="product-sort-select" className="small fw-semibold mb-0 d-flex align-items-center gap-1" style={{ color: 'var(--ls-text-muted)' }}>
                            <ArrowUpDown size={14} /> Sort
                        </label>
                        <Form.Select
                            id="product-sort-select"
                            size="sm"
                            style={{ width: 'auto', minWidth: '175px' }}
                            value={sortBy}
                            onChange={(e) => {
                                setSortBy(e.target.value);
                                setCurrentPage(1);
                            }}
                        >
                            <option value="default">Featured Order</option>
                            <option value="price-asc">Price: Low to High</option>
                            <option value="price-desc">Price: High to Low</option>
                            <option value="name-asc">Name: A to Z</option>
                        </Form.Select>
                        <Badge bg="dark" className="px-3 py-2 rounded-pill">
                            {sortedProducts.length} {sortedProducts.length === 1 ? 'Result' : 'Results'}
                        </Badge>
                    </div>
                </div>

                {error && <Alert variant="danger" className="rounded-3 mb-4">{error}</Alert>}

                <Row>
                    <Col lg={3} className="mb-4">
                        <Card className="ls-surface p-4 sticky-top" style={{ top: '80px', zIndex: 1 }}>
                            <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom fw-bold" style={{ color: 'var(--ls-forest)' }}>
                                <Filter size={18} />
                                <span>Filter Catalog</span>
                            </div>

                            <Form.Group className="mb-3" controlId="filter-product-search">
                                <Form.Label className="small fw-semibold">Search Name</Form.Label>
                                <InputGroup size="sm">
                                    <InputGroup.Text className="bg-white"><Search size={15} /></InputGroup.Text>
                                    <Form.Control
                                        type="search"
                                        placeholder="Keywords..."
                                        value={searchTerm}
                                        onChange={e => setSearchTerm(e.target.value)}
                                    />
                                </InputGroup>
                            </Form.Group>

                            <Form.Group className="mb-3" controlId="filter-product-category">
                                <Form.Label className="small fw-semibold">Product Category</Form.Label>
                                <Form.Select
                                    value={productCategory}
                                    onChange={e => setProductCategory(e.target.value)}
                                >
                                    {productCategories.map(c => <option key={c} value={c}>{c}</option>)}
                                </Form.Select>
                            </Form.Group>

                            <Form.Group className="mb-3" controlId="filter-shop-category">
                                <Form.Label className="small fw-semibold">Shop Category</Form.Label>
                                <Form.Select
                                    value={shopCategory}
                                    onChange={e => setShopCategory(e.target.value)}
                                >
                                    {SHOP_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                </Form.Select>
                            </Form.Group>

                            <Form.Group className="mb-4">
                                <Form.Label className="small fw-semibold">Price Range (₹)</Form.Label>
                                <div className="d-flex gap-2">
                                    <Form.Control
                                        type="number"
                                        min="0"
                                        aria-label="Minimum price"
                                        placeholder="Min"
                                        value={minPrice}
                                        onChange={e => setMinPrice(e.target.value)}
                                    />
                                    <Form.Control
                                        type="number"
                                        min="0"
                                        aria-label="Maximum price"
                                        placeholder="Max"
                                        value={maxPrice}
                                        onChange={e => setMaxPrice(e.target.value)}
                                    />
                                </div>
                            </Form.Group>

                            <Button
                                variant="outline-primary"
                                className="w-100"
                                onClick={handleClearFilters}
                            >
                                Clear Filters
                            </Button>
                        </Card>
                    </Col>

                    <Col lg={9}>
                        {loading ? (
                            <div className="ls-empty-state">Loading products...</div>
                        ) : sortedProducts.length === 0 ? (
                            <div className="ls-empty-state">
                                <Search size={42} className="mx-auto mb-3 opacity-50" />
                                <h3 className="h5 fw-bold">No Products Found</h3>
                                <p className="small mb-3" style={{ color: 'var(--ls-text-muted)' }}>
                                    Adjust your search terms or filters to discover more items.
                                </p>
                                <Button variant="primary" size="sm" onClick={handleClearFilters}>
                                    Reset All Filters
                                </Button>
                            </div>
                        ) : (
                            <>
                                <Row className="g-3">
                                    {paginatedProducts.map(product => {
                                        const outOfStock = (product.stock || 0) <= 0;
                                        const wishlisted = isInWishlist(product._id);
                                        return (
                                            <Col md={6} xl={4} key={product._id}>
                                                <Card className="ls-card h-100 overflow-hidden">
                                                    <div className="position-relative">
                                                        <Card.Img
                                                            variant="top"
                                                            loading="lazy"
                                                            src={getSafeImageUrl(product.image, DEFAULT_PRODUCT_IMAGE)}
                                                            onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                            alt={product.name}
                                                            style={{ height: '196px', objectFit: 'cover', cursor: 'pointer' }}
                                                            onClick={() => setSelectedProduct(product)}
                                                        />
                                                        {userData?.role === 'customer' && (
                                                            <Button
                                                                variant="light"
                                                                size="sm"
                                                                className="position-absolute top-0 end-0 m-2 rounded-circle border shadow-sm p-2"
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
                                                        {outOfStock && (
                                                            <Badge bg="dark" className="position-absolute bottom-0 start-0 m-2">
                                                                Out of Stock
                                                            </Badge>
                                                        )}
                                                    </div>

                                                    <Card.Body className="p-3 d-flex flex-column">
                                                        <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                                                            <span className="ls-pill ls-pill-neutral">{product.category}</span>
                                                            <span className="small fw-medium" style={{ color: outOfStock ? 'var(--ls-danger)' : 'var(--ls-green)' }}>
                                                                {outOfStock ? 'Unavailable' : `${product.stock} in stock`}
                                                            </span>
                                                        </div>

                                                        <h3 className="h6 fw-bold mb-1 text-truncate" title={product.name}>
                                                            {product.name}
                                                        </h3>

                                                        <div className="small mb-3 text-truncate" style={{ color: 'var(--ls-text-muted)' }}>
                                                            {product.shop?._id ? (
                                                                <Link to={`/shop/${product.shop._id}`} className="text-decoration-none fw-medium">
                                                                    {product.shop.name}
                                                                </Link>
                                                            ) : (
                                                                product.shop?.name || 'Local Shop'
                                                            )}
                                                        </div>

                                                        <div className="d-flex justify-content-between align-items-center mt-auto pt-2 border-top">
                                                            <span className="fw-bold fs-5" style={{ color: 'var(--ls-forest)' }}>
                                                                ₹{Number(product.price || 0).toFixed(2)}
                                                            </span>
                                                            <div className="d-flex gap-1">
                                                                <Button
                                                                    variant="outline-secondary"
                                                                    size="sm"
                                                                    onClick={() => setSelectedProduct(product)}
                                                                    aria-label={`View details for ${product.name}`}
                                                                >
                                                                    <Eye size={15} />
                                                                </Button>
                                                                {!isMerchantOrAdmin && (
                                                                    <Button
                                                                        variant="primary"
                                                                        size="sm"
                                                                        disabled={outOfStock}
                                                                        onClick={() => addToCart(product._id)}
                                                                        aria-label={`Add ${product.name} to cart`}
                                                                    >
                                                                        <ShoppingCart size={15} />
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </Card.Body>
                                                </Card>
                                            </Col>
                                        );
                                    })}
                                </Row>

                                {totalPages > 1 && (
                                    <div className="d-flex justify-content-center mt-4">
                                        <Pagination className="mb-0">
                                            <Pagination.Prev
                                                disabled={safePage === 1}
                                                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                            />
                                            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                                                <Pagination.Item
                                                    key={pageNum}
                                                    active={pageNum === safePage}
                                                    onClick={() => setCurrentPage(pageNum)}
                                                >
                                                    {pageNum}
                                                </Pagination.Item>
                                            ))}
                                            <Pagination.Next
                                                disabled={safePage === totalPages}
                                                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                            />
                                        </Pagination>
                                    </div>
                                )}
                            </>
                        )}
                    </Col>
                </Row>
            </div>

            <ProductDetailModal
                product={selectedProduct}
                show={Boolean(selectedProduct)}
                onHide={() => setSelectedProduct(null)}
                userData={userData}
                onAddToCart={addToCart}
                isWishlisted={selectedProduct ? isInWishlist(selectedProduct._id) : false}
                onToggleWishlist={(id) => isInWishlist(id) ? removeFromWishlist(id) : addToWishlist(id)}
            />
        </section>
    );
};

export default ProductsDiscovery;
