import { Container, Row, Col, Card, Button } from 'react-bootstrap';
import { useWishlist } from '../context/WishlistContext';
import { useCart } from '../context/CartContext';
import { Heart, ShoppingCart, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

const Wishlist = () => {
    const { wishlist, removeFromWishlist } = useWishlist();
    const { addToCart } = useCart();

    const handleMoveToCart = async (product) => {
        await addToCart(product._id, 1);
        await removeFromWishlist(product._id);
    };

    return (
        <div className="bg-light min-vh-100 py-5">
            <Container>
                <div className="d-flex align-items-center mb-4">
                    <Heart size={32} className="text-danger me-3" fill="currentColor" />
                    <h1 className="fw-bold mb-0">My Wishlist</h1>
                </div>

                {wishlist.length === 0 ? (
                    <Card className="border-0 shadow-sm p-5 text-center rounded-4 section-fade-in bg-white">
                        <Heart size={80} className="text-muted mx-auto mb-4 opacity-50" />
                        <h3 className="fw-bold">Your wishlist is currently empty</h3>
                        <p className="text-muted lead mb-4">Explore our marketplace and add your favorite items here.</p>
                        <Button as={Link} to="/" variant="primary" size="lg" className="rounded-pill px-5">Browse Shops</Button>
                    </Card>
                ) : (
                    <Row>
                        {wishlist.map(item => (
                            <Col md={6} lg={4} xl={3} key={item._id} className="mb-4">
                                <Card className="border-0 shadow-sm h-100 rounded-4 hover-lift">
                                    <div className="position-relative">
                                        <Card.Img variant="top" src={item.product?.image || 'https://via.placeholder.com/300x200'} style={{ height: '200px', objectFit: 'cover' }} />
                                        <Button 
                                            variant="white" 
                                            className="position-absolute top-0 end-0 m-2 p-2 rounded-circle shadow-sm text-danger"
                                            onClick={() => removeFromWishlist(item.product?._id)}
                                        >
                                            <Trash2 size={18} />
                                        </Button>
                                    </div>
                                    <Card.Body className="d-flex flex-column p-4">
                                        <h5 className="fw-bold text-dark">{item.product?.name}</h5>
                                        <div className="text-muted small mb-2 line-clamp-2">{item.product?.description}</div>
                                        <div className="h5 fw-bold text-primary mt-auto pt-3 border-top mb-3">₹{item.product?.price}</div>
                                        <Button 
                                            variant="primary" 
                                            className="w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2"
                                            disabled={(item.product?.stock || 0) <= 0}
                                            onClick={() => handleMoveToCart(item.product)}
                                        >
                                            <ShoppingCart size={16} /> 
                                            {(item.product?.stock || 0) > 0 ? 'Move to Cart' : 'Out of Stock'}
                                        </Button>
                                    </Card.Body>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                )}
            </Container>
            <style>{`
                .line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
                .hover-lift { transition: transform 0.2s ease, box-shadow 0.2s ease; }
                .hover-lift:hover { transform: translateY(-3px); box-shadow: 0 .5rem 1rem rgba(0,0,0,.15)!important; }
            `}</style>
        </div>
    );
};

export default Wishlist;
