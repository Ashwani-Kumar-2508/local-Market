const admin = require('firebase-admin');

const assertSafeAuthConfig = () => {
    if (process.env.NODE_ENV === 'production' && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
        throw new Error(
            'Refusing to start in production with FIREBASE_AUTH_EMULATOR_HOST configured.'
        );
    }
};

const initializeFirebase = () => {
    try {
        assertSafeAuthConfig();
        if (admin.apps.length > 0) return;

        if (process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.NODE_ENV !== 'production') {
            admin.initializeApp({
                projectId: process.env.FIREBASE_PROJECT_ID || 'demo-localshop',
            });
            console.log(`Firebase Admin SDK Initialized (Auth Emulator: ${process.env.FIREBASE_AUTH_EMULATOR_HOST})`);
            return;
        }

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
        if (process.env.NODE_ENV === 'production' && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
            throw error;
        }
        console.error('Firebase Admin SDK failed to initialize:', error.message);
        console.warn('Auth middleware will fail, but server will stay up.');
    }
};

module.exports = { admin, initializeFirebase, assertSafeAuthConfig };
