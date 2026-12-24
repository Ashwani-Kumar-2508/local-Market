import api from './api';

const adminService = {
    getStats: () => api.get('/admin/stats'),
    getAllUsers: (params) => api.get('/admin/users', { params }),
    updateUser: (id, data) => api.put(`/admin/users/${id}`, data),
    deleteUser: (id) => api.delete(`/admin/users/${id}`),
    getAllShops: (params) => api.get('/admin/shops', { params }),
    reviewShop: (id, data) => api.put(`/admin/shops/${id}/review`, data),
    verifyShop: (id, data) => api.put(`/admin/shops/${id}`, data),
    getProducts: (params) => api.get('/admin/products', { params }),
    moderateProduct: (id, data) => api.patch(`/admin/products/${id}/moderate`, data),
    getOrders: (params) => api.get('/admin/orders', { params }),
    getAuditLogs: (params) => api.get('/admin/audit-logs', { params }),
};

export default adminService;
