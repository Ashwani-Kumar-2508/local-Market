import { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';
import toast from 'react-hot-toast';
import { useAuth } from './AuthContext';

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

export const CartProvider = ({ children }) => {
    const [cart, setCart] = useState({ items: [] });
    const [loading, setLoading] = useState(false);
    const { currentUser } = useAuth();

    const fetchCart = async () => {
        if (!currentUser) return;
        try {
            setLoading(true);
            const { data } = await api.get('/cart');
            setCart(data);
        } catch (error) {
            console.error('Error fetching cart', error);
        } finally {
            setLoading(false);
        }
    };

    const addToCart = async (productId, quantity = 1) => {
        try {
            await api.post('/cart', { productId, quantity });
            await fetchCart();
            toast.success('Added to bag! 🛍️', {
                style: { borderRadius: '12px', background: '#333', color: '#fff' }
            });
        } catch (error) {
            console.error('Error adding to cart', error);
            const message = error.response?.data?.message || 'Login to shop';
            toast.error(message);
        }
    };

    const removeFromCart = async (productId) => {
        try {
            await api.delete(`/cart/${productId}`);
            await fetchCart();
        } catch (error) {
            console.error('Error removing from cart', error);
        }
    };

    useEffect(() => {
        if (currentUser) {
            fetchCart();
        } else {
            setCart({ items: [] });
        }
    }, [currentUser]);

    const value = {
        cart,
        loading,
        addToCart,
        removeFromCart,
        fetchCart
    };

    return (
        <CartContext.Provider value={value}>
            {children}
        </CartContext.Provider>
    );
};
