import { useState, useEffect, useCallback } from 'react';
import { CartContext } from './contexts';
import api from '../services/api';
import toast from 'react-hot-toast';
import { useAuth } from '../hooks/useAuth';

const EMPTY_CART = {
    items: [],
    groupedByShop: [],
    itemCount: 0,
    hasUnavailableItems: false,
    pricing: {
        currency: 'inr',
        policyMode: 'demo-no-tax-no-delivery-fee',
        policyDescription: 'Demo pricing policy: ₹0 tax and ₹0 delivery charges configured; totals reflect catalog item prices only.',
        subtotal: 0,
        discount: 0,
        deliveryFee: 0,
        tax: 0,
        total: 0,
    },
    stockNote: 'Stock is revalidated and reserved when you initiate checkout.',
};

export const CartProvider = ({ children }) => {
    const [cart, setCart] = useState(EMPTY_CART);
    const [loading, setLoading] = useState(false);
    const { currentUser } = useAuth();

    const fetchCart = useCallback(async () => {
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
    }, [currentUser]);

    const addToCart = async (productId, quantity = 1) => {
        try {
            const { data } = await api.post('/cart', { productId, quantity });
            setCart(data);
            toast.success('Added to cart');
            return true;
        } catch (error) {
            const message = error.response?.data?.message || 'Sign in as a customer to add items';
            toast.error(message);
            return false;
        }
    };

    const updateQuantity = async (productId, quantity) => {
        try {
            const { data } = await api.put(`/cart/${productId}`, { quantity });
            setCart(data);
            return true;
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not update quantity');
            await fetchCart();
            return false;
        }
    };

    const removeFromCart = async (productId) => {
        try {
            const { data } = await api.delete(`/cart/${productId}`);
            setCart(data);
            toast.success('Removed from cart');
        } catch (error) {
            console.error('Error removing from cart', error);
            toast.error('Failed to remove item');
        }
    };

    const clearCart = async () => {
        try {
            const { data } = await api.delete('/cart');
            setCart(data);
            toast.success('Cart cleared');
        } catch (error) {
            console.error('Error clearing cart', error);
            toast.error('Failed to clear cart');
        }
    };

    useEffect(() => {
        if (currentUser) {
            fetchCart();
        } else {
            setCart(EMPTY_CART);
        }
    }, [currentUser, fetchCart]);

    const value = {
        cart,
        loading,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        fetchCart,
    };

    return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};
