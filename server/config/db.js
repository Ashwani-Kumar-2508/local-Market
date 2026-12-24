const mongoose = require('mongoose');

const isProductionUri = (uri = '') =>
    uri.startsWith('mongodb+srv://') || uri.includes('.mongodb.net');

const assertSafeDatabaseUri = (uri) => {
    if (!uri) {
        throw new Error('MONGO_URI is not defined. Set a local MongoDB URI for development.');
    }

    const isDev = process.env.NODE_ENV !== 'production';
    const allowRemoteInDev = process.env.ALLOW_ATLAS_DEV === 'true';

    if (isDev && !allowRemoteInDev && isProductionUri(uri)) {
        throw new Error(
            'Refusing to connect local development server to a remote MongoDB Atlas URI. ' +
            'Set MONGO_URI=mongodb://127.0.0.1:27017/localshop_dev (or set ALLOW_ATLAS_DEV=true explicitly if intended).'
        );
    }
};

let connectionPromise = null;

/**
 * Reuse an existing Mongoose connection/promise across serverless invocations
 * while keeping explicit startup failure behavior configurable.
 */
const connectDB = async ({ exitOnFailure = false } = {}) => {
    if (mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }
    if (connectionPromise) {
        return connectionPromise;
    }

    const uri = process.env.MONGO_URI;
    try {
        assertSafeDatabaseUri(uri);
        connectionPromise = mongoose.connect(uri, {
            serverSelectionTimeoutMS: 10000,
            autoIndex: process.env.NODE_ENV !== 'production',
        }).then((conn) => {
            if (process.env.NODE_ENV !== 'test') {
                console.log(`MongoDB Connected: ${conn.connection.host}`);
            }
            return conn.connection;
        }).catch((error) => {
            connectionPromise = null;
            throw error;
        });

        return await connectionPromise;
    } catch (error) {
        connectionPromise = null;
        console.error(`Database Connection Error: ${error.message}`);
        if (exitOnFailure) {
            process.exit(1);
        }
        throw error;
    }
};

const disconnectDB = async () => {
    connectionPromise = null;
    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }
};

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.disconnectDB = disconnectDB;
module.exports.assertSafeDatabaseUri = assertSafeDatabaseUri;
module.exports.isProductionUri = isProductionUri;
