const admin = require('firebase-admin');

const initializeFirebase = () => {
    try {
        if (admin.apps.length > 0) return; // Already initialized
        if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL) {
            admin.initializeApp({
                credential: admin.credential.cert({
                    projectId: process.env.FIREBASE_PROJECT_ID,
                    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                }),
            });
            console.log('Firebase Admin SDK Initialized');
        } else {
            console.warn('Firebase configuration missing. Auth might not work.');
        }
    } catch (error) {
        console.error('Firebase Admin SDK failed to initialize:', error.message);
        console.warn('Auth middleware will fail, but server will stay up.');
    }
};

module.exports = { admin, initializeFirebase };
