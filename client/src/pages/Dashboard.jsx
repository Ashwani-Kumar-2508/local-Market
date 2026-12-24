import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import {
    Container, Row, Col, Card, Button, Table, Badge, Spinner, Form, Modal, InputGroup, Nav, Alert, Pagination,
} from 'react-bootstrap';
import { useAuth } from '../hooks/useAuth';
import {
    Plus, Edit, Archive, RotateCcw, ShoppingBag, IndianRupee, Package, Store, Settings,
    ChevronRight, MapPin, CheckCircle, Truck, Box, Clock, AlertCircle, Search, BarChart3, PauseCircle, PlayCircle, Eye,
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../services/api';
import toast from 'react-hot-toast';
import { DEFAULT_PRODUCT_IMAGE, DEFAULT_SHOP_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';

const ShopLocationPicker = lazy(() => import('../components/ShopLocationPicker'));

const EMPTY_SHOP_FORM = {
    name: '',
    description: '',
    category: 'Groceries',
    contactPhone: '',
    contactEmail: '',
    openingHours: '',
    fulfilmentOptions: { pickup: true, delivery: true },
    image: '',
    address: {
        street: '',
        city: '',
        state: '',
        zipCode: '',
        location: { type: 'Point', coordinates: [0, 0] },
    },
};

const EMPTY_PRODUCT_FORM = {
    name: '',
    description: '',
    price: '',
    category: '',
    image: '',
    images: [],
    stock: 0,
    lowStockThreshold: 5,
};

const STATUS_BADGE_MAP = {
    draft: 'secondary',
    pending: 'warning',
    approved: 'success',
    rejected: 'danger',
    suspended: 'dark',
};

const Dashboard = () => {
    const { userData } = useAuth();
    const [activeSection, setActiveSection] = useState('overview');
    const [shops, setShops] = useState([]);
    const [selectedShopId, setSelectedShopId] = useState('');
    const [loading, setLoading] = useState(true);

    // Analytics state
    const [analytics, setAnalytics] = useState(null);
    const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });

    // Inventory state
    const [inventory, setInventory] = useState([]);
    const [invSummary, setInvSummary] = useState(null);
    const [invFilters, setInvFilters] = useState({ search: '', category: 'All', availability: 'all', sort: 'newest', page: 1 });
    const [invMeta, setInvMeta] = useState({ total: 0, totalPages: 1 });

    // Orders state
    const [orders, setOrders] = useState([]);
    const [orderFilters, setOrderFilters] = useState({ search: '', paymentStatus: 'all', orderStatus: 'all', startDate: '', endDate: '' });
    const [inspectOrder, setInspectOrder] = useState(null);

    // Modals
    const [showProductModal, setShowProductModal] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
    const [imageFiles, setImageFiles] = useState([]);
    const [uploadingImages, setUploadingImages] = useState(false);

    const [showShopModal, setShowShopModal] = useState(false);
    const [editingShop, setEditingShop] = useState(null);
    const [shopForm, setShopForm] = useState(EMPTY_SHOP_FORM);
    const [shopImageFiles, setShopImageFiles] = useState([]);
    const [savingShop, setSavingShop] = useState(false);

    const selectedShop = shops.find((s) => s._id === selectedShopId) || shops[0] || null;

    const loadShops = useCallback(async () => {
        if (!userData) return;
        try {
            setLoading(true);
            const { data } = await api.get('/shops/mine');
            const list = Array.isArray(data) ? data : [];
            setShops(list);
            setSelectedShopId((prev) => (prev && list.some((s) => s._id === prev) ? prev : list[0]?._id || ''));
        } catch (error) {
            console.error('Error loading seller shops', error);
            toast.error('Failed to load your shops');
        } finally {
            setLoading(false);
        }
    }, [userData]);

    const loadAnalytics = useCallback(async () => {
        if (shops.length === 0) {
            setAnalytics(null);
            return;
        }
        try {
            const params = {};
            if (selectedShop?._id) params.shopId = selectedShop._id;
            if (dateRange.startDate) params.startDate = dateRange.startDate;
            if (dateRange.endDate) params.endDate = dateRange.endDate;
            const { data } = await api.get('/shops/analytics/summary', { params });
            setAnalytics(data);
        } catch (error) {
            console.error('Error loading analytics', error);
        }
    }, [shops.length, selectedShop?._id, dateRange.startDate, dateRange.endDate]);

    const loadInventory = useCallback(async () => {
        if (!selectedShop?._id) {
            setInventory([]);
            return;
        }
        try {
            const { data } = await api.get('/products/mine', {
                params: {
                    shopId: selectedShop._id,
                    search: invFilters.search,
                    category: invFilters.category,
                    availability: invFilters.availability,
                    sort: invFilters.sort,
                    page: invFilters.page,
                    limit: 8,
                },
            });
            setInventory(data.products || []);
            setInvSummary(data.summary || null);
            setInvMeta({ total: data.total || 0, totalPages: data.totalPages || 1 });
        } catch (error) {
            console.error('Error loading inventory', error);
        }
    }, [selectedShop?._id, invFilters]);

    const loadOrders = useCallback(async () => {
        if (!selectedShop?._id) {
            setOrders([]);
            return;
        }
        try {
            const { data } = await api.get(`/orders/shop/${selectedShop._id}`, {
                params: {
                    search: orderFilters.search,
                    paymentStatus: orderFilters.paymentStatus,
                    orderStatus: orderFilters.orderStatus,
                    startDate: orderFilters.startDate,
                    endDate: orderFilters.endDate,
                },
            });
            setOrders(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error loading shop orders', error);
        }
    }, [selectedShop?._id, orderFilters]);

    useEffect(() => {
        loadShops();
    }, [loadShops]);

    useEffect(() => {
        loadAnalytics();
    }, [loadAnalytics]);

    useEffect(() => {
        loadInventory();
    }, [loadInventory]);

    useEffect(() => {
        loadOrders();
    }, [loadOrders]);

    // --- SHOP ONBOARDING & MANAGEMENT ---
    const openCreateShop = () => {
        setEditingShop(null);
        setShopForm({
            ...EMPTY_SHOP_FORM,
            contactEmail: userData?.email || '',
        });
        setShopImageFiles([]);
        setShowShopModal(true);
    };

    const openEditShop = (shop) => {
        setEditingShop(shop);
        setShopForm({
            name: shop.name || '',
            description: shop.description || '',
            category: shop.category || 'Groceries',
            contactPhone: shop.contactPhone || '',
            contactEmail: shop.contactEmail || '',
            openingHours: shop.openingHours || '',
            fulfilmentOptions: shop.fulfilmentOptions || { pickup: true, delivery: true },
            image: shop.image || '',
            address: {
                street: shop.address?.street || '',
                city: shop.address?.city || '',
                state: shop.address?.state || '',
                zipCode: shop.address?.zipCode || '',
                location: {
                    type: 'Point',
                    coordinates: shop.address?.location?.coordinates || [0, 0],
                },
            },
        });
        setShopImageFiles([]);
        setShowShopModal(true);
    };

    const uploadImagesHelper = async (files) => {
        if (!files || files.length === 0) return [];
        const formData = new FormData();
        Array.from(files).forEach((file) => formData.append('images', file));
        const res = await api.post('/upload', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
        });
        return res.data.urls || [];
    };

    const handleSubmitShop = async (e, { asDraft = false, submitForReview = false } = {}) => {
        if (e) e.preventDefault();
        try {
            setSavingShop(true);
            let imageUrl = shopForm.image;
            if (shopImageFiles.length > 0) {
                const urls = await uploadImagesHelper(shopImageFiles);
                if (urls.length > 0) imageUrl = urls[0];
            }

            const payload = {
                ...shopForm,
                image: imageUrl,
                isDraft: asDraft,
                submitForReview,
            };

            if (editingShop) {
                await api.put(`/shops/${editingShop._id}`, payload);
                toast.success(submitForReview ? 'Shop submitted for approval' : 'Shop updated');
            } else {
                const { data } = await api.post('/shops', payload);
                setSelectedShopId(data._id);
                toast.success(asDraft ? 'Shop draft saved' : 'Shop submitted for admin review');
            }
            setShowShopModal(false);
            await loadShops();
            await loadAnalytics();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Shop save failed');
        } finally {
            setSavingShop(false);
        }
    };

    const handleTogglePause = async (shop) => {
        try {
            await api.put(`/shops/${shop._id}`, { isPaused: !shop.isPaused });
            toast.success(shop.isPaused ? 'Shop storefront resumed' : 'Shop temporarily paused');
            await loadShops();
            await loadAnalytics();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to toggle shop pause state');
        }
    };

    // --- INVENTORY MANAGEMENT ---
    const openAddProduct = () => {
        setEditingProduct(null);
        setProductForm(EMPTY_PRODUCT_FORM);
        setImageFiles([]);
        setShowProductModal(true);
    };

    const openEditProduct = (product) => {
        setEditingProduct(product);
        setProductForm({
            name: product.name,
            description: product.description,
            price: product.price,
            category: product.category,
            image: product.image,
            images: product.images || [],
            stock: product.stock,
            lowStockThreshold: product.lowStockThreshold ?? 5,
        });
        setImageFiles([]);
        setShowProductModal(true);
    };

    const handleSaveProduct = async (e) => {
        e.preventDefault();
        if (!selectedShop?._id) return;
        try {
            setUploadingImages(true);
            let uploadedUrls = productForm.images || [];
            if (imageFiles.length > 0) {
                const urls = await uploadImagesHelper(imageFiles);
                uploadedUrls = [...uploadedUrls, ...urls];
            }

            const payload = {
                ...productForm,
                images: uploadedUrls,
                image: uploadedUrls.length > 0 ? uploadedUrls[0] : productForm.image,
            };

            if (editingProduct) {
                await api.put(`/products/${editingProduct._id}`, payload);
                toast.success('Product updated');
            } else {
                await api.post('/products', { ...payload, shop: selectedShop._id });
                toast.success('Product published');
            }
            setShowProductModal(false);
            await Promise.all([loadInventory(), loadAnalytics()]);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to save product');
        } finally {
            setUploadingImages(false);
        }
    };

    const handleArchiveToggle = async (product) => {
        try {
            if (product.isActive === false) {
                await api.patch(`/products/${product._id}/restore`);
                toast.success('Product restored');
            } else {
                await api.patch(`/products/${product._id}/archive`, { reason: 'Archived by seller' });
                toast.success('Product archived (order history preserved)');
            }
            await Promise.all([loadInventory(), loadAnalytics()]);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Action failed');
        }
    };

    // --- ORDERS ---
    const handleUpdateOrderStatus = async (orderId, nextStatus) => {
        try {
            await api.put(`/orders/${orderId}/status`, { status: nextStatus });
            toast.success(`Order updated to ${nextStatus}`);
            await Promise.all([loadOrders(), loadAnalytics()]);
            if (inspectOrder?._id === orderId) {
                setInspectOrder((prev) => (prev ? { ...prev, orderStatus: nextStatus } : null));
            }
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to update order status');
        }
    };

    const statusConfig = {
        placed: { color: 'warning', icon: Clock, next: 'processing', nextLabel: 'Start Processing' },
        processing: { color: 'info', icon: Box, next: 'shipped', nextLabel: 'Mark Shipped' },
        shipped: { color: 'primary', icon: Truck, next: 'out-for-delivery', nextLabel: 'Out for Delivery' },
        'out-for-delivery': { color: 'primary', icon: MapPin, next: 'delivered', nextLabel: 'Mark Delivered' },
        'cancellation-requested': { color: 'warning', icon: AlertCircle, next: 'cancelled', nextLabel: 'Approve Cancel' },
        delivered: { color: 'success', icon: CheckCircle, next: null, nextLabel: null },
        cancelled: { color: 'danger', icon: AlertCircle, next: null, nextLabel: null },
    };

    if (loading) {
        return (
            <div className="d-flex justify-content-center align-items-center py-5 my-5">
                <Spinner animation="border" variant="primary" />
            </div>
        );
    }

    const summary = analytics?.summary || {};
    const productCategories = ['All', ...Array.from(new Set(inventory.map((p) => p.category).filter(Boolean))).sort()];

    return (
        <div className="py-4" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
                    <div>
                        <span className="ls-pill ls-pill-verified mb-1">Seller Workspace</span>
                        <h1 className="h3 fw-bold mb-0">
                            {selectedShop ? selectedShop.name : 'Seller Onboarding'}
                        </h1>
                    </div>
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        {shops.length > 1 && (
                            <Form.Select
                                size="sm"
                                aria-label="Select shop"
                                style={{ width: 'auto', minWidth: '180px' }}
                                value={selectedShop?._id || ''}
                                onChange={(e) => {
                                    setSelectedShopId(e.target.value);
                                    setInvFilters((f) => ({ ...f, page: 1 }));
                                }}
                            >
                                {shops.map((s) => (
                                    <option key={s._id} value={s._id}>
                                        {s.name} ({s.registrationStatus || 'approved'})
                                    </option>
                                ))}
                            </Form.Select>
                        )}
                        <Button variant="primary" size="sm" onClick={openCreateShop}>
                            <Plus size={15} /> Register Shop
                        </Button>
                    </div>
                </div>

                {selectedShop && selectedShop.registrationStatus !== 'approved' && (
                    <Alert
                        variant={selectedShop.registrationStatus === 'rejected' || selectedShop.registrationStatus === 'suspended' ? 'danger' : 'warning'}
                        className="mb-4 small"
                    >
                        <div className="fw-bold text-uppercase">
                            Shop Status: {selectedShop.registrationStatus}
                        </div>
                        {selectedShop.registrationStatus === 'pending' && 'Your shop is awaiting administrator approval before customers can browse or purchase.'}
                        {selectedShop.registrationStatus === 'draft' && 'This shop is a draft. Complete required details and submit for approval when ready.'}
                        {selectedShop.registrationStatus === 'rejected' && `Rejection reason: ${selectedShop.rejectionReason || 'Not specified'}. Update details and resubmit.`}
                        {selectedShop.registrationStatus === 'suspended' && `Suspension reason: ${selectedShop.suspensionReason || 'Suspended by administrator'}.`}
                    </Alert>
                )}

                <Row className="g-4">
                    {/* Compact Sidebar */}
                    <Col lg={3}>
                        <Card className="ls-surface p-2 sticky-top" style={{ top: '80px', zIndex: 1 }}>
                            <Nav variant="pills" className="flex-column gap-1">
                                {[
                                    { key: 'overview', label: 'Overview & Analytics', icon: BarChart3 },
                                    { key: 'shops', label: `My Shops (${shops.length})`, icon: Store },
                                    { key: 'inventory', label: 'Inventory', icon: Package },
                                    { key: 'orders', label: 'Orders', icon: ShoppingBag },
                                ].map((item) => {
                                    const Icon = item.icon;
                                    const active = activeSection === item.key;
                                    return (
                                        <Nav.Link
                                            key={item.key}
                                            active={active}
                                            onClick={() => setActiveSection(item.key)}
                                            className="d-flex align-items-center gap-2 fw-semibold small"
                                            style={active ? { backgroundColor: 'var(--ls-forest)', color: '#FFFFFF' } : { color: 'var(--ls-text)' }}
                                        >
                                            <Icon size={16} /> {item.label}
                                        </Nav.Link>
                                    );
                                })}
                            </Nav>
                        </Card>
                    </Col>

                    {/* Workspace Content */}
                    <Col lg={9}>
                        {shops.length === 0 ? (
                            <div className="ls-empty-state">
                                <Store size={44} className="mx-auto mb-3 opacity-50" />
                                <h2 className="h5 fw-bold">Register your first shop</h2>
                                <p className="small text-muted mb-3">
                                    Provide your business address, map location, opening hours, and fulfilment options to apply for storefront approval.
                                </p>
                                <Button variant="primary" onClick={openCreateShop}>
                                    <Plus size={16} /> Start Shop Onboarding
                                </Button>
                            </div>
                        ) : activeSection === 'overview' ? (
                            <>
                                <Card className="ls-surface p-3 mb-3">
                                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                        <span className="small fw-semibold">Analytics Date Filter</span>
                                        <div className="d-flex flex-wrap gap-2">
                                            <Form.Control
                                                type="date"
                                                size="sm"
                                                aria-label="Start date"
                                                style={{ width: 'auto' }}
                                                value={dateRange.startDate}
                                                onChange={(e) => setDateRange((d) => ({ ...d, startDate: e.target.value }))}
                                            />
                                            <Form.Control
                                                type="date"
                                                size="sm"
                                                aria-label="End date"
                                                style={{ width: 'auto' }}
                                                value={dateRange.endDate}
                                                onChange={(e) => setDateRange((d) => ({ ...d, endDate: e.target.value }))}
                                            />
                                            {(dateRange.startDate || dateRange.endDate) && (
                                                <Button size="sm" variant="outline-secondary" onClick={() => setDateRange({ startDate: '', endDate: '' })}>
                                                    Reset
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </Card>

                                <Row className="g-3 mb-3">
                                    {[
                                        { label: 'Gross Paid Value', value: `₹${Number(summary.grossPaidOrderValue || 0).toLocaleString()}`, icon: IndianRupee },
                                        { label: 'Net Paid (Excl. Refunded)', value: `₹${Number(summary.netPaidOrderValue || 0).toLocaleString()}`, icon: IndianRupee },
                                        { label: 'Awaiting Fulfilment', value: summary.ordersAwaitingFulfilment ?? 0, icon: Clock },
                                        { label: 'Completed / Cancelled', value: `${summary.completedOrders ?? 0} / ${summary.cancelledOrders ?? 0}`, icon: CheckCircle },
                                        { label: 'Active Products', value: summary.activeProducts ?? 0, icon: Package },
                                        { label: 'Available / Reserved Units', value: `${summary.availableInventory ?? 0} / ${summary.reservedInventory ?? 0}`, icon: Box },
                                        { label: 'Low Stock Products', value: summary.lowStockProducts ?? 0, icon: AlertCircle },
                                        { label: 'Refund Pending Orders', value: summary.refundRequiredOrders ?? 0, icon: AlertCircle },
                                    ].map((card) => {
                                        const Icon = card.icon;
                                        return (
                                            <Col sm={6} xl={3} key={card.label}>
                                                <Card className="ls-surface p-3 h-100">
                                                    <div className="d-flex justify-content-between text-muted small fw-semibold mb-1">
                                                        <span>{card.label}</span>
                                                        <Icon size={15} style={{ color: 'var(--ls-forest)' }} />
                                                    </div>
                                                    <div className="h4 fw-bold mb-0">{card.value}</div>
                                                </Card>
                                            </Col>
                                        );
                                    })}
                                </Row>

                                {analytics?.settlementNote && (
                                    <Alert variant="info" className="small py-2 mb-3">
                                        {analytics.settlementNote}
                                    </Alert>
                                )}

                                <Row className="g-3">
                                    <Col lg={7}>
                                        <Card className="ls-surface h-100">
                                            <Card.Header className="bg-white border-bottom p-3">
                                                <h2 className="h6 fw-bold mb-0">Paid Order Value Trend</h2>
                                            </Card.Header>
                                            <Card.Body className="p-3" style={{ height: '260px' }}>
                                                {!analytics?.salesTrend?.some((p) => p.grossPaidInr > 0) ? (
                                                    <div className="h-100 d-flex flex-column align-items-center justify-content-center text-muted small text-center">
                                                        <BarChart3 size={30} className="mb-2 opacity-50" />
                                                        No paid orders recorded in this period yet.
                                                    </div>
                                                ) : (
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <LineChart data={analytics.salesTrend}>
                                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E5DC" />
                                                            <XAxis dataKey="name" tick={{ fill: '#526058', fontSize: 12 }} />
                                                            <YAxis tick={{ fill: '#526058', fontSize: 12 }} tickFormatter={(v) => `₹${v}`} />
                                                            <Tooltip formatter={(val) => [`₹${Number(val).toLocaleString()}`, 'Paid Value']} />
                                                            <Line type="monotone" dataKey="grossPaidInr" stroke="#14532D" strokeWidth={2.5} dot={{ r: 3.5 }} />
                                                        </LineChart>
                                                    </ResponsiveContainer>
                                                )}
                                            </Card.Body>
                                        </Card>
                                    </Col>

                                    <Col lg={5}>
                                        <Card className="ls-surface h-100">
                                            <Card.Header className="bg-white border-bottom p-3">
                                                <h2 className="h6 fw-bold mb-0">Best-Selling Products</h2>
                                            </Card.Header>
                                            <Card.Body className="p-0">
                                                {!analytics?.bestSellingProducts?.length ? (
                                                    <div className="p-4 text-center text-muted small">
                                                        No completed product sales yet.
                                                    </div>
                                                ) : (
                                                    <Table hover className="mb-0 align-middle small">
                                                        <thead className="bg-light">
                                                            <tr>
                                                                <th className="px-3 py-2 border-0">Product</th>
                                                                <th className="py-2 border-0 text-end">Units</th>
                                                                <th className="px-3 py-2 border-0 text-end">Gross</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {analytics.bestSellingProducts.map((p) => (
                                                                <tr key={p.productId}>
                                                                    <td className="px-3 fw-semibold">{p.name}</td>
                                                                    <td className="text-end">{p.unitsSold}</td>
                                                                    <td className="px-3 text-end fw-bold">₹{Number(p.grossOrderValue).toFixed(2)}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </Table>
                                                )}
                                            </Card.Body>
                                        </Card>
                                    </Col>
                                </Row>
                            </>
                        ) : activeSection === 'shops' ? (
                            <Row className="g-3">
                                {shops.map((shop) => {
                                    const status = shop.registrationStatus || 'approved';
                                    return (
                                        <Col md={6} key={shop._id}>
                                            <Card className="ls-surface h-100 overflow-hidden">
                                                <Card.Img
                                                    variant="top"
                                                    src={getSafeImageUrl(shop.image, DEFAULT_SHOP_IMAGE)}
                                                    onError={(e) => handleImageError(e, DEFAULT_SHOP_IMAGE)}
                                                    alt={shop.name}
                                                    style={{ height: '150px', objectFit: 'cover' }}
                                                />
                                                <Card.Body className="p-3 d-flex flex-column">
                                                    <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                                                        <div>
                                                            <h3 className="h6 fw-bold mb-0">{shop.name}</h3>
                                                            <span className="small text-muted">{shop.category}</span>
                                                        </div>
                                                        <div className="d-flex gap-1">
                                                            <Badge bg={STATUS_BADGE_MAP[status] || 'secondary'}>
                                                                {status.toUpperCase()}
                                                            </Badge>
                                                            {shop.isPaused && <Badge bg="warning" text="dark">PAUSED</Badge>}
                                                        </div>
                                                    </div>

                                                    <p className="small text-muted mb-2 ls-line-clamp-2">{shop.description}</p>
                                                    <div className="small text-muted mb-2">
                                                        <div><MapPin size={13} /> {[shop.address?.street, shop.address?.city, shop.address?.state, shop.address?.zipCode].filter(Boolean).join(', ')}</div>
                                                        {shop.openingHours && <div><Clock size={13} /> {shop.openingHours}</div>}
                                                    </div>

                                                    {(shop.rejectionReason || shop.suspensionReason) && (
                                                        <Alert variant="danger" className="small py-2 mb-2">
                                                            {shop.rejectionReason || shop.suspensionReason}
                                                        </Alert>
                                                    )}

                                                    <div className="d-flex flex-wrap gap-2 mt-auto pt-2 border-top">
                                                        <Button size="sm" variant="outline-primary" onClick={() => openEditShop(shop)}>
                                                            <Settings size={14} /> Edit Details
                                                        </Button>
                                                        {status === 'approved' && (
                                                            <Button size="sm" variant={shop.isPaused ? 'success' : 'outline-warning'} onClick={() => handleTogglePause(shop)}>
                                                                {shop.isPaused ? <><PlayCircle size={14} /> Resume</> : <><PauseCircle size={14} /> Pause</>}
                                                            </Button>
                                                        )}
                                                    </div>
                                                </Card.Body>
                                            </Card>
                                        </Col>
                                    );
                                })}
                            </Row>
                        ) : activeSection === 'inventory' ? (
                            <>
                                {invSummary && (
                                    <Row className="g-2 mb-3">
                                        {[
                                            { label: 'Active', val: invSummary.activeProducts },
                                            { label: 'Available Stock', val: invSummary.totalAvailableStock },
                                            { label: 'Reserved Stock', val: invSummary.totalReservedStock },
                                            { label: 'Low / Out', val: `${invSummary.lowStockCount} / ${invSummary.outOfStockCount}` },
                                        ].map((s) => (
                                            <Col xs={6} md={3} key={s.label}>
                                                <Card className="ls-surface p-2 text-center">
                                                    <div className="small text-muted">{s.label}</div>
                                                    <div className="fw-bold">{s.val}</div>
                                                </Card>
                                            </Col>
                                        ))}
                                    </Row>
                                )}

                                <Card className="ls-surface overflow-hidden">
                                    <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                                        <div className="d-flex flex-wrap gap-2 align-items-center">
                                            <InputGroup size="sm" style={{ width: '200px' }}>
                                                <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                                <Form.Control
                                                    type="search"
                                                    aria-label="Search inventory"
                                                    placeholder="Search products..."
                                                    value={invFilters.search}
                                                    onChange={(e) => setInvFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
                                                />
                                            </InputGroup>
                                            <Form.Select
                                                size="sm"
                                                aria-label="Filter by availability"
                                                style={{ width: 'auto' }}
                                                value={invFilters.availability}
                                                onChange={(e) => setInvFilters((f) => ({ ...f, availability: e.target.value, page: 1 }))}
                                            >
                                                <option value="all">All Statuses</option>
                                                <option value="active">Active</option>
                                                <option value="in-stock">In Stock</option>
                                                <option value="low-stock">Low Stock</option>
                                                <option value="out-of-stock">Out of Stock</option>
                                                <option value="archived">Archived</option>
                                            </Form.Select>
                                            <Form.Select
                                                size="sm"
                                                aria-label="Filter by category"
                                                style={{ width: 'auto' }}
                                                value={invFilters.category}
                                                onChange={(e) => setInvFilters((f) => ({ ...f, category: e.target.value, page: 1 }))}
                                            >
                                                {productCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                                            </Form.Select>
                                            <Form.Select
                                                size="sm"
                                                aria-label="Sort inventory"
                                                style={{ width: 'auto' }}
                                                value={invFilters.sort}
                                                onChange={(e) => setInvFilters((f) => ({ ...f, sort: e.target.value, page: 1 }))}
                                            >
                                                <option value="newest">Newest</option>
                                                <option value="price-asc">Price Low→High</option>
                                                <option value="price-desc">Price High→Low</option>
                                                <option value="stock-asc">Lowest Stock</option>
                                                <option value="name-asc">Name A→Z</option>
                                            </Form.Select>
                                        </div>
                                        <Button variant="primary" size="sm" onClick={openAddProduct}>
                                            <Plus size={14} /> Add Product
                                        </Button>
                                    </Card.Header>

                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0 small">
                                            <thead className="bg-light">
                                                <tr>
                                                    <th className="px-3 py-2 border-0">Product</th>
                                                    <th className="py-2 border-0">Price</th>
                                                    <th className="py-2 border-0">Available</th>
                                                    <th className="py-2 border-0">Reserved</th>
                                                    <th className="py-2 border-0">Fulfilled</th>
                                                    <th className="py-2 border-0">Status</th>
                                                    <th className="px-3 py-2 border-0 text-end">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {inventory.length === 0 ? (
                                                    <tr>
                                                        <td colSpan="7" className="text-center py-4 text-muted">
                                                            No inventory items match the selected filters.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    inventory.map((product) => {
                                                        const isArchived = product.isActive === false;
                                                        const avail = Number(product.availableStock ?? product.stock ?? 0);
                                                        const threshold = Number(product.lowStockThreshold ?? 5);
                                                        return (
                                                            <tr key={product._id}>
                                                                <td className="px-3">
                                                                    <div className="d-flex align-items-center gap-2">
                                                                        <img
                                                                            src={getSafeImageUrl(product.image, DEFAULT_PRODUCT_IMAGE)}
                                                                            onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                                            alt={product.name}
                                                                            className="rounded border"
                                                                            style={{ width: '40px', height: '40px', objectFit: 'cover' }}
                                                                        />
                                                                        <div>
                                                                            <div className="fw-bold">{product.name}</div>
                                                                            <div className="text-muted">{product.category}</div>
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                                <td className="fw-semibold">₹{Number(product.price).toFixed(2)}</td>
                                                                <td className="fw-bold">{avail}</td>
                                                                <td>{product.reservedStock || 0}</td>
                                                                <td>{product.fulfilledUnits || 0}</td>
                                                                <td>
                                                                    {isArchived ? (
                                                                        <Badge bg="secondary">Archived</Badge>
                                                                    ) : avail <= 0 ? (
                                                                        <Badge bg="danger">Out of Stock</Badge>
                                                                    ) : avail <= threshold ? (
                                                                        <Badge bg="warning" text="dark">Low Stock</Badge>
                                                                    ) : (
                                                                        <Badge bg="success">In Stock</Badge>
                                                                    )}
                                                                </td>
                                                                <td className="px-3 text-end">
                                                                    <div className="d-inline-flex gap-1">
                                                                        <Button size="sm" variant="outline-primary" onClick={() => openEditProduct(product)} aria-label={`Edit ${product.name}`}>
                                                                            <Edit size={13} />
                                                                        </Button>
                                                                        <Button
                                                                            size="sm"
                                                                            variant={isArchived ? 'outline-success' : 'outline-secondary'}
                                                                            onClick={() => handleArchiveToggle(product)}
                                                                            aria-label={isArchived ? `Restore ${product.name}` : `Archive ${product.name}`}
                                                                        >
                                                                            {isArchived ? <RotateCcw size={13} /> : <Archive size={13} />}
                                                                        </Button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })
                                                )}
                                            </tbody>
                                        </Table>
                                    </div>

                                    {invMeta.totalPages > 1 && (
                                        <div className="p-3 border-top d-flex justify-content-between align-items-center">
                                            <span className="small text-muted">{invMeta.total} total products</span>
                                            <Pagination size="sm" className="mb-0">
                                                {Array.from({ length: invMeta.totalPages }, (_, i) => i + 1).map((p) => (
                                                    <Pagination.Item
                                                        key={p}
                                                        active={p === invFilters.page}
                                                        onClick={() => setInvFilters((f) => ({ ...f, page: p }))}
                                                    >
                                                        {p}
                                                    </Pagination.Item>
                                                ))}
                                            </Pagination>
                                        </div>
                                    )}
                                </Card>
                            </>
                        ) : (
                            /* ORDERS WORKSPACE */
                            <Card className="ls-surface overflow-hidden">
                                <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap gap-2 justify-content-between align-items-center">
                                    <div className="d-flex flex-wrap gap-2">
                                        <InputGroup size="sm" style={{ width: '190px' }}>
                                            <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                            <Form.Control
                                                type="search"
                                                aria-label="Search orders by reference"
                                                placeholder="Checkout ref or ID..."
                                                value={orderFilters.search}
                                                onChange={(e) => setOrderFilters((f) => ({ ...f, search: e.target.value }))}
                                            />
                                        </InputGroup>
                                        <Form.Select
                                            size="sm"
                                            aria-label="Filter by payment status"
                                            style={{ width: 'auto' }}
                                            value={orderFilters.paymentStatus}
                                            onChange={(e) => setOrderFilters((f) => ({ ...f, paymentStatus: e.target.value }))}
                                        >
                                            <option value="all">All Payments</option>
                                            <option value="paid">Paid</option>
                                            <option value="pending">Pending</option>
                                            <option value="refund_pending">Refund Pending</option>
                                            <option value="refunded">Refunded</option>
                                            <option value="cancelled">Cancelled</option>
                                        </Form.Select>
                                        <Form.Select
                                            size="sm"
                                            aria-label="Filter by fulfilment status"
                                            style={{ width: 'auto' }}
                                            value={orderFilters.orderStatus}
                                            onChange={(e) => setOrderFilters((f) => ({ ...f, orderStatus: e.target.value }))}
                                        >
                                            <option value="all">All Fulfilment</option>
                                            <option value="placed">Placed</option>
                                            <option value="processing">Processing</option>
                                            <option value="shipped">Shipped</option>
                                            <option value="out-for-delivery">Out for Delivery</option>
                                            <option value="delivered">Delivered</option>
                                            <option value="cancellation-requested">Cancel Requested</option>
                                            <option value="cancelled">Cancelled</option>
                                        </Form.Select>
                                        <Form.Control
                                            type="date"
                                            size="sm"
                                            aria-label="Order start date"
                                            style={{ width: 'auto' }}
                                            value={orderFilters.startDate}
                                            onChange={(e) => setOrderFilters((f) => ({ ...f, startDate: e.target.value }))}
                                        />
                                        <Form.Control
                                            type="date"
                                            size="sm"
                                            aria-label="Order end date"
                                            style={{ width: 'auto' }}
                                            value={orderFilters.endDate}
                                            onChange={(e) => setOrderFilters((f) => ({ ...f, endDate: e.target.value }))}
                                        />
                                    </div>
                                </Card.Header>

                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 small">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-3 py-2 border-0">Order / Checkout</th>
                                                <th className="py-2 border-0">Customer</th>
                                                <th className="py-2 border-0">Total</th>
                                                <th className="py-2 border-0">Payment</th>
                                                <th className="py-2 border-0">Fulfilment</th>
                                                <th className="px-3 py-2 border-0 text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {orders.length === 0 ? (
                                                <tr>
                                                    <td colSpan="6" className="text-center py-4 text-muted">
                                                        No orders match the current filters.
                                                    </td>
                                                </tr>
                                            ) : (
                                                orders.map((order) => {
                                                    const config = statusConfig[order.orderStatus] || statusConfig.placed;
                                                    const StatusIcon = config.icon;
                                                    const canAdvance = config.next && (order.paymentStatus === 'paid' || config.next === 'cancelled');
                                                    return (
                                                        <tr key={order._id}>
                                                            <td className="px-3">
                                                                <div className="fw-bold">#{order._id.slice(-6).toUpperCase()}</div>
                                                                {order.checkoutReference && <div className="text-muted">{order.checkoutReference}</div>}
                                                            </td>
                                                            <td>{order.user?.name || 'Customer'}</td>
                                                            <td className="fw-bold">₹{Number(order.totalAmount || 0).toFixed(2)}</td>
                                                            <td>
                                                                <Badge bg={order.paymentStatus === 'paid' ? 'success' : order.paymentStatus === 'refund_pending' ? 'warning' : 'secondary'}>
                                                                    {order.paymentStatus}
                                                                </Badge>
                                                            </td>
                                                            <td>
                                                                <Badge bg={config.color} className="d-inline-flex align-items-center gap-1">
                                                                    <StatusIcon size={12} /> {order.orderStatus}
                                                                </Badge>
                                                            </td>
                                                            <td className="px-3 text-end">
                                                                <div className="d-inline-flex gap-1">
                                                                    <Button size="sm" variant="outline-secondary" onClick={() => setInspectOrder(order)} aria-label={`Inspect order ${order._id}`}>
                                                                        <Eye size={13} />
                                                                    </Button>
                                                                    {canAdvance && (
                                                                        <Button size="sm" variant="outline-primary" onClick={() => handleUpdateOrderStatus(order._id, config.next)}>
                                                                            <ChevronRight size={13} /> {config.nextLabel}
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </Table>
                                </div>
                            </Card>
                        )}
                    </Col>
                </Row>
            </Container>

            {/* SHOP ONBOARDING / EDIT MODAL */}
            <Modal show={showShopModal} onHide={() => setShowShopModal(false)} centered size="lg" animation={false}>
                <Modal.Header closeButton>
                    <Modal.Title className="h5 fw-bold">
                        {editingShop ? `Manage ${editingShop.name}` : 'Register Your Local Shop'}
                    </Modal.Title>
                </Modal.Header>
                <Form onSubmit={(e) => handleSubmitShop(e, { submitForReview: true })}>
                    <Modal.Body className="p-4">
                        <Row className="g-3 mb-3">
                            <Col md={7}>
                                <Form.Group controlId="shopFormName">
                                    <Form.Label className="small fw-semibold">Shop Name</Form.Label>
                                    <Form.Control required value={shopForm.name} onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={5}>
                                <Form.Group controlId="shopFormCat">
                                    <Form.Label className="small fw-semibold">Category</Form.Label>
                                    <Form.Select value={shopForm.category} onChange={(e) => setShopForm({ ...shopForm, category: e.target.value })}>
                                        <option value="Groceries">Groceries</option>
                                        <option value="Electronics">Electronics</option>
                                        <option value="Fashion">Fashion</option>
                                        <option value="Health">Health</option>
                                        <option value="Home & Living">Home &amp; Living</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        <Form.Group className="mb-3" controlId="shopFormDesc">
                            <Form.Label className="small fw-semibold">Business Description</Form.Label>
                            <Form.Control as="textarea" rows={2} required value={shopForm.description} onChange={(e) => setShopForm({ ...shopForm, description: e.target.value })} />
                        </Form.Group>

                        <Row className="g-3 mb-3">
                            <Col md={4}>
                                <Form.Group controlId="shopFormPhone">
                                    <Form.Label className="small fw-semibold">Owner Contact Phone</Form.Label>
                                    <Form.Control value={shopForm.contactPhone} onChange={(e) => setShopForm({ ...shopForm, contactPhone: e.target.value })} placeholder="+91-..." />
                                </Form.Group>
                            </Col>
                            <Col md={4}>
                                <Form.Group controlId="shopFormEmail">
                                    <Form.Label className="small fw-semibold">Business Email</Form.Label>
                                    <Form.Control type="email" value={shopForm.contactEmail} onChange={(e) => setShopForm({ ...shopForm, contactEmail: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={4}>
                                <Form.Group controlId="shopFormHours">
                                    <Form.Label className="small fw-semibold">Opening Hours</Form.Label>
                                    <Form.Control value={shopForm.openingHours} onChange={(e) => setShopForm({ ...shopForm, openingHours: e.target.value })} placeholder="Mon–Sat 09:00–21:00" />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row className="g-2 mb-3">
                            <Col md={12}>
                                <Form.Control
                                    aria-label="Street Address"
                                    placeholder="Street address"
                                    value={shopForm.address?.street || ''}
                                    onChange={(e) => setShopForm({ ...shopForm, address: { ...shopForm.address, street: e.target.value } })}
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Control
                                    aria-label="City"
                                    placeholder="City"
                                    value={shopForm.address?.city || ''}
                                    onChange={(e) => setShopForm({ ...shopForm, address: { ...shopForm.address, city: e.target.value } })}
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Control
                                    aria-label="State"
                                    placeholder="State"
                                    value={shopForm.address?.state || ''}
                                    onChange={(e) => setShopForm({ ...shopForm, address: { ...shopForm.address, state: e.target.value } })}
                                />
                            </Col>
                            <Col md={4}>
                                <Form.Control
                                    aria-label="Postal Code"
                                    placeholder="Postal Code"
                                    value={shopForm.address?.zipCode || ''}
                                    onChange={(e) => setShopForm({ ...shopForm, address: { ...shopForm.address, zipCode: e.target.value } })}
                                />
                            </Col>
                        </Row>

                        <div className="d-flex flex-wrap gap-3 mb-3">
                            <Form.Check
                                type="checkbox"
                                id="fulfilPickup"
                                label="Offer Store Pickup"
                                checked={shopForm.fulfilmentOptions?.pickup !== false}
                                onChange={(e) => setShopForm({ ...shopForm, fulfilmentOptions: { ...shopForm.fulfilmentOptions, pickup: e.target.checked } })}
                            />
                            <Form.Check
                                type="checkbox"
                                id="fulfilDelivery"
                                label="Offer Local Delivery"
                                checked={shopForm.fulfilmentOptions?.delivery !== false}
                                onChange={(e) => setShopForm({ ...shopForm, fulfilmentOptions: { ...shopForm.fulfilmentOptions, delivery: e.target.checked } })}
                            />
                        </div>

                        <Row className="g-2 mb-3">
                            <Col md={6}>
                                <Form.Group controlId="shopFormImageFile">
                                    <Form.Label className="small fw-semibold">Upload Shop Image</Form.Label>
                                    <Form.Control type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setShopImageFiles(e.target.files)} />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group controlId="shopFormImageUrl">
                                    <Form.Label className="small fw-semibold">Or Shop Image URL</Form.Label>
                                    <Form.Control type="url" placeholder="https://..." value={shopForm.image} onChange={(e) => setShopForm({ ...shopForm, image: e.target.value })} />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Suspense fallback={<div className="small text-muted">Loading coordinate picker...</div>}>
                            <ShopLocationPicker
                                coordinates={shopForm.address?.location?.coordinates || [0, 0]}
                                onChange={(coords) => setShopForm((prev) => ({
                                    ...prev,
                                    address: {
                                        ...prev.address,
                                        location: { type: 'Point', coordinates: coords },
                                    },
                                }))}
                            />
                        </Suspense>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="outline-secondary" onClick={() => setShowShopModal(false)} disabled={savingShop}>
                            Cancel
                        </Button>
                        {(!editingShop || editingShop.registrationStatus === 'draft') && (
                            <Button
                                type="button"
                                variant="outline-primary"
                                disabled={savingShop}
                                onClick={() => handleSubmitShop(null, { asDraft: true })}
                            >
                                Save Draft
                            </Button>
                        )}
                        <Button type="submit" variant="primary" disabled={savingShop}>
                            {savingShop ? <Spinner size="sm" /> : editingShop ? 'Save & Submit' : 'Submit for Approval'}
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>

            {/* PRODUCT ADD/EDIT MODAL */}
            <Modal show={showProductModal} onHide={() => setShowProductModal(false)} centered size="lg" animation={false}>
                <Modal.Header closeButton>
                    <Modal.Title className="h5 fw-bold">{editingProduct ? 'Edit Product' : 'Add Product'}</Modal.Title>
                </Modal.Header>
                <Form onSubmit={handleSaveProduct}>
                    <Modal.Body className="p-4">
                        <Form.Group className="mb-3" controlId="prodNameInput">
                            <Form.Label className="small fw-semibold">Product Name</Form.Label>
                            <Form.Control required value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} />
                        </Form.Group>
                        <Form.Group className="mb-3" controlId="prodDescInput">
                            <Form.Label className="small fw-semibold">Description</Form.Label>
                            <Form.Control as="textarea" rows={2} required value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} />
                        </Form.Group>
                        <Row className="g-3 mb-3">
                            <Col md={3}>
                                <Form.Group controlId="prodPriceInput">
                                    <Form.Label className="small fw-semibold">Price (₹)</Form.Label>
                                    <Form.Control type="number" step="0.01" min="0" required value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={3}>
                                <Form.Group controlId="prodStockInput">
                                    <Form.Label className="small fw-semibold">Available Stock</Form.Label>
                                    <Form.Control type="number" min="0" required value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={3}>
                                <Form.Group controlId="prodLowThresholdInput">
                                    <Form.Label className="small fw-semibold">Low Stock Alert</Form.Label>
                                    <Form.Control type="number" min="0" value={productForm.lowStockThreshold} onChange={(e) => setProductForm({ ...productForm, lowStockThreshold: e.target.value })} />
                                </Form.Group>
                            </Col>
                            <Col md={3}>
                                <Form.Group controlId="prodCatInput">
                                    <Form.Label className="small fw-semibold">Category</Form.Label>
                                    <Form.Control required value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value })} />
                                </Form.Group>
                            </Col>
                        </Row>
                        {editingProduct && (editingProduct.reservedStock || 0) > 0 && (
                            <Alert variant="info" className="small py-2">
                                {editingProduct.reservedStock} units are currently reserved by pending checkouts. Updating available stock preserves active reservations.
                            </Alert>
                        )}
                        <Form.Group className="mb-3" controlId="prodFilesInput">
                            <Form.Label className="small fw-semibold">Upload Images (JPEG, PNG, WebP, GIF — max 5 files)</Form.Label>
                            <Form.Control type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setImageFiles(e.target.files)} />
                        </Form.Group>
                        <Form.Group className="mb-0" controlId="prodImageUrlInput">
                            <Form.Label className="small fw-semibold">Or Image URL</Form.Label>
                            <Form.Control type="url" placeholder="https://..." value={productForm.image} onChange={(e) => setProductForm({ ...productForm, image: e.target.value })} />
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="outline-secondary" onClick={() => setShowProductModal(false)} disabled={uploadingImages}>Cancel</Button>
                        <Button variant="primary" type="submit" disabled={uploadingImages}>
                            {uploadingImages ? <Spinner size="sm" /> : editingProduct ? 'Update Product' : 'Publish Product'}
                        </Button>
                    </Modal.Footer>
                </Form>
            </Modal>

            {/* ORDER DETAIL MODAL */}
            <Modal show={Boolean(inspectOrder)} onHide={() => setInspectOrder(null)} centered size="lg" animation={false}>
                <Modal.Header closeButton>
                    <Modal.Title className="h5 fw-bold">
                        Order #{inspectOrder?._id?.slice(-6).toUpperCase()}
                    </Modal.Title>
                </Modal.Header>
                {inspectOrder && (
                    <Modal.Body className="p-4 small">
                        <div className="d-flex flex-wrap gap-2 mb-3">
                            <Badge bg={inspectOrder.paymentStatus === 'paid' ? 'success' : 'warning'}>
                                Payment: {inspectOrder.paymentStatus}
                            </Badge>
                            <Badge bg="primary">Fulfilment: {inspectOrder.orderStatus}</Badge>
                            {inspectOrder.checkoutReference && <Badge bg="light" text="dark">Checkout: {inspectOrder.checkoutReference}</Badge>}
                        </div>

                        {inspectOrder.shippingAddress && (
                            <div className="p-3 rounded-3 border bg-light mb-3">
                                <div className="fw-bold mb-1">Delivery Address</div>
                                <div>
                                    {inspectOrder.shippingAddress.recipientName} • {inspectOrder.shippingAddress.contactNumber}
                                </div>
                                <div className="text-muted">
                                    {inspectOrder.shippingAddress.addressLine1 || inspectOrder.shippingAddress.street}, {inspectOrder.shippingAddress.city}, {inspectOrder.shippingAddress.state} {inspectOrder.shippingAddress.postalCode || inspectOrder.shippingAddress.zipCode}
                                </div>
                            </div>
                        )}

                        <div className="border rounded-3 p-3 mb-3">
                            <div className="fw-bold mb-2">Items</div>
                            {inspectOrder.items?.map((item, idx) => (
                                <div key={idx} className="d-flex justify-content-between py-1">
                                    <span>{item.name} × {item.quantity}</span>
                                    <span className="fw-semibold">₹{((item.price || 0) * item.quantity).toFixed(2)}</span>
                                </div>
                            ))}
                            <div className="d-flex justify-content-between border-top pt-2 mt-2 fw-bold">
                                <span>Order Total</span>
                                <span>₹{Number(inspectOrder.totalAmount || 0).toFixed(2)}</span>
                            </div>
                        </div>

                        {inspectOrder.statusHistory?.length > 0 && (
                            <div>
                                <div className="fw-bold mb-1">Status Timeline</div>
                                {inspectOrder.statusHistory.map((h, i) => (
                                    <div key={i} className="text-muted">
                                        {new Date(h.timestamp).toLocaleString()} — <strong>{h.status}</strong> {h.note ? `(${h.note})` : ''}
                                    </div>
                                ))}
                            </div>
                        )}
                    </Modal.Body>
                )}
            </Modal>
        </div>
    );
};

export default Dashboard;
