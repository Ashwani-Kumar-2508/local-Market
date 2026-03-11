import api from './api';

const adminService = {
    getStats: () => api.get('/admin/stats'),
    getAllUsers: () => api.get('/admin/users'),
    updateUser: (id, data) => api.put(`/admin/users/${id}`, data),
    deleteUser: (id) => api.delete(`/admin/users/${id}`),
    getAllShops: () => api.get('/admin/shops'),
    verifyShop: (id, data) => api.put(`/admin/shops/${id}`, data),
};

export default adminService;
