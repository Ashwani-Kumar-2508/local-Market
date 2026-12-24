import { useState, useEffect, useCallback } from 'react';
import { WishlistContext } from './contexts';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import toast from 'react-hot-toast';

export const WishlistProvider = ({ children }) => {
    const { userData } = useAuth();
    const [wishlist, setWishlist] = useState([]);
    const isCustomer = userData?.role === 'customer';

    const fetchWishlist = useCallback(async () => {
        if (!isCustomer) return;
        try {
            const { data } = await api.get('/wishlist');
            setWishlist(data);
        } catch (error) {
            console.error('Failed to fetch wishlist', error);
        }
    }, [isCustomer]);

    useEffect(() => {
        if (!isCustomer) return;
        let cancelled = false;
        const load = async () => {
            try {
                const { data } = await api.get('/wishlist');
                if (!cancelled) setWishlist(data);
            } catch (error) {
                console.error('Failed to fetch wishlist', error);
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, [isCustomer]);

    const visibleWishlist = isCustomer ? wishlist : [];

    const addToWishlist = async (productId) => {
        if (!userData || userData.role !== 'customer') {
            toast.error('Please login as a customer to use wishlist');
            return false;
        }
        try {
            await api.post('/wishlist', { productId });
            toast.success('Added to wishlist');
            await fetchWishlist();
            return true;
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to add to wishlist');
            return false;
        }
    };

    const removeFromWishlist = async (productId) => {
        try {
            await api.delete(`/wishlist/${productId}`);
            toast.success('Removed from wishlist');
            await fetchWishlist();
            return true;
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to remove from wishlist');
            return false;
        }
    };

    const isInWishlist = (productId) => {
        return visibleWishlist.some(item => (item.product?._id || item.product) === productId);
    };

    return (
        <WishlistContext.Provider value={{ wishlist: visibleWishlist, fetchWishlist, addToWishlist, removeFromWishlist, isInWishlist }}>
            {children}
        </WishlistContext.Provider>
    );
};
