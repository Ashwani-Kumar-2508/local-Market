import { useState, useEffect } from 'react';
import { Row, Col, Card, Form, Badge, Button, InputGroup } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Search, Filter, ShoppingCart, Heart } from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/WishlistContext';
import toast from 'react-hot-toast';

const ProductsDiscovery = () => {
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(false);
    
    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [category, setCategory] = useState('All');
    const [minPrice, setMinPrice] = useState('');
    const [maxPrice, setMaxPrice] = useState('');
    
    const { addToCart } = useCart();
    const { userData } = useAuth();
    const { addToWishlist, removeFromWishlist, isInWishlist } = useWishlist();

    const categories = ['All', 'Groceries', 'Electronics', 'Fashion', 'Health', 'Home & Living'];

    const fetchProducts = async () => {
        try {
            setLoading(true);
            let url = `/products/search?search=${searchTerm}`;
            if (category !== 'All') url += `&category=${category}`;
            if (minPrice) url += `&minPrice=${minPrice}`;
            if (maxPrice) url += `&maxPrice=${maxPrice}`;
            
            const { data } = await api.get(url);
            setProducts(data);
        } catch (error) {
            console.error('Failed to search products', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const delayDebounceFn = setTimeout(() => {
            fetchProducts();
        }, 500);
        return () => clearTimeout(delayDebounceFn);
    }, [searchTerm, category, minPrice, maxPrice]);

    return (
        <div className="py-5 bg-light border-top">
            <div className="container">
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <h2 className="fw-bold mb-0">Discover Products</h2>
                    <Badge bg="primary" className="px-3 py-2 rounded-pill h6 mb-0">Advanced Search</Badge>
                </div>

                <Row>
                    {/* Sidebar Filters */}
                    <Col lg={3} className="mb-4">
                        <Card className="border-0 shadow-sm rounded-4 p-4 sticky-top" style={{ top: '100px', zIndex: 1 }}>
                            <div className="d-flex align-items-center gap-2 mb-4 text-primary fw-bold border-bottom pb-3">
                                <Filter size={20} />
                                <h5 className="mb-0">Filter By</h5>
                            </div>
                            
                            <Form.Group className="mb-4">
                                <Form.Label className="small fw-bold text-muted text-uppercase mb-2">Search Name</Form.Label>
                                <InputGroup className="bg-light p-1 rounded-3">
                                    <InputGroup.Text className="bg-transparent border-0"><Search size={16} className="text-muted" /></InputGroup.Text>
                                    <Form.Control
                                        type="text"
                                        placeholder="Keywords..."
                                        className="bg-transparent border-0 shadow-none ps-0"
                                        value={searchTerm}
                                        onChange={e => setSearchTerm(e.target.value)}
                                    />
                                </InputGroup>
                            </Form.Group>

                            <Form.Group className="mb-4">
                                <Form.Label className="small fw-bold text-muted text-uppercase mb-2">Category</Form.Label>
                                <Form.Select 
                                    className="bg-light border-0 py-2 rounded-3 text-muted"
                                    value={category}
                                    onChange={e => setCategory(e.target.value)}
                                >
                                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                                </Form.Select>
                            </Form.Group>

                            <Form.Group className="mb-4">
                                <Form.Label className="small fw-bold text-muted text-uppercase mb-2">Price Range (₹)</Form.Label>
                                <div className="d-flex gap-2">
                                    <Form.Control type="number" placeholder="Min" className="bg-light border-0 py-2 rounded-3 text-center" value={minPrice} onChange={e => setMinPrice(e.target.value)} />
                                    <Form.Control type="number" placeholder="Max" className="bg-light border-0 py-2 rounded-3 text-center" value={maxPrice} onChange={e => setMaxPrice(e.target.value)} />
                                </div>
                            </Form.Group>

                            <Button 
                                variant="outline-primary" 
                                className="w-100 rounded-pill fw-bold bg-opacity-10 py-2"
                                onClick={() => { setSearchTerm(''); setCategory('All'); setMinPrice(''); setMaxPrice(''); }}
                            >
                                Clear Filters
                            </Button>
                        </Card>
                    </Col>

                    {/* Product Grid */}
                    <Col lg={9}>
                        {loading ? (
                            <div className="text-center py-5 text-muted">Loading products...</div>
                        ) : products.length === 0 ? (
                            <Card className="border-0 shadow-sm p-5 text-center rounded-4 section-fade-in bg-white">
                                <Search size={60} className="text-muted mx-auto mb-3 opacity-25" />
                                <h5>No Products Found</h5>
                                <p className="text-muted">Adjust your filters to discover more items.</p>
                            </Card>
                        ) : (
                            <Row>
                                {products.map(product => (
                                    <Col md={6} xl={4} key={product._id} className="mb-4">
                                        <Card className="border-0 shadow-sm h-100 rounded-4 hover-lift bg-white">
                                            <div className="position-relative">
                                                <Card.Img variant="top" src={product.image} style={{ height: '200px', objectFit: 'cover' }} />
                                                {userData?.role === 'customer' && (
                                                    <Button 
                                                        variant="white" 
                                                        className="position-absolute top-0 end-0 m-2 p-2 rounded-circle shadow border-0 bg-white z-index-1"
                                                        onClick={() => isInWishlist(product._id) ? removeFromWishlist(product._id) : addToWishlist(product._id)}
                                                    >
                                                        <Heart size={18} className={isInWishlist(product._id) ? "text-danger" : "text-muted"} fill={isInWishlist(product._id) ? "currentColor" : "none"} />
                                                    </Button>
                                                )}
                                                {product.stock <= 0 && <div className="position-absolute top-0 start-0 w-100 h-100 bg-white bg-opacity-75 d-flex align-items-center justify-content-center fw-bold text-danger z-index-1">SOLD OUT</div>}
                                            </div>
                                            <Card.Body className="p-3 d-flex flex-column">
                                                <div className="d-flex justify-content-between align-items-start mb-2">
                                                    <Badge bg="light" text="primary" className="border px-2">{product.category}</Badge>
                                                </div>
                                                <Card.Title className="fw-bold h6 mb-1 text-truncate">{product.name}</Card.Title>
                                                <div className="text-muted small mb-2 text-truncate">Shop: {product.shop?.name}</div>
                                                <div className="d-flex justify-content-between align-items-center mt-auto pt-2 border-top">
                                                    <span className="fw-bold text-primary h5 mb-0">₹{product.price}</span>
                                                    {userData?.role === 'customer' && product.stock > 0 && (
                                                        <Button 
                                                            variant="primary" 
                                                            size="sm" 
                                                            className="rounded-circle p-2 shadow-sm glow-trigger"
                                                            onClick={() => addToCart(product._id)}
                                                        >
                                                            <ShoppingCart size={16} />
                                                        </Button>
                                                    )}
                                                </div>
                                            </Card.Body>
                                        </Card>
                                    </Col>
                                ))}
                            </Row>
                        )}
                    </Col>
                </Row>
            </div>
            <style>{`
                .hover-lift { transition: transform 0.2s ease, box-shadow 0.2s ease; }
                .hover-lift:hover { transform: translateY(-5px); box-shadow: 0 .5rem 1rem rgba(0,0,0,.15)!important; }
                .z-index-1 { z-index: 1; }
            `}</style>
        </div>
    );
};

export default ProductsDiscovery;
