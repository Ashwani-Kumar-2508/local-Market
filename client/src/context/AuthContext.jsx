import { createContext, useContext, useEffect, useState } from 'react';
import { auth, googleProvider } from '../utils/firebase';
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    signInWithPopup
} from 'firebase/auth';
import api from '../services/api';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
    const [currentUser, setCurrentUser] = useState(null);
    const [userData, setUserData] = useState(null);
    const [loading, setLoading] = useState(true);

    const signup = (email, password) => {
        return createUserWithEmailAndPassword(auth, email, password);
    };

    const login = (email, password) => {
        return signInWithEmailAndPassword(auth, email, password);
    };

    const logout = () => {
        return signOut(auth);
    };

    const loginWithGoogle = () => {
        return signInWithPopup(auth, googleProvider);
    };

    const syncWithBackend = async (user, role, name) => {
        try {
            const payload = {
                firebaseId: user.uid,
                email: user.email,
                name: name || user.displayName || user.email?.split('@')[0],
            };
            
            if (role) payload.role = role;

            const { data } = await api.post('/auth/sync', payload);
            setUserData(data);
            return data;
        } catch (error) {
            console.error('Failed to sync with backend', error);
        }
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            setCurrentUser(user);
            if (user) {
                // Automatically sync with backend to get local DB user data
                await syncWithBackend(user);
            } else {
                setUserData(null);
            }
            setLoading(false);
        });

        return unsubscribe;
    }, []);

    const value = {
        currentUser,
        userData,
        loading,
        signup,
        login,
        logout,
        loginWithGoogle,
        syncWithBackend
    };

    return (
        <AuthContext.Provider value={value}>
            {!loading && children}
        </AuthContext.Provider>
    );
};
