import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import Login from './pages/Login';
import Signup from './pages/Signup';
import ShopDetails from './pages/ShopDetails';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Orders from './pages/Orders';
import Dashboard from './pages/Dashboard';
import AdminPanel from './pages/AdminPanel';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { Toaster } from 'react-hot-toast';
import 'bootstrap/dist/css/bootstrap.min.css';
import Wishlist from './pages/Wishlist';

// Protected Route Component
const ProtectedRoute = ({ children, role }) => {
  const { currentUser, userData, loading } = useAuth();

  if (loading) return null;

  if (!currentUser) {
    return <Navigate to="/login" />;
  }

  if (role && userData) {
    const roles = Array.isArray(role) ? role : [role];
    if (!roles.includes(userData.role)) {
      // Redirect based on actual role instead of always going to /
      if (userData.role === 'admin') return <Navigate to="/admin" />;
      if (userData.role === 'shop-owner') return <Navigate to="/dashboard" />;
      return <Navigate to="/" />;
    }
  }

  return children;
};

// Smart Home - redirects admin/owner to their dashboards
const SmartHome = () => {
  const { currentUser, userData, loading } = useAuth();
  
  if (loading) return null;
  
  if (currentUser && userData?.role === 'admin') {
    return <Navigate to="/admin" />;
  }
  
  if (currentUser && userData?.role === 'shop-owner') {
    return <Navigate to="/dashboard" />;
  }

  return <Home />;
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <div className="app-container">
              <Toaster position="top-right" reverseOrder={false} />
            <Navbar />
            <Routes>
              <Route path="/" element={<SmartHome />} />
              <Route path="/marketplace" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/shop/:id" element={<ShopDetails />} />

              {/* Customer Routes */}
              <Route path="/cart" element={
                <ProtectedRoute role="customer">
                  <Cart />
                </ProtectedRoute>
              } />
              <Route path="/checkout" element={
                <ProtectedRoute role="customer">
                  <Checkout />
                </ProtectedRoute>
              } />
              <Route path="/orders" element={
                <ProtectedRoute role="customer">
                  <Orders />
                </ProtectedRoute>
              } />
              <Route path="/wishlist" element={
                <ProtectedRoute role="customer">
                  <Wishlist />
                </ProtectedRoute>
              } />

              {/* Shop Owner Routes */}
              <Route path="/dashboard" element={
                <ProtectedRoute role="shop-owner">
                  <Dashboard />
                </ProtectedRoute>
              } />
              <Route path="/manage-shop" element={
                <ProtectedRoute role="shop-owner">
                  <Navigate to="/dashboard" />
                </ProtectedRoute>
              } />

              {/* Admin Routes */}
              <Route path="/admin" element={
                <ProtectedRoute role="admin">
                  <AdminPanel />
                </ProtectedRoute>
              } />

              {/* Catch all */}
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
            </div>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
