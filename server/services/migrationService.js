const mongoose = require('mongoose');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Checkout = require('../models/Checkout');
const Cart = require('../models/Cart');
const Address = require('../models/Address');
const WebhookEvent = require('../models/WebhookEvent');
const AuditLog = require('../models/AuditLog');
const Wishlist = require('../models/Wishlist');
const Review = require('../models/Review');
const { toPaise } = require('./pricingService');

/**
 * Idempotent, non-destructive compatibility migration for pre-Milestone 3/4 legacy documents.
 * Backfills absent defaults on stored documents so filtered queries and aggregations never miss
 * or misclassify legacy records, and ensures all model indexes are synced.
 */
const migrateLegacyDocuments = async () => {
    const summary = {
        usersUpdated: 0,
        shopsUpdated: 0,
        productsUpdated: 0,
        ordersUpdated: 0,
        indexesSynced: [],
    };

    // 1. Legacy Users missing status
    const userRes = await User.updateMany(
        { $or: [{ status: { $exists: false } }, { status: null }] },
        { $set: { status: 'active', suspensionReason: '', suspendedAt: null } }
    );
    summary.usersUpdated = userRes.modifiedCount || 0;

    // 2. Legacy Shops missing Milestone 4 registration/moderation fields
    const shopRes = await Shop.updateMany(
        {
            $or: [
                { registrationStatus: { $exists: false } },
                { registrationStatus: null },
                { isActive: { $exists: false } },
                { isPaused: { $exists: false } },
                { 'fulfilmentOptions.pickup': { $exists: false } },
            ],
        },
        [
            {
                $set: {
                    registrationStatus: { $ifNull: ['$registrationStatus', 'approved'] },
                    isActive: { $ifNull: ['$isActive', true] },
                    isPaused: { $ifNull: ['$isPaused', false] },
                    fulfilmentOptions: {
                        $ifNull: ['$fulfilmentOptions', { pickup: true, delivery: true }],
                    },
                },
            },
        ],
        { updatePipeline: true }
    );
    summary.shopsUpdated = shopRes.modifiedCount || 0;

    // 3. Legacy Products missing stock-reservation / archival fields
    const prodRes = await Product.updateMany(
        {
            $or: [
                { isActive: { $exists: false } },
                { reservedStock: { $exists: false } },
                { lowStockThreshold: { $exists: false } },
                { pendingReservations: { $exists: false } },
            ],
        },
        [
            {
                $set: {
                    isActive: { $ifNull: ['$isActive', true] },
                    reservedStock: { $ifNull: ['$reservedStock', 0] },
                    lowStockThreshold: { $ifNull: ['$lowStockThreshold', 5] },
                    pendingReservations: { $ifNull: ['$pendingReservations', []] },
                },
            },
        ],
        { updatePipeline: true }
    );
    summary.productsUpdated = prodRes.modifiedCount || 0;

    // 4. Legacy Orders missing currency / integer paise / refund tracking fields
    const legacyOrders = await Order.find({
        $or: [
            { totalAmountPaise: { $exists: false } },
            { totalAmountPaise: null },
            { currency: { $exists: false } },
            { refundedAmountPaise: { $exists: false } },
        ],
    });
    for (const order of legacyOrders) {
        const computedPaise =
            order.totalAmountPaise !== null && order.totalAmountPaise !== undefined
                ? order.totalAmountPaise
                : toPaise(order.totalAmount || 0);
        order.currency = order.currency || 'inr';
        order.totalAmountPaise = computedPaise;
        order.subtotalPaise = order.subtotalPaise ?? computedPaise;
        order.refundedAmountPaise = order.refundedAmountPaise ?? 0;
        if (!order.cancellation || !order.cancellation.refundStatus) {
            order.cancellation = { ...(order.cancellation || {}), refundStatus: 'none' };
        }
        await order.save();
        summary.ordersUpdated += 1;
    }

    // 5. Ensure all schema indexes exist cleanly without destructively dropping data
    const models = [User, Shop, Product, Order, Checkout, Cart, Address, WebhookEvent, AuditLog, Wishlist, Review];
    for (const Model of models) {
        await Model.createIndexes();
        summary.indexesSynced.push(Model.modelName);
    }

    return summary;
};

if (require.main === module) {
    require('dotenv').config();
    const { connectDB, disconnectDB } = require('../config/db');
    connectDB({ exitOnFailure: true })
        .then(async () => {
            const res = await migrateLegacyDocuments();
            console.log('Migration complete:', JSON.stringify(res));
            await disconnectDB();
            process.exit(0);
        })
        .catch((err) => {
            console.error('Migration failed:', err.message);
            process.exit(1);
        });
}

module.exports = { migrateLegacyDocuments };
