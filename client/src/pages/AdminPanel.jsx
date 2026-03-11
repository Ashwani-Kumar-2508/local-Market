import { useState, useEffect } from 'react';
import { Container, Row, Col, Card, Table, Badge, Button, Nav, Tab, Spinner } from 'react-bootstrap';
import { Users, Store, ShoppingBag, TrendingUp, CheckCircle, XCircle, Trash2, Shield } from 'lucide-react';
import adminService from '../services/admin';
import toast from 'react-hot-toast';

const AdminPanel = () => {
    const [stats, setStats] = useState(null);
    const [users, setUsers] = useState([]);
    const [shops, setShops] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchAdminData();
    }, []);

    const fetchAdminData = async () => {
        try {
            setLoading(true);
            const [statsRes, usersRes, shopsRes] = await Promise.all([
                adminService.getStats(),
                adminService.getAllUsers(),
                adminService.getAllShops()
            ]);
            setStats(statsRes.data);
            setUsers(usersRes.data);
            setShops(shopsRes.data);
        } catch (error) {
            toast.error("Failed to load admin data");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyShop = async (id, status) => {
        try {
            await adminService.verifyShop(id, { isVerified: status });
            toast.success(`Shop ${status ? 'verified' : 'unverified'}`);
            fetchAdminData();
        } catch (error) {
            toast.error("Action failed");
        }
    };

    const handleDeleteUser = async (id) => {
        if (!window.confirm("Are you sure? This action cannot be undone.")) return;
        try {
            await adminService.deleteUser(id);
            toast.success("User deleted");
            fetchAdminData();
        } catch (error) {
            toast.error(error.response?.data?.message || "Delete failed");
        }
    };

    if (loading && !stats) return (
        <Container className="d-flex justify-content-center align-items-center min-vh-100">
            <Spinner animation="border" variant="primary" />
        </Container>
    );

    return (
        <Container className="py-5">
            <div className="d-flex align-items-center gap-3 mb-5">
                <div className="bg-primary p-3 rounded-4 shadow-lg text-white">
                    <Shield size={32} />
                </div>
                <div>
                    <h1 className="fw-bold mb-0">Admin Command Center</h1>
                    <p className="text-muted mb-0">Platform management & analytics hub</p>
                </div>
            </div>

            {/* Stats Overview */}
            <Row className="mb-5">
                {[
                    { label: 'Total Users', value: stats?.users, icon: <Users />, color: 'primary' },
                    { label: 'Active Shops', value: stats?.shops, icon: <Store />, color: 'success' },
                    { label: 'Verified', value: stats?.verifiedShops, icon: <CheckCircle />, color: 'info' },
                    { label: 'Total Revenue', value: `₹${stats?.revenue.toLocaleString()}`, icon: <TrendingUp />, color: 'warning' }
                ].map((stat, i) => (
                    <Col key={i} md={6} lg={3} className="mb-4">
                        <Card className="border-0 shadow-sm rounded-4 h-100 p-3">
                            <div className={`bg-${stat.color} bg-opacity-10 p-3 rounded-3 d-inline-flex mb-3 text-${stat.color}`}>
                                {stat.icon}
                            </div>
                            <h6 className="text-muted mb-1">{stat.label}</h6>
                            <h3 className="fw-bold mb-0">{stat.value}</h3>
                        </Card>
                    </Col>
                ))}
            </Row>

            <Tab.Container defaultActiveKey="users">
                <Card className="border-0 shadow-sm rounded-4 overflow-hidden">
                    <Card.Header className="bg-white border-bottom p-0">
                        <Nav variant="tabs" className="border-0">
                            <Nav.Item>
                                <Nav.Link eventKey="users" className="px-4 py-3 fw-bold border-0 border-bottom">Users Management</Nav.Link>
                            </Nav.Item>
                            <Nav.Item>
                                <Nav.Link eventKey="shops" className="px-4 py-3 fw-bold border-0 border-bottom">Shop Verification</Nav.Link>
                            </Nav.Item>
                        </Nav>
                    </Card.Header>
                    <Card.Body className="p-0">
                        <Tab.Content>
                            <Tab.Pane eventKey="users">
                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 custom-table">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-4 py-3 border-0">Name</th>
                                                <th className="py-3 border-0">Email</th>
                                                <th className="py-3 border-0">Role</th>
                                                <th className="py-3 border-0">Joined</th>
                                                <th className="px-4 py-3 border-0 text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {users.map(user => (
                                                <tr key={user._id}>
                                                    <td className="px-4 fw-bold">{user.name}</td>
                                                    <td className="text-muted">{user.email}</td>
                                                    <td>
                                                        <Badge bg={user.role === 'admin' ? 'danger' : user.role === 'shop-owner' ? 'primary' : 'secondary'} className="rounded-pill">
                                                            {user.role.toUpperCase()}
                                                        </Badge>
                                                    </td>
                                                    <td className="text-muted small">
                                                        {new Date(user.createdAt).toLocaleDateString()}
                                                    </td>
                                                    <td className="px-4 text-end">
                                                        <Button variant="link" className="text-danger p-0" onClick={() => handleDeleteUser(user._id)}>
                                                            <Trash2 size={18} />
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </div>
                            </Tab.Pane>
                            <Tab.Pane eventKey="shops">
                                <div className="table-responsive">
                                    <Table hover className="align-middle mb-0 custom-table">
                                        <thead className="bg-light">
                                            <tr>
                                                <th className="px-4 py-3 border-0">Shop Name</th>
                                                <th className="py-3 border-0">Owner</th>
                                                <th className="py-3 border-0">Category</th>
                                                <th className="py-3 border-0">Status</th>
                                                <th className="px-4 py-3 border-0 text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {shops.map(shop => (
                                                <tr key={shop._id}>
                                                    <td className="px-4">
                                                        <div className="d-flex align-items-center gap-3">
                                                            <img src={shop.image} alt={shop.name} className="rounded-3" style={{ width: '40px', height: '40px', objectFit: 'cover' }} />
                                                            <span className="fw-bold">{shop.name}</span>
                                                        </div>
                                                    </td>
                                                    <td className="text-muted small">
                                                        {shop.owner?.name}<br/>{shop.owner?.email}
                                                    </td>
                                                    <td>{shop.category}</td>
                                                    <td>
                                                        {shop.isVerified ? (
                                                            <Badge bg="success" className="rounded-pill d-inline-flex align-items-center gap-1">
                                                                <CheckCircle size={12} /> Verified
                                                            </Badge>
                                                        ) : (
                                                            <Badge bg="warning" text="dark" className="rounded-pill">Pending</Badge>
                                                        )}
                                                    </td>
                                                    <td className="px-4 text-end">
                                                        {shop.isVerified ? (
                                                            <Button size="sm" variant="outline-danger" className="rounded-pill px-3 py-1" onClick={() => handleVerifyShop(shop._id, false)}>
                                                                Unverify
                                                            </Button>
                                                        ) : (
                                                            <Button size="sm" variant="success" className="rounded-pill px-3 py-1 shadow-sm" onClick={() => handleVerifyShop(shop._id, true)}>
                                                                Verify Shop
                                                            </Button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </div>
                            </Tab.Pane>
                        </Tab.Content>
                    </Card.Body>
                </Card>
            </Tab.Container>

            <style>{`
                .custom-table tr:last-child td { border-bottom: 0; }
                .nav-tabs .nav-link.active { border-bottom: 2px solid var(--bs-primary) !important; color: var(--bs-primary) !important; }
                .nav-tabs .nav-link { color: #6c757d; transition: all 0.2s; }
                .nav-tabs .nav-link:hover { color: var(--bs-primary); }
            `}</style>
        </Container>
    );
};

export default AdminPanel;
