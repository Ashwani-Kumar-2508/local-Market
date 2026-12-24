import { useState, useEffect, useCallback } from 'react';
import {
    Container, Row, Col, Card, Table, Badge, Button, Nav, Spinner, Form, InputGroup, Modal, Alert,
} from 'react-bootstrap';
import {
    Users, Store, TrendingUp, CheckCircle, Trash2, Shield, Search, Package, ShoppingBag, FileText, AlertTriangle,
} from 'lucide-react';
import adminService from '../services/admin';
import toast from 'react-hot-toast';
import { DEFAULT_SHOP_IMAGE, DEFAULT_PRODUCT_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';

const AdminPanel = () => {
    const [activeSection, setActiveSection] = useState('overview');
    const [stats, setStats] = useState(null);
    const [users, setUsers] = useState([]);
    const [shops, setShops] = useState([]);
    const [products, setProducts] = useState([]);
    const [ordersData, setOrdersData] = useState({ orders: [], conflictCheckouts: [] });
    const [auditLogs, setAuditLogs] = useState([]);
    const [loading, setLoading] = useState(true);

    // Filters
    const [userFilters, setUserFilters] = useState({ search: '', role: 'all', status: 'all' });
    const [shopFilters, setShopFilters] = useState({ search: '', status: 'all' });
    const [prodFilters, setProdFilters] = useState({ search: '', status: 'all' });
    const [orderFilters, setOrderFilters] = useState({ search: '', paymentStatus: 'all', orderStatus: 'all' });
    const [logFilters, setLogFilters] = useState({ resourceType: 'all', action: '' });

    // Action reason modal (reject shop, suspend shop, suspend user)
    const [actionModal, setActionModal] = useState(null);
    const [actionReason, setActionReason] = useState('');

    const fetchOverview = useCallback(async () => {
        const { data } = await adminService.getStats();
        setStats(data);
    }, []);

    const fetchUsers = useCallback(async () => {
        const { data } = await adminService.getAllUsers(userFilters);
        setUsers(Array.isArray(data) ? data : []);
    }, [userFilters]);

    const fetchShops = useCallback(async () => {
        const { data } = await adminService.getAllShops(shopFilters);
        setShops(Array.isArray(data) ? data : []);
    }, [shopFilters]);

    const fetchProducts = useCallback(async () => {
        const { data } = await adminService.getProducts(prodFilters);
        setProducts(Array.isArray(data) ? data : []);
    }, [prodFilters]);

    const fetchOrders = useCallback(async () => {
        const { data } = await adminService.getOrders(orderFilters);
        setOrdersData(data || { orders: [], conflictCheckouts: [] });
    }, [orderFilters]);

    const fetchAuditLogs = useCallback(async () => {
        const { data } = await adminService.getAuditLogs(logFilters);
        setAuditLogs(Array.isArray(data) ? data : []);
    }, [logFilters]);

    const refreshAll = useCallback(async () => {
        try {
            setLoading(true);
            await Promise.all([
                fetchOverview(),
                fetchUsers(),
                fetchShops(),
                fetchProducts(),
                fetchOrders(),
                fetchAuditLogs(),
            ]);
        } catch (error) {
            console.error('Failed to load admin data', error);
            toast.error('Failed to load admin workspace');
        } finally {
            setLoading(false);
        }
    }, [fetchOverview, fetchUsers, fetchShops, fetchProducts, fetchOrders, fetchAuditLogs]);

    useEffect(() => {
        refreshAll();
    }, [refreshAll]);

    const handleShopReview = async (shopId, action, reason = '') => {
        try {
            await adminService.reviewShop(shopId, { action, reason });
            toast.success(`Shop ${action} completed`);
            await Promise.all([fetchOverview(), fetchShops(), fetchAuditLogs()]);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Shop review failed');
        }
    };

    const handleUserStatusChange = async (userId, status, reason = '') => {
        try {
            await adminService.updateUser(userId, { status, reason });
            toast.success(`User marked ${status}`);
            await Promise.all([fetchOverview(), fetchUsers(), fetchAuditLogs()]);
        } catch (error) {
            toast.error(error.response?.data?.message || 'User update failed');
        }
    };

    const handleDeleteUser = async (id) => {
        if (!window.confirm('Are you sure you want to delete this user?')) return;
        try {
            await adminService.deleteUser(id);
            toast.success('User deleted');
            await Promise.all([fetchOverview(), fetchUsers(), fetchAuditLogs()]);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Delete failed');
        }
    };

    const handleModerateProduct = async (productId, archive) => {
        try {
            await adminService.moderateProduct(productId, {
                archive,
                reason: archive ? 'Moderated by administrator' : '',
            });
            toast.success(archive ? 'Product archived' : 'Product restored');
            await Promise.all([fetchOverview(), fetchProducts(), fetchAuditLogs()]);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Moderation failed');
        }
    };

    const handleConfirmReasonAction = async (e) => {
        e.preventDefault();
        if (!actionModal) return;
        if (actionModal.type === 'shop') {
            await handleShopReview(actionModal.id, actionModal.action, actionReason);
        } else if (actionModal.type === 'user') {
            await handleUserStatusChange(actionModal.id, actionModal.status, actionReason);
        }
        setActionModal(null);
        setActionReason('');
    };

    if (loading && !stats) {
        return (
            <Container className="d-flex justify-content-center align-items-center py-5 my-5">
                <Spinner animation="border" variant="primary" />
            </Container>
        );
    }

    return (
        <div className="py-4" style={{ backgroundColor: 'var(--ls-bg)' }}>
            <Container>
                <div className="d-flex align-items-center gap-3 mb-4">
                    <div className="p-3 rounded-3 text-white" style={{ backgroundColor: 'var(--ls-forest)' }}>
                        <Shield size={24} />
                    </div>
                    <div>
                        <h1 className="h3 fw-bold mb-0">Administrator Workspace</h1>
                        <p className="small text-muted mb-0">Moderation, approvals, conflict oversight, and audit trail</p>
                    </div>
                </div>

                <Row className="g-4">
                    <Col lg={3}>
                        <Card className="ls-surface p-2 sticky-top" style={{ top: '80px', zIndex: 1 }}>
                            <Nav variant="pills" className="flex-column gap-1">
                                {[
                                    { key: 'overview', label: 'Overview', icon: TrendingUp },
                                    { key: 'users', label: `Users (${stats?.users ?? users.length})`, icon: Users },
                                    { key: 'shops', label: `Shops (${stats?.pendingShops ?? 0} pending)`, icon: Store },
                                    { key: 'products', label: 'Products', icon: Package },
                                    { key: 'orders', label: 'Orders & Conflicts', icon: ShoppingBag },
                                    { key: 'audit', label: 'Audit Log', icon: FileText },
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

                    <Col lg={9}>
                        {activeSection === 'overview' && (
                            <>
                                <Row className="g-3 mb-4">
                                    {[
                                        { label: 'Total Users', val: stats?.users ?? 0 },
                                        { label: 'Suspended Users', val: stats?.suspendedUsers ?? 0 },
                                        { label: 'Pending Shops', val: stats?.pendingShops ?? 0 },
                                        { label: 'Approved Shops', val: stats?.approvedShops ?? 0 },
                                        { label: 'Active Products', val: stats?.activeProducts ?? 0 },
                                        { label: 'Paid Order Volume', val: `₹${(stats?.revenue || 0).toLocaleString()}` },
                                        { label: 'Refund Pending', val: stats?.refundPendingCount ?? 0 },
                                        { label: 'Payment Conflicts', val: stats?.paymentConflicts ?? 0 },
                                    ].map((c) => (
                                        <Col sm={6} xl={3} key={c.label}>
                                            <Card className="ls-surface p-3 h-100">
                                                <div className="small text-muted fw-semibold mb-1">{c.label}</div>
                                                <div className="h4 fw-bold mb-0">{c.val}</div>
                                            </Card>
                                        </Col>
                                    ))}
                                </Row>

                                <Card className="ls-surface">
                                    <Card.Header className="bg-white border-bottom p-3">
                                        <h2 className="h6 fw-bold mb-0">Recent Platform Activity</h2>
                                    </Card.Header>
                                    <Card.Body className="p-0">
                                        {!stats?.recentActivity?.length ? (
                                            <div className="p-4 text-center text-muted small">No audit activity recorded yet.</div>
                                        ) : (
                                            <Table hover className="mb-0 align-middle small">
                                                <tbody>
                                                    {stats.recentActivity.map((log) => (
                                                        <tr key={log._id}>
                                                            <td className="px-3 fw-semibold">{log.action}</td>
                                                            <td>{log.actor?.name || 'System'} ({log.actorRole})</td>
                                                            <td>{log.resourceType} #{log.resourceId.slice(-6)}</td>
                                                            <td className="px-3 text-end text-muted">{new Date(log.createdAt).toLocaleString()}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </Table>
                                        )}
                                    </Card.Body>
                                </Card>
                            </>
                        )}

                        {activeSection === 'users' && (
                            <Card className="ls-surface overflow-hidden">
                                <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap gap-2 justify-content-between">
                                    <div className="d-flex flex-wrap gap-2">
                                        <InputGroup size="sm" style={{ width: '210px' }}>
                                            <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                            <Form.Control
                                                type="search"
                                                aria-label="Search users"
                                                placeholder="Search name or email..."
                                                value={userFilters.search}
                                                onChange={(e) => setUserFilters((f) => ({ ...f, search: e.target.value }))}
                                            />
                                        </InputGroup>
                                        <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Filter role" value={userFilters.role} onChange={(e) => setUserFilters((f) => ({ ...f, role: e.target.value }))}>
                                            <option value="all">All Roles</option>
                                            <option value="customer">Customer</option>
                                            <option value="shop-owner">Shop Owner</option>
                                            <option value="admin">Admin</option>
                                        </Form.Select>
                                        <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Filter user status" value={userFilters.status} onChange={(e) => setUserFilters((f) => ({ ...f, status: e.target.value }))}>
                                            <option value="all">All Statuses</option>
                                            <option value="active">Active</option>
                                            <option value="suspended">Suspended</option>
                                        </Form.Select>
                                    </div>
                                </Card.Header>
                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 small">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-3 py-2 border-0">User</th>
                                                <th className="py-2 border-0">Role</th>
                                                <th className="py-2 border-0">Status</th>
                                                <th className="px-3 py-2 border-0 text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {users.map((u) => {
                                                const isSuspended = u.status === 'suspended';
                                                return (
                                                    <tr key={u._id}>
                                                        <td className="px-3">
                                                            <div className="fw-bold">{u.name}</div>
                                                            <div className="text-muted">{u.email}</div>
                                                        </td>
                                                        <td><Badge bg={u.role === 'admin' ? 'danger' : u.role === 'shop-owner' ? 'primary' : 'secondary'}>{u.role}</Badge></td>
                                                        <td><Badge bg={isSuspended ? 'dark' : 'success'}>{isSuspended ? 'suspended' : 'active'}</Badge></td>
                                                        <td className="px-3 text-end">
                                                            <div className="d-inline-flex gap-1">
                                                                {isSuspended ? (
                                                                    <Button size="sm" variant="outline-success" onClick={() => handleUserStatusChange(u._id, 'active')}>
                                                                        Reactivate
                                                                    </Button>
                                                                ) : u.role !== 'admin' && (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="outline-warning"
                                                                        onClick={() => {
                                                                            setActionModal({ type: 'user', id: u._id, status: 'suspended', title: `Suspend ${u.name}` });
                                                                            setActionReason('');
                                                                        }}
                                                                    >
                                                                        Suspend
                                                                    </Button>
                                                                )}
                                                                <Button size="sm" variant="outline-danger" onClick={() => handleDeleteUser(u._id)} aria-label={`Delete ${u.name}`}>
                                                                    <Trash2 size={14} />
                                                                </Button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </Table>
                                </div>
                            </Card>
                        )}

                        {activeSection === 'shops' && (
                            <Card className="ls-surface overflow-hidden">
                                <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap gap-2">
                                    <InputGroup size="sm" style={{ width: '210px' }}>
                                        <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                        <Form.Control
                                            type="search"
                                            aria-label="Search shops"
                                            placeholder="Search shop name..."
                                            value={shopFilters.search}
                                            onChange={(e) => setShopFilters((f) => ({ ...f, search: e.target.value }))}
                                        />
                                    </InputGroup>
                                    <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Filter shop status" value={shopFilters.status} onChange={(e) => setShopFilters((f) => ({ ...f, status: e.target.value }))}>
                                        <option value="all">All Statuses</option>
                                        <option value="pending">Pending Approval</option>
                                        <option value="approved">Approved</option>
                                        <option value="rejected">Rejected</option>
                                        <option value="suspended">Suspended</option>
                                        <option value="draft">Draft</option>
                                    </Form.Select>
                                </Card.Header>
                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 small">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-3 py-2 border-0">Shop</th>
                                                <th className="py-2 border-0">Owner</th>
                                                <th className="py-2 border-0">Products / Orders</th>
                                                <th className="py-2 border-0">Status</th>
                                                <th className="px-3 py-2 border-0 text-end">Moderation</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {shops.map((s) => {
                                                const st = s.registrationStatus || 'approved';
                                                return (
                                                    <tr key={s._id}>
                                                        <td className="px-3">
                                                            <div className="d-flex align-items-center gap-2">
                                                                <img
                                                                    src={getSafeImageUrl(s.image, DEFAULT_SHOP_IMAGE)}
                                                                    onError={(e) => handleImageError(e, DEFAULT_SHOP_IMAGE)}
                                                                    alt={s.name}
                                                                    className="rounded border"
                                                                    style={{ width: '38px', height: '38px', objectFit: 'cover' }}
                                                                />
                                                                <div>
                                                                    <div className="fw-bold">{s.name}</div>
                                                                    <div className="text-muted">{s.category}</div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td>{s.owner?.name}<div className="text-muted">{s.owner?.email}</div></td>
                                                        <td>{s.productSummary?.active ?? 0} active / {s.orderSummary?.total ?? 0} orders</td>
                                                        <td>
                                                            <Badge bg={st === 'approved' ? 'success' : st === 'pending' ? 'warning' : st === 'rejected' ? 'danger' : 'dark'}>
                                                                {st}
                                                            </Badge>
                                                        </td>
                                                        <td className="px-3 text-end">
                                                            <div className="d-inline-flex gap-1 flex-wrap justify-content-end">
                                                                {st !== 'approved' && (
                                                                    <Button size="sm" variant="primary" onClick={() => handleShopReview(s._id, st === 'suspended' ? 'reactivate' : 'approve')}>
                                                                        <CheckCircle size={13} /> {st === 'suspended' ? 'Reactivate' : 'Approve'}
                                                                    </Button>
                                                                )}
                                                                {st === 'pending' && (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="outline-danger"
                                                                        onClick={() => {
                                                                            setActionModal({ type: 'shop', id: s._id, action: 'reject', title: `Reject ${s.name}` });
                                                                            setActionReason('');
                                                                        }}
                                                                    >
                                                                        Reject
                                                                    </Button>
                                                                )}
                                                                {st === 'approved' && (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="outline-warning"
                                                                        onClick={() => {
                                                                            setActionModal({ type: 'shop', id: s._id, action: 'suspend', title: `Suspend ${s.name}` });
                                                                            setActionReason('');
                                                                        }}
                                                                    >
                                                                        Suspend
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </Table>
                                </div>
                            </Card>
                        )}

                        {activeSection === 'products' && (
                            <Card className="ls-surface overflow-hidden">
                                <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap gap-2">
                                    <InputGroup size="sm" style={{ width: '210px' }}>
                                        <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                        <Form.Control
                                            type="search"
                                            aria-label="Search products"
                                            placeholder="Search product..."
                                            value={prodFilters.search}
                                            onChange={(e) => setProdFilters((f) => ({ ...f, search: e.target.value }))}
                                        />
                                    </InputGroup>
                                    <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Filter product status" value={prodFilters.status} onChange={(e) => setProdFilters((f) => ({ ...f, status: e.target.value }))}>
                                        <option value="all">All</option>
                                        <option value="active">Active</option>
                                        <option value="archived">Archived</option>
                                    </Form.Select>
                                </Card.Header>
                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 small">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-3 py-2 border-0">Product</th>
                                                <th className="py-2 border-0">Shop</th>
                                                <th className="py-2 border-0">Price / Stock</th>
                                                <th className="py-2 border-0">Status</th>
                                                <th className="px-3 py-2 border-0 text-end">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {products.map((p) => (
                                                <tr key={p._id}>
                                                    <td className="px-3">
                                                        <div className="d-flex align-items-center gap-2">
                                                            <img
                                                                src={getSafeImageUrl(p.image, DEFAULT_PRODUCT_IMAGE)}
                                                                onError={(e) => handleImageError(e, DEFAULT_PRODUCT_IMAGE)}
                                                                alt={p.name}
                                                                className="rounded border"
                                                                style={{ width: '36px', height: '36px', objectFit: 'cover' }}
                                                            />
                                                            <div>
                                                                <div className="fw-bold">{p.name}</div>
                                                                <div className="text-muted">{p.category}</div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>{p.shop?.name || 'Shop'}</td>
                                                    <td>₹{p.price} • {p.stock} avail ({p.reservedStock || 0} res)</td>
                                                    <td><Badge bg={p.isActive === false ? 'secondary' : 'success'}>{p.isActive === false ? 'Archived' : 'Active'}</Badge></td>
                                                    <td className="px-3 text-end">
                                                        <Button
                                                            size="sm"
                                                            variant={p.isActive === false ? 'outline-success' : 'outline-danger'}
                                                            onClick={() => handleModerateProduct(p._id, p.isActive !== false)}
                                                        >
                                                            {p.isActive === false ? 'Restore' : 'Archive'}
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </div>
                            </Card>
                        )}

                        {activeSection === 'orders' && (
                            <>
                                {ordersData.conflictCheckouts?.length > 0 && (
                                    <Alert variant="danger" className="small mb-3">
                                        <div className="fw-bold d-flex align-items-center gap-1 mb-1">
                                            <AlertTriangle size={15} /> {ordersData.conflictCheckouts.length} Payment Conflict(s) Requiring Refund Review
                                        </div>
                                        {ordersData.conflictCheckouts.map((c) => (
                                            <div key={c._id}>
                                                {c.checkoutId} ({c.user?.email}) — {c.failureReason}
                                            </div>
                                        ))}
                                    </Alert>
                                )}

                                <Card className="ls-surface overflow-hidden">
                                    <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap gap-2">
                                        <InputGroup size="sm" style={{ width: '210px' }}>
                                            <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                            <Form.Control
                                                type="search"
                                                aria-label="Search checkout reference"
                                                placeholder="Checkout reference..."
                                                value={orderFilters.search}
                                                onChange={(e) => setOrderFilters((f) => ({ ...f, search: e.target.value }))}
                                            />
                                        </InputGroup>
                                        <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Payment filter" value={orderFilters.paymentStatus} onChange={(e) => setOrderFilters((f) => ({ ...f, paymentStatus: e.target.value }))}>
                                            <option value="all">All Payments</option>
                                            <option value="paid">Paid</option>
                                            <option value="pending">Pending</option>
                                            <option value="refund_pending">Refund Pending</option>
                                            <option value="refunded">Refunded</option>
                                        </Form.Select>
                                        <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Fulfilment filter" value={orderFilters.orderStatus} onChange={(e) => setOrderFilters((f) => ({ ...f, orderStatus: e.target.value }))}>
                                            <option value="all">All Fulfilment</option>
                                            <option value="placed">Placed</option>
                                            <option value="processing">Processing</option>
                                            <option value="shipped">Shipped</option>
                                            <option value="out-for-delivery">Out for Delivery</option>
                                            <option value="cancellation-requested">Cancel Requested</option>
                                            <option value="delivered">Delivered</option>
                                            <option value="cancelled">Cancelled</option>
                                        </Form.Select>
                                    </Card.Header>
                                    <div className="table-responsive">
                                        <Table hover className="align-middle mb-0 small">
                                            <thead className="bg-light">
                                                <tr>
                                                    <th className="px-3 py-2 border-0">Order / Checkout</th>
                                                    <th className="py-2 border-0">Shop</th>
                                                    <th className="py-2 border-0">Customer</th>
                                                    <th className="py-2 border-0">Total</th>
                                                    <th className="py-2 border-0">Payment</th>
                                                    <th className="px-3 py-2 border-0">Fulfilment</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {ordersData.orders?.map((o) => (
                                                    <tr key={o._id}>
                                                        <td className="px-3">
                                                            <div className="fw-bold">#{o._id.slice(-6).toUpperCase()}</div>
                                                            <div className="text-muted">{o.checkoutReference || 'Legacy'}</div>
                                                        </td>
                                                        <td>{o.shop?.name}</td>
                                                        <td>{o.user?.name}</td>
                                                        <td className="fw-bold">₹{Number(o.totalAmount || 0).toFixed(2)}</td>
                                                        <td><Badge bg={o.paymentStatus === 'paid' ? 'success' : o.paymentStatus === 'refund_pending' ? 'warning' : 'secondary'}>{o.paymentStatus}</Badge></td>
                                                        <td className="px-3"><Badge bg="primary">{o.orderStatus}</Badge></td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Table>
                                    </div>
                                </Card>
                            </>
                        )}

                        {activeSection === 'audit' && (
                            <Card className="ls-surface overflow-hidden">
                                <Card.Header className="bg-white border-bottom p-3 d-flex flex-wrap gap-2">
                                    <Form.Select size="sm" style={{ width: 'auto' }} aria-label="Filter resource type" value={logFilters.resourceType} onChange={(e) => setLogFilters((f) => ({ ...f, resourceType: e.target.value }))}>
                                        <option value="all">All Resources</option>
                                        <option value="shop">Shop</option>
                                        <option value="user">User</option>
                                        <option value="product">Product</option>
                                        <option value="order">Order</option>
                                        <option value="upload">Upload</option>
                                    </Form.Select>
                                    <InputGroup size="sm" style={{ width: '210px' }}>
                                        <InputGroup.Text className="bg-white"><Search size={14} /></InputGroup.Text>
                                        <Form.Control
                                            type="search"
                                            aria-label="Filter action"
                                            placeholder="Filter action..."
                                            value={logFilters.action}
                                            onChange={(e) => setLogFilters((f) => ({ ...f, action: e.target.value }))}
                                        />
                                    </InputGroup>
                                </Card.Header>
                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 small">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-3 py-2 border-0">Time</th>
                                                <th className="py-2 border-0">Actor</th>
                                                <th className="py-2 border-0">Action</th>
                                                <th className="py-2 border-0">Resource</th>
                                                <th className="px-3 py-2 border-0">Summary</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {auditLogs.map((l) => (
                                                <tr key={l._id}>
                                                    <td className="px-3 text-muted">{new Date(l.createdAt).toLocaleString()}</td>
                                                    <td>{l.actor?.name || 'User'} <span className="text-muted">({l.actorRole})</span></td>
                                                    <td className="fw-semibold">{l.action}</td>
                                                    <td>{l.resourceType} #{l.resourceId.slice(-6)}</td>
                                                    <td className="px-3 text-muted">{JSON.stringify(l.changes || {})}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </div>
                            </Card>
                        )}
                    </Col>
                </Row>
            </Container>

            {/* REASON MODAL */}
            <Modal show={Boolean(actionModal)} onHide={() => setActionModal(null)} centered animation={false}>
                <Modal.Header closeButton>
                    <Modal.Title className="h6 fw-bold">{actionModal?.title}</Modal.Title>
                </Modal.Header>
                <Form onSubmit={handleConfirmReasonAction}>
                    <Modal.Body className="p-4">
                        <Form.Group controlId="moderationReasonInput">
                            <Form.Label className="small fw-semibold">Reason (required)</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                required
                                value={actionReason}
                                onChange={(e) => setActionReason(e.target.value)}
                                placeholder="Provide a clear reason for the audit record..."
                            />
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="outline-secondary" onClick={() => setActionModal(null)}>Cancel</Button>
                        <Button variant="danger" type="submit">Confirm</Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </div>
    );
};

export default AdminPanel;
