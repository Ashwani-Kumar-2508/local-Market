import { useEffect, useState, useRef } from 'react';
import { AuthContext } from './contexts';
import { auth, googleProvider } from '../utils/firebase';
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    signInWithPopup
} from 'firebase/auth';
import api from '../services/api';

export const AuthProvider = ({ children }) => {
    const [currentUser, setCurrentUser] = useState(null);
    const [userData, setUserData] = useState(null);
    const [loading, setLoading] = useState(true);
    const suppressAutoSyncRef = useRef(false);

    const signup = async (email, password) => {
        suppressAutoSyncRef.current = true;
        try {
            return await createUserWithEmailAndPassword(auth, email, password);
        } catch (err) {
            suppressAutoSyncRef.current = false;
            throw err;
        }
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
            const token = await user.getIdToken();
            const payload = {
                firebaseId: user.uid,
                email: user.email,
                name: name || user.displayName || user.email?.split('@')[0],
            };

            if (role) payload.role = role;

            const { data } = await api.post('/auth/sync', payload, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setUserData(data);
            return data;
        } catch (error) {
            console.error('Failed to sync with backend', error);
            throw error;
        } finally {
            suppressAutoSyncRef.current = false;
        }
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            setCurrentUser(user);
            if (user) {
                if (!suppressAutoSyncRef.current) {
                    await syncWithBackend(user).catch(() => {});
                }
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
