import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Spinner } from 'react-bootstrap';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { useAuth } from './hooks/useAuth';
import { Toaster } from 'react-hot-toast';
import 'bootstrap/dist/css/bootstrap.min.css';

const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const ShopDetails = lazy(() => import('./pages/ShopDetails'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const Orders = lazy(() => import('./pages/Orders'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));

const RouteLoader = () => (
  <div className="d-flex justify-content-center align-items-center py-5 my-5">
    <Spinner animation="border" variant="primary" role="status">
      <span className="visually-hidden">Loading page...</span>
    </Spinner>
  </div>
);

const ProtectedRoute = ({ children, role }) => {
  const { currentUser, userData, loading } = useAuth();

  if (loading) return null;

  if (!currentUser) {
    return <Navigate to="/login" />;
  }

  if (role && userData) {
    const roles = Array.isArray(role) ? role : [role];
    if (!roles.includes(userData.role)) {
      if (userData.role === 'admin') return <Navigate to="/admin" />;
      if (userData.role === 'shop-owner') return <Navigate to="/dashboard" />;
      return <Navigate to="/" />;
    }
  }

  return children;
};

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
            <div className="app-shell">
              <a href="#main-content" className="ls-skip-link">
                Skip to main content
              </a>
              <Toaster position="top-right" reverseOrder={false} />
              <Navbar />
              <main id="main-content" className="app-main">
                <Suspense fallback={<RouteLoader />}>
                  <Routes>
                    <Route path="/" element={<SmartHome />} />
                    <Route path="/marketplace" element={<Home />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/signup" element={<Signup />} />
                    <Route path="/shop/:id" element={<ShopDetails />} />

                    <Route
                      path="/cart"
                      element={
                        <ProtectedRoute role="customer">
                          <Cart />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/checkout"
                      element={
                        <ProtectedRoute role="customer">
                          <Checkout />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/orders"
                      element={
                        <ProtectedRoute role="customer">
                          <Orders />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/wishlist"
                      element={
                        <ProtectedRoute role="customer">
                          <Wishlist />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/dashboard"
                      element={
                        <ProtectedRoute role="shop-owner">
                          <Dashboard />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/manage-shop"
                      element={
                        <ProtectedRoute role="shop-owner">
                          <Navigate to="/dashboard" />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute role="admin">
                          <AdminPanel />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="*" element={<Navigate to="/" />} />
                  </Routes>
                </Suspense>
              </main>
              <Footer />
            </div>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
