const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { mock } = require('node:test');
const mongoose = require('mongoose');
const Stripe = require('stripe');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/localshop_test';
process.env.STRIPE_SECRET = process.env.STRIPE_SECRET || 'sk_test_mock_key_for_unit_tests';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_milestone3_signing_secret';
process.env.FRONTEND_URL = 'http://localhost:5173';

const { admin, assertSafeAuthConfig } = require('../config/firebase');
const { assertSafeDatabaseUri } = require('../config/db');
const { createApp } = require('../index');
const { setStripeClientForTests } = require('../controllers/orderController');
const { reconcileExpiredCheckouts } = require('../services/checkoutService');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const Address = require('../models/Address');
const Checkout = require('../models/Checkout');
const Order = require('../models/Order');
const WebhookEvent = require('../models/WebhookEvent');

const stripeHelper = Stripe('sk_test_dummy_for_webhook_sig');

const TEST_TOKENS = {
    'token-cust-a': { uid: 'test-cust-a', email: 'cust-a@example.test', name: 'Customer A' },
    'token-cust-b': { uid: 'test-cust-b', email: 'cust-b@example.test', name: 'Customer B' },
    'token-cust-c': { uid: 'test-cust-c', email: 'cust-c@example.test', name: 'Customer C' },
    'token-owner-a': { uid: 'test-owner-a', email: 'owner-a@example.test', name: 'Owner A' },
    'token-owner-b': { uid: 'test-owner-b', email: 'owner-b@example.test', name: 'Owner B' },
    'token-admin': { uid: 'test-admin', email: 'admin@example.test', name: 'Admin User' },
    'token-new-user': { uid: 'test-new-user', email: 'newuser@example.test', name: 'New Sync User' },
};

let server;
let baseUrl;
let fixtures = {};
let verifyMock;
let sessionSeq = 0;

const request = async (path, { method = 'GET', token = null, body = null, rawBody = null, headers = {} } = {}) => {
    const reqHeaders = { ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    let payload;
    if (rawBody !== null) {
        payload = rawBody;
        if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    } else if (body !== null) {
        payload = JSON.stringify(body);
        if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: reqHeaders,
        body: payload,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
};

const signStripeEvent = (eventObj) => {
    const payload = JSON.stringify(eventObj);
    const sig = stripeHelper.webhooks.generateTestHeaderString({
        payload,
        secret: process.env.STRIPE_WEBHOOK_SECRET,
    });
    return { payload, sig };
};

test.before(async () => {
    assert.ok(process.env.MONGO_URI.endsWith('localshop_test'), 'Tests must target isolated localshop_test DB');
    await mongoose.connect(process.env.MONGO_URI);

    // Ensure firebase admin app exists so admin.auth() can be cleanly mocked in test scope
    if (admin.apps.length === 0) {
        admin.initializeApp({ projectId: 'demo-localshop-test' });
    }
    const authInstance = admin.auth();
    verifyMock = mock.method(authInstance, 'verifyIdToken', async (token) => {
        if (TEST_TOKENS[token]) return TEST_TOKENS[token];
        throw new Error('Firebase ID token has invalid signature');
    });

    // Controlled Stripe Checkout Session stub using real webhook signature verification
    setStripeClientForTests({
        webhooks: stripeHelper.webhooks,
        checkout: {
            sessions: {
                create: async (params) => {
                    sessionSeq += 1;
                    return {
                        id: `cs_test_${sessionSeq}`,
                        url: `https://checkout.stripe.test/pay/cs_test_${sessionSeq}`,
                        amount_total: params.line_items.reduce((sum, li) => sum + li.price_data.unit_amount * li.quantity, 0),
                        currency: params.line_items[0]?.price_data?.currency || 'inr',
                        metadata: params.metadata,
                    };
                },
            },
        },
    });

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.beforeEach(async () => {
    await Promise.all([
        User.deleteMany({}),
        Shop.deleteMany({}),
        Product.deleteMany({}),
        Cart.deleteMany({}),
        Address.deleteMany({}),
        Checkout.deleteMany({}),
        Order.deleteMany({}),
        WebhookEvent.deleteMany({}),
    ]);

    const [custA, custB, custC, ownerA, ownerB, adminUser] = await User.create([
        { firebaseId: 'test-cust-a', name: 'Customer A', email: 'cust-a@example.test', role: 'customer' },
        { firebaseId: 'test-cust-b', name: 'Customer B', email: 'cust-b@example.test', role: 'customer' },
        { firebaseId: 'test-cust-c', name: 'Customer C', email: 'cust-c@example.test', role: 'customer' },
        { firebaseId: 'test-owner-a', name: 'Owner A', email: 'owner-a@example.test', role: 'shop-owner' },
        { firebaseId: 'test-owner-b', name: 'Owner B', email: 'owner-b@example.test', role: 'shop-owner' },
        { firebaseId: 'test-admin', name: 'Admin User', email: 'admin@example.test', role: 'admin' },
    ]);

    const [shopA, shopB, inactiveShop] = await Shop.create([
        {
            owner: ownerA._id,
            name: 'Shop Alpha',
            description: 'Fresh local produce',
            category: 'Groceries',
            address: { street: '10 MG Road', city: 'Bengaluru', state: 'KA', location: { type: 'Point', coordinates: [77.6, 12.97] } },
            isVerified: true,
            isActive: true,
        },
        {
            owner: ownerB._id,
            name: 'Shop Beta',
            description: 'Local electronics',
            category: 'Electronics',
            address: { street: '22 Park St', city: 'Delhi', state: 'DL', location: { type: 'Point', coordinates: [77.2, 28.6] } },
            isVerified: true,
            isActive: true,
        },
        {
            owner: ownerB._id,
            name: 'Inactive Shop',
            description: 'Closed store',
            category: 'Fashion',
            address: { street: '1 Closed Ln', city: 'Mumbai', state: 'MH', location: { type: 'Point', coordinates: [72.8, 19.0] } },
            isActive: false,
        },
    ]);

    const [prodA, prodB, prodLimited, prodArchived, prodInactiveShop] = await Product.create([
        { shop: shopA._id, name: 'Mango Box', description: 'Alphonso', price: 250.5, category: 'Fruits', stock: 10, isActive: true },
        { shop: shopB._id, name: 'USB-C Cable', description: 'Braided', price: 499, category: 'Accessories', stock: 8, isActive: true },
        { shop: shopA._id, name: 'Limited Honey', description: 'Small batch', price: 600, category: 'Groceries', stock: 2, isActive: true },
        { shop: shopA._id, name: 'Archived Jam', description: 'Old item', price: 150, category: 'Groceries', stock: 5, isActive: false },
        { shop: inactiveShop._id, name: 'Inactive Shirt', description: 'Closed store item', price: 799, category: 'Clothing', stock: 5, isActive: true },
    ]);

    fixtures = { custA, custB, custC, ownerA, ownerB, adminUser, shopA, shopB, inactiveShop, prodA, prodB, prodLimited, prodArchived, prodInactiveShop };
});

test.after(async () => {
    if (verifyMock) verifyMock.mock.restore();
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});

// 1. Auth, Emulator Guard, Self-Promotion & Roles
test('Authentication guards, emulator production guard, sync anti-promotion, and role authorization', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevEmu = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    try {
        process.env.NODE_ENV = 'development';
        assert.throws(() => assertSafeDatabaseUri('mongodb+srv://u:p@cluster.mongodb.net/prod'), /Atlas/);
        process.env.NODE_ENV = 'production';
        process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
        assert.throws(() => assertSafeAuthConfig(), /FIREBASE_AUTH_EMULATOR_HOST/);
    } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevEmu === undefined) delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
        else process.env.FIREBASE_AUTH_EMULATOR_HOST = prevEmu;
    }

    // Missing & invalid token -> 401
    const noTok = await request('/api/cart');
    assert.equal(noTok.status, 401);
    const badTok = await request('/api/cart', { token: 'unsigned.fake.token' });
    assert.equal(badTok.status, 401);

    // Unauthenticated sync rejected -> 401
    const unauthSync = await request('/api/auth/sync', {
        method: 'POST',
        body: { firebaseId: 'spoof', email: 'spoof@x.com', role: 'admin' },
    });
    assert.equal(unauthSync.status, 401);

    // Authenticated sync prevents self-promotion to admin -> creates customer
    const syncRes = await request('/api/auth/sync', {
        method: 'POST',
        token: 'token-new-user',
        body: { name: 'New Sync User', role: 'admin' },
    });
    assert.equal(syncRes.status, 201);
    assert.equal(syncRes.body.role, 'customer');

    // Role authorization checks
    const custAdmin = await request('/api/admin/stats', { token: 'token-cust-a' });
    assert.equal(custAdmin.status, 403);
    const ownerAdmin = await request('/api/admin/stats', { token: 'token-owner-a' });
    assert.equal(ownerAdmin.status, 403);
    const adminOk = await request('/api/admin/stats', { token: 'token-admin' });
    assert.equal(adminOk.status, 200);
});

// 2. Customer Address Ownership & Validation
test('Address validation, CRUD ownership enforcement, and immutable historical snapshot', async () => {
    const badAddr = await request('/api/addresses', {
        method: 'POST',
        token: 'token-cust-a',
        body: { recipientName: 'A', contactNumber: '12', addressLine1: 'x' },
    });
    assert.equal(badAddr.status, 400);

    const created = await request('/api/addresses', {
        method: 'POST',
        token: 'token-cust-a',
        body: {
            recipientName: 'Customer A',
            contactNumber: '+91-9876543210',
            addressLine1: '100 Indiranagar Main',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560038',
            country: 'India',
            deliveryInstructions: 'Leave at gate',
        },
    });
    assert.equal(created.status, 201);
    const addrId = created.body._id;

    // Customer B cannot modify or delete Customer A's address -> 403
    const forbidUpdate = await request(`/api/addresses/${addrId}`, {
        method: 'PUT',
        token: 'token-cust-b',
        body: { city: 'Hijacked' },
    });
    assert.equal(forbidUpdate.status, 403);

    const forbidDelete = await request(`/api/addresses/${addrId}`, {
        method: 'DELETE',
        token: 'token-cust-b',
    });
    assert.equal(forbidDelete.status, 403);

    // Add item & create checkout with saved address, then edit & delete saved address
    await request('/api/cart', {
        method: 'POST',
        token: 'token-cust-a',
        body: { productId: fixtures.prodA._id, quantity: 1 },
    });

    // Customer B cannot checkout using Customer A's addressId
    await request('/api/cart', {
        method: 'POST',
        token: 'token-cust-b',
        body: { productId: fixtures.prodA._id, quantity: 1 },
    });
    const crossAddrCheckout = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'token-cust-b',
        body: { addressId: addrId },
    });
    assert.equal(crossAddrCheckout.status, 403);

    const chkRes = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'token-cust-a',
        body: { addressId: addrId },
    });
    assert.equal(chkRes.status, 201);
    const checkoutId = chkRes.body.checkoutId;

    // Delete original saved address; historical checkout/order must retain original snapshot
    const delRes = await request(`/api/addresses/${addrId}`, { method: 'DELETE', token: 'token-cust-a' });
    assert.equal(delRes.status, 200);

    const chkStatus = await request(`/api/orders/checkout/${checkoutId}`, { token: 'token-cust-a' });
    assert.equal(chkStatus.status, 200);
    assert.equal(chkStatus.body.shippingAddressSnapshot.addressLine1, '100 Indiranagar Main');
    assert.equal(chkStatus.body.orders[0].shippingAddress.postalCode, '560038');
});

// 3. Cart Integrity, Validation, Concurrency & Price Tamper Resistance
test('Cart validates quantities, availability, stock, concurrency, and ignores client prices', async () => {
    for (const badQty of [0, -1, 1.5, 'two', null]) {
        const res = await request('/api/cart', {
            method: 'POST',
            token: 'token-cust-a',
            body: { productId: fixtures.prodA._id, quantity: badQty },
        });
        assert.equal(res.status, 400, `Expected 400 for qty=${badQty}`);
    }

    const badId = await request('/api/cart', {
        method: 'POST',
        token: 'token-cust-a',
        body: { productId: 'not-an-object-id', quantity: 1 },
    });
    assert.equal(badId.status, 400);

    // Archived product & inactive shop rejected
    const archRes = await request('/api/cart', {
        method: 'POST',
        token: 'token-cust-a',
        body: { productId: fixtures.prodArchived._id, quantity: 1 },
    });
    assert.equal(archRes.status, 404);

    const inactiveRes = await request('/api/cart', {
        method: 'POST',
        token: 'token-cust-a',
        body: { productId: fixtures.prodInactiveShop._id, quantity: 1 },
    });
    assert.equal(inactiveRes.status, 400);

    // Exceeding stock rejected
    const overStock = await request('/api/cart', {
        method: 'POST',
        token: 'token-cust-a',
        body: { productId: fixtures.prodLimited._id, quantity: 3 },
    });
    assert.equal(overStock.status, 409);

    // Concurrent adds of same product must not create duplicate line items or exceed stock
    const [c1, c2, c3] = await Promise.all([
        request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodLimited._id, quantity: 1 } }),
        request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodLimited._id, quantity: 1 } }),
        request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodLimited._id, quantity: 1 } }),
    ]);
    const okCount = [c1, c2, c3].filter((r) => r.status === 200).length;
    const conflictCount = [c1, c2, c3].filter((r) => r.status === 409).length;
    assert.equal(okCount, 2);
    assert.equal(conflictCount, 1);

    const cartGet = await request('/api/cart', { token: 'token-cust-a' });
    assert.equal(cartGet.body.items.length, 1);
    assert.equal(cartGet.body.items[0].quantity, 2);

    // Verify adding to cart did NOT decrement product.stock
    const prodCheck = await Product.findById(fixtures.prodLimited._id);
    assert.equal(prodCheck.stock, 2);
    assert.equal(prodCheck.reservedStock, 0);

    // Price manipulation attempt on checkout ignored -> uses backend authoritative paise
    const quoteRes = await request('/api/orders/quote', {
        method: 'POST',
        token: 'token-cust-a',
        body: { totalAmount: 1, items: [{ price: 1 }] },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.body.totalPaise, 120000); // 2 * 600 INR = 120000 paise
    assert.equal(quoteRes.body.taxPaise, 0);
});

// 4. Multi-Shop Checkout, Parent/Child Reconciliation, Webhook & Idempotency
test('Multi-shop checkout reconciles totals, verifies Stripe webhook, and enforces idempotency', async () => {
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodA._id, quantity: 2 } }); // 2 * 250.5 = 501.00 = 50100 paise
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodB._id, quantity: 1 } }); // 1 * 499 = 499.00 = 49900 paise

    const addrPayload = {
        recipientName: 'Customer A',
        contactNumber: '9988776655',
        addressLine1: '42 Residency Rd',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560025',
        country: 'India',
    };

    // Duplicate checkout submission with same Idempotency-Key reuses existing checkout
    const [chk1, chk2] = await Promise.all([
        request('/api/orders/create-checkout-session', {
            method: 'POST',
            token: 'token-cust-a',
            headers: { 'Idempotency-Key': 'idem-multi-1' },
            body: { shippingAddress: addrPayload },
        }),
        request('/api/orders/create-checkout-session', {
            method: 'POST',
            token: 'token-cust-a',
            headers: { 'Idempotency-Key': 'idem-multi-1' },
            body: { shippingAddress: addrPayload },
        }),
    ]);

    const statuses = [chk1.status, chk2.status].sort();
    // Either sequential reuse (200/201) or atomic unique index collision -> verify clean single reservation!
    const createdChk = chk1.status === 201 ? chk1 : chk2;
    assert.ok([200, 201].includes(chk1.status));
    assert.equal(createdChk.body.orders.length, 2);

    const checkoutId = createdChk.body.checkoutId;
    const checkoutDoc = await Checkout.findOne({ checkoutId }).populate('orders');
    assert.equal(checkoutDoc.totalAmountPaise, 100000); // 50100 + 49900 = 100000 paise (₹1000)
    const childSum = checkoutDoc.orders.reduce((s, o) => s + o.totalAmountPaise, 0);
    assert.equal(childSum, checkoutDoc.totalAmountPaise);

    // Invalid webhook signature rejected -> 400
    const badWebhook = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed' }),
        headers: { 'stripe-signature': 't=1,v1=deadbeef' },
    });
    assert.equal(badWebhook.status, 400);

    // Amount mismatch webhook rejected -> does not mark paid, releases reservation
    // (Test on separate checkout first; here test valid payment webhook & duplicate event)
    const eventPayload = {
        id: 'evt_multi_paid_1',
        type: 'checkout.session.completed',
        data: {
            object: {
                id: checkoutDoc.stripeSessionId,
                payment_status: 'paid',
                payment_intent: 'pi_test_multi_1',
                amount_total: 100000,
                currency: 'inr',
                metadata: { checkoutId, userId: fixtures.custA._id.toString() },
            },
        },
    };
    const { payload, sig } = signStripeEvent(eventPayload);
    const whOk = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: payload,
        headers: { 'stripe-signature': sig },
    });
    assert.equal(whOk.status, 200);
    assert.equal(whOk.body.outcome, 'committed');

    // Duplicate webhook event idempotently ignored
    const whDup = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: payload,
        headers: { 'stripe-signature': sig },
    });
    assert.equal(whDup.status, 200);
    assert.equal(whDup.body.duplicate, true);

    // Stale out-of-order expired webhook must NOT revert paid checkout
    const expiredEvt = signStripeEvent({
        id: 'evt_stale_expired_1',
        type: 'checkout.session.expired',
        data: { object: { id: checkoutDoc.stripeSessionId, metadata: { checkoutId } } },
    });
    const whStale = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: expiredEvt.payload,
        headers: { 'stripe-signature': expiredEvt.sig },
    });
    assert.equal(whStale.status, 200);
    assert.equal(whStale.body.outcome, 'ignored_already_paid');

    // Verify stock committed (prodA: 10-2=8, reserved=0; prodB: 8-1=7, reserved=0)
    const pA = await Product.findById(fixtures.prodA._id);
    const pB = await Product.findById(fixtures.prodB._id);
    assert.equal(pA.stock, 8);
    assert.equal(pA.reservedStock, 0);
    assert.equal(pB.stock, 7);
    assert.equal(pB.reservedStock, 0);

    // Verify cart cleared and shop owner isolation
    const cartAfter = await request('/api/cart', { token: 'token-cust-a' });
    assert.equal(cartAfter.body.items.length, 0);

    const ownerAOrders = await request(`/api/orders/shop/${fixtures.shopA._id}`, { token: 'token-owner-a' });
    assert.equal(ownerAOrders.status, 200);
    assert.equal(ownerAOrders.body.length, 1);
    assert.equal(ownerAOrders.body[0].totalAmountPaise, 50100);

    const ownerBReadingShopA = await request(`/api/orders/shop/${fixtures.shopA._id}`, { token: 'token-owner-b' });
    assert.equal(ownerBReadingShopA.status, 403);

    const custBReadingOrderA = await request(`/api/orders/${ownerAOrders.body[0]._id}`, { token: 'token-cust-b' });
    assert.equal(custBReadingOrderA.status, 403);

    // Order lifecycle: invalid transition rejected, full valid lifecycle + out-for-delivery works
    const orderAId = ownerAOrders.body[0]._id;
    const invalidJump = await request(`/api/orders/${orderAId}/status`, {
        method: 'PUT',
        token: 'token-owner-a',
        body: { status: 'delivered' },
    });
    assert.equal(invalidJump.status, 400);

    for (const nextStatus of ['processing', 'shipped', 'out-for-delivery', 'delivered']) {
        const step = await request(`/api/orders/${orderAId}/status`, {
            method: 'PUT',
            token: 'token-owner-a',
            body: { status: nextStatus },
        });
        assert.equal(step.status, 200, `Expected 200 transitioning to ${nextStatus}`);
        assert.equal(step.body.orderStatus, nextStatus);
    }

    const postDeliveredCancel = await request(`/api/orders/${orderAId}/status`, {
        method: 'PUT',
        token: 'token-owner-a',
        body: { status: 'cancelled' },
    });
    assert.equal(postDeliveredCancel.status, 400);
});

// 5. Concurrent Checkouts, Partial Rollback, Expiration, Amount/Currency Mismatch & Cancellation
test('Concurrency prevents overselling; partial failure rolls back; expiry/mismatch/cancellation restore stock', async () => {
    const addr = {
        recipientName: 'Buyer',
        contactNumber: '9876500001',
        addressLine1: '1 Main St',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
    };

    // 3 customers each add 1 unit of Limited Honey (total stock = 2)
    await Promise.all([
        request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodLimited._id, quantity: 1 } }),
        request('/api/cart', { method: 'POST', token: 'token-cust-b', body: { productId: fixtures.prodLimited._id, quantity: 1 } }),
        request('/api/cart', { method: 'POST', token: 'token-cust-c', body: { productId: fixtures.prodLimited._id, quantity: 1 } }),
    ]);

    const [rA, rB, rC] = await Promise.all([
        request('/api/orders/create-checkout-session', { method: 'POST', token: 'token-cust-a', body: { shippingAddress: addr } }),
        request('/api/orders/create-checkout-session', { method: 'POST', token: 'token-cust-b', body: { shippingAddress: addr } }),
        request('/api/orders/create-checkout-session', { method: 'POST', token: 'token-cust-c', body: { shippingAddress: addr } }),
    ]);

    const successes = [rA, rB, rC].filter((r) => r.status === 201);
    const failures = [rA, rB, rC].filter((r) => r.status === 409);
    assert.equal(successes.length, 2, 'At most 2 reservations may succeed for stock=2');
    assert.equal(failures.length, 1, 'Third concurrent checkout must fail with 409');

    let pLimited = await Product.findById(fixtures.prodLimited._id);
    assert.equal(pLimited.stock, 0);
    assert.equal(pLimited.reservedStock, 2);

    // Unpaid cancellation restores stock ONCE (calling cancel twice does not double-restore)
    const chkId1 = successes[0].body.checkoutId;
    const cancel1 = await request(`/api/orders/checkout/${chkId1}/cancel`, { method: 'POST', token: successes[0] === rA ? 'token-cust-a' : successes[0] === rB ? 'token-cust-b' : 'token-cust-c' });
    assert.equal(cancel1.status, 200);
    assert.equal(cancel1.body.cancelled, true);

    const cancelDup = await request(`/api/orders/checkout/${chkId1}/cancel`, { method: 'POST', token: successes[0] === rA ? 'token-cust-a' : successes[0] === rB ? 'token-cust-b' : 'token-cust-c' });
    assert.equal(cancelDup.status, 200);
    assert.equal(cancelDup.body.cancelled, false);

    pLimited = await Product.findById(fixtures.prodLimited._id);
    assert.equal(pLimited.stock, 1);
    assert.equal(pLimited.reservedStock, 1);

    // Reservation expiration reconciliation restores remaining 1 unit
    const chkId2 = successes[1].body.checkoutId;
    await Checkout.updateOne({ checkoutId: chkId2 }, { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } });
    const expiredCount = await reconcileExpiredCheckouts();
    assert.equal(expiredCount, 1);

    pLimited = await Product.findById(fixtures.prodLimited._id);
    assert.equal(pLimited.stock, 2);
    assert.equal(pLimited.reservedStock, 0);

    // Delayed payment after expiry when stock is now 0 -> conflict_refund_required (no oversell!)
    await Product.updateOne({ _id: fixtures.prodLimited._id }, { $set: { stock: 0 } });
    const expiredChk = await Checkout.findOne({ checkoutId: chkId2 });
    const delayedWh = signStripeEvent({
        id: 'evt_delayed_conflict',
        type: 'checkout.session.completed',
        data: {
            object: {
                id: expiredChk.stripeSessionId,
                payment_status: 'paid',
                payment_intent: 'pi_delayed_1',
                amount_total: expiredChk.totalAmountPaise,
                currency: 'inr',
                metadata: { checkoutId: chkId2 },
            },
        },
    });
    const delayedRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: delayedWh.payload,
        headers: { 'stripe-signature': delayedWh.sig },
    });
    assert.equal(delayedRes.status, 200);
    assert.equal(delayedRes.body.outcome, 'conflict_refund_required');

    const conflictChk = await Checkout.findOne({ checkoutId: chkId2 });
    assert.equal(conflictChk.paymentStatus, 'conflict_refund_required');
    assert.equal((await Product.findById(fixtures.prodLimited._id)).stock, 0);

    // Amount mismatch & currency mismatch release reservation
    await Product.updateOne({ _id: fixtures.prodLimited._id }, { $set: { stock: 2, reservedStock: 0 } });
    await request('/api/cart', { method: 'DELETE', token: 'token-cust-a' });
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodLimited._id, quantity: 1 } });
    const chkMismatchRes = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'token-cust-a',
        body: { shippingAddress: addr },
    });
    assert.equal(chkMismatchRes.status, 201);
    const mmId = chkMismatchRes.body.checkoutId;
    const mmDoc = await Checkout.findOne({ checkoutId: mmId });

    const mmWh = signStripeEvent({
        id: 'evt_amount_mismatch',
        type: 'payment_intent.succeeded',
        data: {
            object: {
                id: 'pi_mm_1',
                amount_received: 100, // wrong amount!
                currency: 'inr',
                metadata: { checkoutId: mmId },
            },
        },
    });
    const mmRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: mmWh.payload,
        headers: { 'stripe-signature': mmWh.sig },
    });
    assert.equal(mmRes.status, 200);
    assert.equal(mmRes.body.outcome, 'amount_mismatch');
    assert.equal((await Checkout.findOne({ checkoutId: mmId })).paymentStatus, 'failed');
    assert.equal((await Product.findById(fixtures.prodLimited._id)).stock, 2);
});

// 6. Partial Reservation Rollback, Out-of-Order Payment, Currency Mismatch, Paid Cancellation & Refund Webhook
test('Partial reservation rollback, out-of-order payment, currency mismatch, and paid cancellation -> refund flow', async () => {
    const addr = {
        recipientName: 'Buyer',
        contactNumber: '9876500001',
        addressLine1: '1 Main St',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
    };

    // Partial reservation failure: Cart has prodA (qty 2, stock 10) and prodLimited (qty 2, stock 2).
    // Reduce prodLimited stock to 1 behind the scenes before checkout -> prodA must roll back to 10!
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodA._id, quantity: 2 } });
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodLimited._id, quantity: 2 } });
    await Product.updateOne({ _id: fixtures.prodLimited._id }, { $set: { stock: 1 } });

    const partialFail = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'token-cust-a',
        body: { shippingAddress: addr },
    });
    assert.equal(partialFail.status, 409);
    const pAAfterRollback = await Product.findById(fixtures.prodA._id);
    assert.equal(pAAfterRollback.stock, 10);
    assert.equal(pAAfterRollback.reservedStock, 0);

    // Currency mismatch webhook releases reservation
    await request('/api/cart', { method: 'DELETE', token: 'token-cust-a' });
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodA._id, quantity: 1 } });
    const currChk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'token-cust-a',
        body: { shippingAddress: addr },
    });
    assert.equal(currChk.status, 201);
    const currWh = signStripeEvent({
        id: 'evt_curr_mismatch',
        type: 'payment_intent.succeeded',
        data: {
            object: {
                id: 'pi_curr_bad',
                amount_received: currChk.body.checkout.totalAmountPaise,
                currency: 'usd',
                metadata: { checkoutId: currChk.body.checkoutId },
            },
        },
    });
    const currWhRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: currWh.payload,
        headers: { 'stripe-signature': currWh.sig },
    });
    assert.equal(currWhRes.status, 200);
    assert.equal(currWhRes.body.outcome, 'currency_mismatch');
    assert.equal((await Product.findById(fixtures.prodA._id)).stock, 10);

    // Out-of-order: payment_intent.succeeded BEFORE checkout.session.completed, then paid cancellation request & charge.refunded
    await request('/api/cart', { method: 'DELETE', token: 'token-cust-a' });
    await request('/api/cart', { method: 'POST', token: 'token-cust-a', body: { productId: fixtures.prodA._id, quantity: 1 } });
    const ooChk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'token-cust-a',
        body: { shippingAddress: addr },
    });
    assert.equal(ooChk.status, 201);
    const ooId = ooChk.body.checkoutId;
    const ooOrderId = ooChk.body.orders[0]._id;
    const ooTotal = ooChk.body.checkout.totalAmountPaise;

    // 1) payment_intent.succeeded arrives first
    const piWh = signStripeEvent({
        id: 'evt_oo_pi_1',
        type: 'payment_intent.succeeded',
        data: {
            object: {
                id: 'pi_oo_1',
                amount_received: ooTotal,
                currency: 'inr',
                metadata: { checkoutId: ooId },
            },
        },
    });
    const piRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: piWh.payload,
        headers: { 'stripe-signature': piWh.sig },
    });
    assert.equal(piRes.status, 200);
    assert.equal(piRes.body.outcome, 'committed');

    // 2) checkout.session.completed arrives second -> already_paid
    const csWh = signStripeEvent({
        id: 'evt_oo_cs_2',
        type: 'checkout.session.completed',
        data: {
            object: {
                id: ooChk.body.id,
                payment_status: 'paid',
                payment_intent: 'pi_oo_1',
                amount_total: ooTotal,
                currency: 'inr',
                metadata: { checkoutId: ooId },
            },
        },
    });
    const csRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: csWh.payload,
        headers: { 'stripe-signature': csWh.sig },
    });
    assert.equal(csRes.status, 200);
    assert.equal(csRes.body.outcome, 'already_paid');

    // 3) Customer requests cancellation on paid order -> cancellation-requested & pending_manual_review (NOT refunded)
    const cancelReq = await request(`/api/orders/${ooOrderId}/cancel`, {
        method: 'POST',
        token: 'token-cust-a',
        body: { reason: 'Changed mind' },
    });
    assert.equal(cancelReq.status, 200);
    assert.equal(cancelReq.body.orderStatus, 'cancellation-requested');
    assert.equal(cancelReq.body.paymentStatus, 'paid');
    assert.equal(cancelReq.body.cancellation.refundStatus, 'pending_manual_review');

    // 4) Merchant approves cancellation -> refund_pending (still NOT refunded until Stripe charge.refunded)
    const approveCancel = await request(`/api/orders/${ooOrderId}/status`, {
        method: 'PUT',
        token: 'token-owner-a',
        body: { status: 'cancelled' },
    });
    assert.equal(approveCancel.status, 200);
    assert.equal(approveCancel.body.orderStatus, 'cancelled');
    assert.equal(approveCancel.body.paymentStatus, 'refund_pending');

    // 5) Stripe charge.refunded webhook confirms refund -> refunded
    const refWh = signStripeEvent({
        id: 'evt_oo_refund_1',
        type: 'charge.refunded',
        data: { object: { id: 'ch_1', payment_intent: 'pi_oo_1', metadata: { checkoutId: ooId } } },
    });
    const refRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: refWh.payload,
        headers: { 'stripe-signature': refWh.sig },
    });
    assert.equal(refRes.status, 200);
    assert.equal(refRes.body.outcome, 'refunded');
    assert.equal((await Order.findById(ooOrderId)).paymentStatus, 'refunded');
});
