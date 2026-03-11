import { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';
import { useAuth } from './AuthContext';
import toast from 'react-hot-toast';

const WishlistContext = createContext();

export const WishlistProvider = ({ children }) => {
    const { userData } = useAuth();
    const [wishlist, setWishlist] = useState([]);

    const fetchWishlist = async () => {
        if (!userData || userData.role !== 'customer') {
            setWishlist([]);
            return;
        }
        try {
            const { data } = await api.get('/wishlist');
            setWishlist(data);
        } catch (error) {
            console.error('Failed to fetch wishlist', error);
        }
    };

    useEffect(() => {
        fetchWishlist();
    }, [userData]);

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
            toast.error('Failed to remove from wishlist');
            return false;
        }
    };

    const isInWishlist = (productId) => {
        return wishlist.some(item => (item.product?._id || item.product) === productId);
    };

    return (
        <WishlistContext.Provider value={{ wishlist, fetchWishlist, addToWishlist, removeFromWishlist, isInWishlist }}>
            {children}
        </WishlistContext.Provider>
    );
};

export const useWishlist = () => useContext(WishlistContext);
