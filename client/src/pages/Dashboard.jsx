import { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Button, Table, Badge, Spinner, Form, Modal, Dropdown } from 'react-bootstrap';
import { useAuth } from '../context/AuthContext';
import { Plus, Edit, Trash2, ShoppingBag, IndianRupee, Users, Package, Store, TrendingUp, Settings, ChevronRight, MapPin, CheckCircle, Truck, Box, Clock, AlertCircle } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../services/api';
import toast from 'react-hot-toast';

const Dashboard = () => {
    const { userData } = useAuth();
    const [shop, setShop] = useState(null);
    const [products, setProducts] = useState([]);
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [showShopModal, setShowShopModal] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const [imageFiles, setImageFiles] = useState([]);
    const [uploadingImages, setUploadingImages] = useState(false);

    const emptyProduct = { name: '', description: '', price: '', category: '', image: '', images: [], stock: 0 };
    const [productForm, setProductForm] = useState(emptyProduct);

    const [newShop, setNewShop] = useState({
        name: '', description: '', category: '', image: '',
        address: { street: '', city: '', state: '' }
    });

    // --- DATA FETCHING ---
    const fetchProducts = async (shopId) => {
        const { data } = await api.get(`/products/shop/${shopId}`);
        setProducts(data);
    };

    const fetchOrders = async (shopId) => {
        const { data } = await api.get(`/orders/shop/${shopId}`);
        setOrders(data);
    };

    useEffect(() => {
        const fetchDashboardData = async () => {
            if (!userData) return;
            try {
                setLoading(true);
                const { data: shops } = await api.get('/shops');
                const myShop = shops.find(s => (s.owner?._id || s.owner)?.toString() === userData._id?.toString());

                if (myShop) {
                    setShop(myShop);
                    setNewShop({
                        name: myShop.name, description: myShop.description,
                        category: myShop.category, image: myShop.image,
                        address: myShop.address || { street: '', city: '', state: '' }
                    });
                    await Promise.all([fetchProducts(myShop._id), fetchOrders(myShop._id)]);
                }
            } catch (error) {
                console.error('Error fetching dashboard data', error);
            } finally {
                setLoading(false);
            }
        };
        fetchDashboardData();
    }, [userData]);

    // --- PRODUCT ACTIONS ---
    const openAddProduct = () => {
        setEditingProduct(null);
        setProductForm(emptyProduct);
        setImageFiles([]);
        setShowModal(true);
    };

    const openEditProduct = (product) => {
        setEditingProduct(product);
        setProductForm({
            name: product.name, description: product.description,
            price: product.price, category: product.category,
            image: product.image, images: product.images || [], stock: product.stock
        });
        setImageFiles([]);
        setShowModal(true);
    };

    const handleSaveProduct = async (e) => {
        e.preventDefault();
        try {
            setUploadingImages(true);
            let uploadedUrls = productForm.images || [];

            if (imageFiles.length > 0) {
                const formData = new FormData();
                Array.from(imageFiles).forEach(file => {
                    formData.append('images', file);
                });
                
                const uploadRes = await api.post('/upload', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                uploadedUrls = [...uploadedUrls, ...uploadRes.data.urls];
            }

            const completeForm = { 
                ...productForm, 
                images: uploadedUrls, 
                image: uploadedUrls.length > 0 ? uploadedUrls[0] : productForm.image 
            };

            if (editingProduct) {
                await api.put(`/products/${editingProduct._id}`, completeForm);
                toast.success('Product updated!');
            } else {
                await api.post('/products', { ...completeForm, shop: shop._id });
                toast.success('Product added!');
            }
            setShowModal(false);
            setProductForm(emptyProduct);
            setImageFiles([]);
            setEditingProduct(null);
            await fetchProducts(shop._id);
        } catch (error) {
            console.error('Product save failed', error);
            toast.error(error.response?.data?.message || 'Failed to save product');
        } finally {
            setUploadingImages(false);
        }
    };

    const handleDeleteProduct = async (productId) => {
        if (!window.confirm('Are you sure you want to delete this product?')) return;
        try {
            await api.delete(`/products/${productId}`);
            toast.success('Product deleted');
            await fetchProducts(shop._id);
        } catch (error) {
            toast.error('Failed to delete product');
        }
    };

    // --- ORDER ACTIONS ---
    const handleUpdateOrderStatus = async (orderId, newStatus) => {
        try {
            await api.put(`/orders/${orderId}/status`, { status: newStatus });
            toast.success(`Order marked as ${newStatus}`);
            await fetchOrders(shop._id);
        } catch (error) {
            toast.error('Failed to update order status');
        }
    };

    // --- SHOP ACTIONS ---
    const handleRegisterShop = async (e) => {
        e.preventDefault();
        try {
            let res;
            if (shop) {
                res = await api.put(`/shops/${shop._id}`, newShop);
                setShop(res.data);
                toast.success('Shop updated successfully!');
            } else {
                res = await api.post('/shops', newShop);
                setShop(res.data);
                toast.success('Shop registered successfully!');
            }
            setShowShopModal(false);
            setTimeout(() => window.location.reload(), 1500);
        } catch (error) {
            const errorMsg = error.response?.data?.message || error.message || 'Operation failed';
            toast.error(`Error: ${errorMsg}`);
        }
    };

    // --- SHARED MODALS ---
    const shopModal = (
        <Modal show={showShopModal} onHide={() => setShowShopModal(false)} centered size="lg">
            <Modal.Header closeButton className="border-0 pb-0 px-4 pt-4">
                <Modal.Title className="fw-bold h3">{shop ? 'Edit Shop Details' : 'Register Your Shop'}</Modal.Title>
            </Modal.Header>
            <Form onSubmit={handleRegisterShop}>
                <Modal.Body className="p-4">
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Shop Name</Form.Label>
                        <Form.Control type="text" required placeholder="e.g. Green Groceries Hub" className="bg-light border-0 py-3 rounded-3" value={newShop.name} onChange={(e) => setNewShop({ ...newShop, name: e.target.value })} />
                    </Form.Group>
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Description</Form.Label>
                        <Form.Control as="textarea" rows={3} required placeholder="Tell customers about your unique products..." className="bg-light border-0 py-3 rounded-3" value={newShop.description} onChange={(e) => setNewShop({ ...newShop, description: e.target.value })} />
                    </Form.Group>
                    <Row>
                        <Col md={6}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">Category</Form.Label>
                                <Form.Select required className="bg-light border-0 py-3 rounded-3" value={newShop.category} onChange={(e) => setNewShop({ ...newShop, category: e.target.value })}>
                                    <option value="">Select Category</option>
                                    <option value="Groceries">Groceries</option>
                                    <option value="Electronics">Electronics</option>
                                    <option value="Fashion">Fashion</option>
                                    <option value="Health">Health</option>
                                    <option value="Home & Living">Home & Living</option>
                                </Form.Select>
                            </Form.Group>
                        </Col>
                        <Col md={6}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">Shop Image URL</Form.Label>
                                <Form.Control type="url" required placeholder="https://..." className="bg-light border-0 py-3 rounded-3" value={newShop.image} onChange={(e) => setNewShop({ ...newShop, image: e.target.value })} />
                            </Form.Group>
                        </Col>
                    </Row>
                    <h6 className="fw-bold text-muted text-uppercase small mt-3 mb-3">Address Information</h6>
                    <Row className="g-3">
                        <Col md={12}><Form.Control placeholder="Street Address" className="bg-light border-0 py-3 rounded-3" value={newShop.address?.street || ''} onChange={(e) => setNewShop({ ...newShop, address: { ...(newShop.address || {}), street: e.target.value } })} /></Col>
                        <Col md={6}><Form.Control placeholder="City" className="bg-light border-0 py-3 rounded-3" value={newShop.address?.city || ''} onChange={(e) => setNewShop({ ...newShop, address: { ...(newShop.address || {}), city: e.target.value } })} /></Col>
                        <Col md={6}><Form.Control placeholder="State" className="bg-light border-0 py-3 rounded-3" value={newShop.address?.state || ''} onChange={(e) => setNewShop({ ...newShop, address: { ...(newShop.address || {}), state: e.target.value } })} /></Col>
                    </Row>
                </Modal.Body>
                <Modal.Footer className="border-0 p-4 pt-0">
                    <Button variant="light" className="rounded-pill px-4" onClick={() => setShowShopModal(false)}>Cancel</Button>
                    <Button variant="primary" type="submit" className="rounded-pill px-5 py-2 fw-bold">{shop ? 'Save Changes' : 'Complete Registration'}</Button>
                </Modal.Footer>
            </Form>
        </Modal>
    );

    const productModal = (
        <Modal show={showModal} onHide={() => { setShowModal(false); setEditingProduct(null); }} centered size="lg">
            <Modal.Header closeButton className="border-0 px-4 pt-4">
                <Modal.Title className="fw-bold">{editingProduct ? 'Edit Product' : 'Add New Product'}</Modal.Title>
            </Modal.Header>
            <Form onSubmit={handleSaveProduct}>
                <Modal.Body className="px-4 pb-4">
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Product Name</Form.Label>
                        <Form.Control type="text" required placeholder="e.g. Organic Local Apples" className="bg-light border-0 py-3 rounded-3" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} />
                    </Form.Group>
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Description</Form.Label>
                        <Form.Control as="textarea" rows={2} required placeholder="Highlight your product's best features..." className="bg-light border-0 py-3 rounded-3" value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} />
                    </Form.Group>
                    <Row>
                        <Col md={4}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">Price (₹)</Form.Label>
                                <Form.Control type="number" step="0.01" required className="bg-light border-0 py-3 rounded-3" value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} />
                            </Form.Group>
                        </Col>
                        <Col md={4}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">Stock Qty</Form.Label>
                                <Form.Control type="number" required className="bg-light border-0 py-3 rounded-3" value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} />
                            </Form.Group>
                        </Col>
                        <Col md={4}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">Category</Form.Label>
                                <Form.Control type="text" required className="bg-light border-0 py-3 rounded-3" value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value })} />
                            </Form.Group>
                        </Col>
                    </Row>
                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Product Images (Upload)</Form.Label>
                        <Form.Control type="file" multiple accept="image/*" className="bg-light border-0 py-2 rounded-3" onChange={(e) => setImageFiles(e.target.files)} />
                        <Form.Text className="text-muted small">You can select up to 5 images.</Form.Text>
                    </Form.Group>
                    <Form.Group className="mb-0">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Or Main Image URL</Form.Label>
                        <Form.Control type="url" placeholder="https://..." className="bg-light border-0 py-3 rounded-3" value={productForm.image} onChange={(e) => setProductForm({ ...productForm, image: e.target.value })} />
                    </Form.Group>
                </Modal.Body>
                <Modal.Footer className="border-0 px-4 pb-4 pt-0">
                    <Button variant="light" className="rounded-pill px-4" onClick={() => setShowModal(false)} disabled={uploadingImages}>Cancel</Button>
                    <Button variant="primary" type="submit" className="rounded-pill px-5 py-2 fw-bold shadow-lg" disabled={uploadingImages}>
                        {uploadingImages ? <Spinner size="sm" /> : editingProduct ? 'Update Product' : 'Publish Product'}
                    </Button>
                </Modal.Footer>
            </Form>
        </Modal>
    );

    // --- STATUS HELPERS ---
    const statusConfig = {
        placed: { color: 'warning', icon: Clock, next: 'processing', nextLabel: 'Start Processing' },
        processing: { color: 'info', icon: Box, next: 'shipped', nextLabel: 'Mark Shipped' },
        shipped: { color: 'primary', icon: Truck, next: 'delivered', nextLabel: 'Mark Delivered' },
        delivered: { color: 'success', icon: CheckCircle, next: null, nextLabel: null },
        cancelled: { color: 'danger', icon: AlertCircle, next: null, nextLabel: null },
    };

    // --- LOADING ---
    if (loading) return (
        <div className="d-flex justify-content-center align-items-center vh-100 bg-light">
            <div className="text-center">
                <Spinner animation="border" variant="primary" size="lg" className="mb-3" />
                <p className="fw-bold text-muted">Loading your command center...</p>
            </div>
        </div>
    );

    // --- NO SHOP VIEW ---
    if (!shop) {
        return (
            <div className="bg-light min-vh-100 d-flex align-items-center">
                <Container>
                    <Row className="justify-content-center">
                        <Col md={8} lg={6}>
                            <Card className="border-0 shadow-lg rounded-4 overflow-hidden section-fade-in">
                                <div className="bg-primary p-5 text-center text-white">
                                    <Store size={64} className="mb-4 floating" />
                                    <h2 className="fw-bold">Welcome, Partner!</h2>
                                    <p className="opacity-75">Your journey to local success starts here. Register your shop to start selling.</p>
                                </div>
                                <Card.Body className="p-5 text-center">
                                    <h4 className="fw-bold mb-4">No Shop Registered Yet</h4>
                                    <p className="text-muted mb-5">Click the button below to set up your digital storefront in minutes.</p>
                                    <Button variant="primary" size="lg" className="rounded-pill px-5 shadow-sm glow-trigger" onClick={() => setShowShopModal(true)}>
                                        Register My Shop Now
                                    </Button>
                                </Card.Body>
                            </Card>
                        </Col>
                    </Row>
                </Container>
                {shopModal}
            </div>
        );
    }

    // --- MAIN DASHBOARD ---
    const totalSales = orders.filter(o => o.paymentStatus === 'paid').reduce((acc, o) => acc + o.totalAmount, 0);
    const pendingOrders = orders.filter(o => ['placed', 'processing'].includes(o.orderStatus));

    // Prepare chart data (Last 7 days revenue)
    const getChartData = () => {
        const data = [];
        const today = new Date();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(today);
            d.setDate(d.getDate() - i);
            const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            
            // Find orders for this day
            const dayOrders = orders.filter(o => o.paymentStatus === 'paid' && new Date(o.createdAt).toDateString() === d.toDateString());
            const dayRevenue = dayOrders.reduce((sum, o) => sum + o.totalAmount, 0);
            
            data.push({ name: dateStr, Revenue: dayRevenue });
        }
        return data;
    };
    const chartData = getChartData();

    return (
        <div className="bg-light min-vh-100 py-4">
            <Container>
                {/* Dashboard Header */}
                <div className="d-flex flex-wrap justify-content-between align-items-end mb-5 gap-3">
                    <div>
                        <Badge bg="primary" className="mb-2 px-3 py-2 rounded-pill h6">ACTIVE MERCHANT</Badge>
                        <h1 className="fw-bold display-5 mb-1">{shop.name}</h1>
                        <p className="text-secondary mb-0 d-flex align-items-center gap-2">
                            <MapPin size={16} /> {shop.address?.city}, {shop.address?.state}
                            <span className="mx-2 opacity-50">•</span>
                            <Badge bg="light" text="primary" className="border">{shop.category}</Badge>
                        </p>
                    </div>
                    <div className="d-flex gap-2">
                        <Button variant="white" className="rounded-pill shadow-sm px-4 border" onClick={() => setShowShopModal(true)}>
                            <Settings size={18} className="me-2 text-primary" /> Edit Shop
                        </Button>
                        <Button variant="primary" className="rounded-pill shadow-lg px-4 glow-trigger" onClick={openAddProduct}>
                            <Plus size={18} className="me-2" /> Add Product
                        </Button>
                    </div>
                </div>

                {/* Stats Grid */}
                <Row className="mb-5 g-4">
                    <Col md={6} lg={3}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 p-4 hover-lift bg-white">
                            <div className="d-flex justify-content-between align-items-start mb-3">
                                <div className="bg-primary bg-opacity-10 p-3 rounded-4"><IndianRupee size={24} className="text-primary" /></div>
                                <Badge bg="success" className="bg-opacity-10 text-success border border-success border-opacity-25 rounded-pill px-3 py-1">
                                    <TrendingUp size={12} className="me-1" /> Revenue
                                </Badge>
                            </div>
                            <h6 className="text-muted fw-bold mb-1">Total Sales</h6>
                            <h2 className="fw-bold mb-0">₹{totalSales.toLocaleString()}</h2>
                        </Card>
                    </Col>
                    <Col md={6} lg={3}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 p-4 hover-lift bg-white">
                            <div className="bg-success bg-opacity-10 p-3 rounded-4 mb-3 d-inline-block"><ShoppingBag size={24} className="text-success" /></div>
                            <h6 className="text-muted fw-bold mb-1">Total Orders</h6>
                            <h2 className="fw-bold mb-0">{orders.length}</h2>
                        </Card>
                    </Col>
                    <Col md={6} lg={3}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 p-4 hover-lift bg-white">
                            <div className="bg-warning bg-opacity-10 p-3 rounded-4 mb-3 d-inline-block"><Package size={24} className="text-warning" /></div>
                            <h6 className="text-muted fw-bold mb-1">Active Products</h6>
                            <h2 className="fw-bold mb-0">{products.length}</h2>
                        </Card>
                    </Col>
                    <Col md={6} lg={3}>
                        <Card className="border-0 shadow-sm rounded-4 h-100 p-4 hover-lift bg-white">
                            <div className="bg-danger bg-opacity-10 p-3 rounded-4 mb-3 d-inline-block"><AlertCircle size={24} className="text-danger" /></div>
                            <h6 className="text-muted fw-bold mb-1">Pending Action</h6>
                            <h2 className="fw-bold mb-0">{pendingOrders.length}</h2>
                        </Card>
                    </Col>
                </Row>

                {/* Main Content Area */}
                <Row>
                    <Col lg={8} className="mb-4">
                        {/* Analytics Chart */}
                        <Card className="border-0 shadow-sm rounded-4 mb-4 bg-white overflow-hidden">
                            <Card.Header className="bg-white border-0 p-4 pb-0">
                                <h5 className="fw-bold mb-0 text-dark">Revenue Analytics (Last 7 Days)</h5>
                            </Card.Header>
                            <Card.Body className="p-4" style={{ height: '300px' }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 12 }} dy={10} />
                                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 12 }} tickFormatter={(val) => `₹${val}`} dx={-10} />
                                        <Tooltip 
                                            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)' }}
                                            formatter={(value) => [`₹${value.toLocaleString()}`, 'Revenue']}
                                        />
                                        <Line type="monotone" dataKey="Revenue" stroke="#6366f1" strokeWidth={3} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 6, stroke: '#6366f1', strokeWidth: 2, fill: '#fff' }} />
                                    </LineChart>
                                </ResponsiveContainer>
                            </Card.Body>
                        </Card>

                        {/* Orders Management */}
                        <Card className="border-0 shadow-sm rounded-4 overflow-hidden h-100 bg-white">
                            <Card.Header className="bg-white border-0 p-4 d-flex justify-content-between align-items-center">
                                <h5 className="fw-bold mb-0 text-dark">Incoming Orders</h5>
                                <Badge pill bg="light" text="dark" className="border">{orders.length} Total</Badge>
                            </Card.Header>
                            <div className="table-responsive">
                                <Table hover className="align-middle mb-0 text-dark">
                                    <thead className="bg-light">
                                        <tr>
                                            <th className="px-4 py-3 border-0 small text-muted text-uppercase fw-bold">Order</th>
                                            <th className="py-3 border-0 small text-muted text-uppercase fw-bold">Customer</th>
                                            <th className="py-3 border-0 small text-muted text-uppercase fw-bold">Total</th>
                                            <th className="py-3 border-0 small text-muted text-uppercase fw-bold">Status</th>
                                            <th className="py-3 border-0 small text-muted text-uppercase fw-bold">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="border-0">
                                        {orders.length === 0 ? (
                                            <tr>
                                                <td colSpan="5" className="text-center py-5 text-muted">
                                                    <ShoppingBag size={48} className="mb-3 opacity-25" />
                                                    <h5>No orders received yet</h5>
                                                    <p className="small">They'll appear here once customers start buying.</p>
                                                </td>
                                            </tr>
                                        ) : orders.map(order => {
                                            const config = statusConfig[order.orderStatus] || statusConfig.placed;
                                            const StatusIcon = config.icon;
                                            return (
                                                <tr key={order._id} className="border-0">
                                                    <td className="px-4 py-3 border-0">
                                                        <span className="fw-bold small">#{order._id.slice(-6).toUpperCase()}</span>
                                                        <div className="text-muted" style={{ fontSize: '0.65rem' }}>
                                                            {new Date(order.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 border-0 fw-bold">{order.user?.name || 'Guest'}</td>
                                                    <td className="py-3 border-0 fw-bold text-primary">₹{order.totalAmount?.toFixed(2)}</td>
                                                    <td className="py-3 border-0">
                                                        <Badge pill bg={config.color} className="px-3 py-2 d-inline-flex align-items-center gap-1">
                                                            <StatusIcon size={12} /> {order.orderStatus}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-3 border-0">
                                                        {config.next ? (
                                                            <Button
                                                                variant={`outline-${statusConfig[config.next]?.color || 'primary'}`}
                                                                size="sm"
                                                                className="rounded-pill px-3 fw-bold d-flex align-items-center gap-1"
                                                                onClick={() => handleUpdateOrderStatus(order._id, config.next)}
                                                            >
                                                                {(() => { const NextIcon = statusConfig[config.next]?.icon || ChevronRight; return <NextIcon size={14} />; })()}
                                                                {config.nextLabel}
                                                            </Button>
                                                        ) : (
                                                            <span className="text-muted small fw-bold">✓ Complete</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </Table>
                            </div>
                        </Card>
                    </Col>

                    {/* Products Inventory */}
                    <Col lg={4} className="mb-4">
                        <Card className="border-0 shadow-sm rounded-4 h-100 bg-white">
                            <Card.Header className="bg-white border-0 p-4 d-flex justify-content-between align-items-center">
                                <h5 className="fw-bold mb-0 text-dark">Inventory</h5>
                                <Button variant="primary" size="sm" className="rounded-pill px-3" onClick={openAddProduct}>
                                    <Plus size={14} className="me-1" /> Add
                                </Button>
                            </Card.Header>
                            <Card.Body className="p-0">
                                <div className="px-4 pb-4">
                                    {products.length === 0 ? (
                                        <div className="text-center py-5 border rounded-4 border-dashed">
                                            <Package size={32} className="text-muted mb-2" />
                                            <p className="text-muted small mb-2">No products listed</p>
                                            <Button variant="outline-primary" size="sm" className="rounded-pill px-3" onClick={openAddProduct}>
                                                Create First Product
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="d-flex flex-column gap-3">
                                            {products.map(product => (
                                                <div key={product._id} className="d-flex align-items-center p-3 rounded-4 bg-light hover-lift shadow-none">
                                                    <img src={product.image} className="rounded-3 me-3 shadow-sm border" style={{ width: '50px', height: '50px', objectFit: 'cover' }} alt={product.name} />
                                                    <div className="flex-grow-1 overflow-hidden">
                                                        <h6 className="fw-bold mb-1 small text-truncate text-dark">{product.name}</h6>
                                                        <div className="d-flex justify-content-between align-items-center">
                                                            <span className="text-primary fw-bold small">₹{product.price}</span>
                                                            <Badge pill bg={product.stock > 10 ? 'success' : product.stock > 0 ? 'warning' : 'danger'} className="px-2" style={{ fontSize: '0.6rem' }}>
                                                                {product.stock > 0 ? `${product.stock} in stock` : 'Sold Out'}
                                                            </Badge>
                                                        </div>
                                                    </div>
                                                    <div className="d-flex flex-column gap-1 ms-2">
                                                        <Button variant="link" size="sm" className="p-1 text-primary" onClick={() => openEditProduct(product)} title="Edit">
                                                            <Edit size={14} />
                                                        </Button>
                                                        <Button variant="link" size="sm" className="p-1 text-danger" onClick={() => handleDeleteProduct(product._id)} title="Delete">
                                                            <Trash2 size={14} />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </Card.Body>
                        </Card>
                    </Col>
                </Row>
            </Container>

            {productModal}
            {shopModal}

            <style>{`
                .hover-lift { transition: all 0.3s cubic-bezier(0.165, 0.84, 0.44, 1); }
                .hover-lift:hover { transform: translateY(-3px); box-shadow: 0 8px 16px rgba(0,0,0,0.06) !important; }
                .border-dashed { border-style: dashed !important; border-width: 2px !important; }
            `}</style>
        </div>
    );
};

export default Dashboard;
