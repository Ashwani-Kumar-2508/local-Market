const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { mock } = require('node:test');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/localshop_test';
process.env.STRIPE_SECRET = process.env.STRIPE_SECRET || 'sk_test_mock_key_for_unit_tests';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_milestone4_signing_secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.LOCAL_UPLOAD_DIR = path.join(os.tmpdir(), `localshop-test-uploads-${process.pid}`);

const { admin } = require('../config/firebase');
const { createApp } = require('../index');
const { setStripeClientForTests } = require('../controllers/orderController');
const { assertSafeStorageConfig } = require('../services/storageService');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const Address = require('../models/Address');
const Checkout = require('../models/Checkout');
const Order = require('../models/Order');
const AuditLog = require('../models/AuditLog');
const WebhookEvent = require('../models/WebhookEvent');

const TEST_TOKENS = {
    'm4-cust-a': { uid: 'm4-cust-a', email: 'm4-custa@example.test', name: 'Customer A' },
    'm4-owner-a': { uid: 'm4-owner-a', email: 'm4-ownera@example.test', name: 'Owner A' },
    'm4-owner-b': { uid: 'm4-owner-b', email: 'm4-ownerb@example.test', name: 'Owner B' },
    'm4-admin': { uid: 'm4-admin', email: 'm4-admin@example.test', name: 'Admin' },
};

let server;
let baseUrl;
let verifyMock;
let fixtures = {};
let sessionSeq = 100;

const request = async (urlPath, { method = 'GET', token = null, body = null } = {}) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (body !== null) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: payload });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
};

const VALID_PNG_BYTES = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);

test.before(async () => {
    assert.ok(process.env.MONGO_URI.endsWith('localshop_test'));
    await mongoose.connect(process.env.MONGO_URI);

    if (admin.apps.length === 0) {
        admin.initializeApp({ projectId: 'demo-localshop-test' });
    }
    verifyMock = mock.method(admin.auth(), 'verifyIdToken', async (token) => {
        if (TEST_TOKENS[token]) return TEST_TOKENS[token];
        throw new Error('Invalid token');
    });

    setStripeClientForTests({
        checkout: {
            sessions: {
                create: async (params) => {
                    sessionSeq += 1;
                    return {
                        id: `cs_m4_${sessionSeq}`,
                        url: `https://checkout.stripe.test/pay/cs_m4_${sessionSeq}`,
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
        AuditLog.deleteMany({}),
        WebhookEvent.deleteMany({}),
    ]);

    const [custA, ownerA, ownerB, adminUser] = await User.create([
        { firebaseId: 'm4-cust-a', name: 'Customer A', email: 'm4-custa@example.test', role: 'customer' },
        { firebaseId: 'm4-owner-a', name: 'Owner A', email: 'm4-ownera@example.test', role: 'shop-owner' },
        { firebaseId: 'm4-owner-b', name: 'Owner B', email: 'm4-ownerb@example.test', role: 'shop-owner' },
        { firebaseId: 'm4-admin', name: 'Admin', email: 'm4-admin@example.test', role: 'admin' },
    ]);

    const shopA = await Shop.create({
        owner: ownerA._id,
        name: 'Approved Store A',
        description: 'Verified existing store for tests',
        category: 'Groceries',
        openingHours: '09:00-20:00',
        address: { street: '1 Main', city: 'Bengaluru', state: 'KA', zipCode: '560001', location: { type: 'Point', coordinates: [77.6, 12.97] } },
        isVerified: true,
        isActive: true,
        registrationStatus: 'approved',
    });

    const prodA = await Product.create({
        shop: shopA._id,
        name: 'Organic Honey',
        description: 'Pure forest honey',
        price: 350,
        category: 'Groceries',
        stock: 6,
        reservedStock: 0,
        isActive: true,
    });

    fixtures = { custA, ownerA, ownerB, adminUser, shopA, prodA };
});

test.after(async () => {
    if (verifyMock) verifyMock.mock.restore();
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await fs.promises.rm(process.env.LOCAL_UPLOAD_DIR, { recursive: true, force: true }).catch(() => {});
});

// 1. Shop onboarding validation & coordinate checks
test('Shop onboarding validates business details and GeoJSON coordinates; drafts allow [0,0] while submissions reject it', async () => {
    // Submitted shop with [0,0] rejected
    const zeroCoords = await request('/api/shops', {
        method: 'POST',
        token: 'm4-owner-b',
        body: {
            name: 'New Bakery',
            description: 'Artisan local sourdough bakery',
            category: 'Groceries',
            contactPhone: '9876543210',
            openingHours: '08:00-20:00',
            address: { street: '12 Bakery Ln', city: 'Pune', state: 'MH', zipCode: '411001', location: { coordinates: [0, 0] } },
        },
    });
    assert.equal(zeroCoords.status, 400);

    // Out-of-range longitude rejected
    const badRange = await request('/api/shops', {
        method: 'POST',
        token: 'm4-owner-b',
        body: {
            name: 'New Bakery',
            description: 'Artisan local sourdough bakery',
            category: 'Groceries',
            contactPhone: '9876543210',
            openingHours: '08:00-20:00',
            address: { street: '12 Bakery Ln', city: 'Pune', state: 'MH', zipCode: '411001', location: { coordinates: [210, 18.52] } },
        },
    });
    assert.equal(badRange.status, 400);

    // Draft allowed with minimal fields
    const draft = await request('/api/shops', {
        method: 'POST',
        token: 'm4-owner-b',
        body: { name: 'Draft Shop', isDraft: true },
    });
    assert.equal(draft.status, 201);
    assert.equal(draft.body.registrationStatus, 'draft');

    // Full submission creates pending shop with valid GeoJSON [lng, lat]
    const submitted = await request('/api/shops', {
        method: 'POST',
        token: 'm4-owner-b',
        body: {
            name: 'Pune Roasters',
            description: 'Specialty local coffee roastery',
            category: 'Groceries',
            contactPhone: '9876543210',
            openingHours: '08:00-21:00',
            fulfilmentOptions: { pickup: true, delivery: false },
            address: {
                street: '14 FC Road',
                city: 'Pune',
                state: 'MH',
                zipCode: '411004',
                location: { coordinates: [73.8415, 18.5204] },
            },
        },
    });
    assert.equal(submitted.status, 201);
    assert.equal(submitted.body.registrationStatus, 'pending');
    assert.deepEqual(submitted.body.address.location.coordinates, [73.8415, 18.5204]);
});

// 2. Shop approval workflow, geo visibility, rejection & suspension
test('Shop approval controls public/geo visibility; rejection requires reason; suspended/paused shops block purchases while preserving orders', async () => {
    const sub = await request('/api/shops', {
        method: 'POST',
        token: 'm4-owner-b',
        body: {
            name: 'Pune Roasters',
            description: 'Specialty local coffee roastery',
            category: 'Groceries',
            contactEmail: 'roast@example.test',
            openingHours: '08:00-21:00',
            address: {
                street: '14 FC Road',
                city: 'Pune',
                state: 'MH',
                zipCode: '411004',
                location: { coordinates: [73.8415, 18.5204] },
            },
        },
    });
    const newShopId = sub.body._id;

    // Pending shop hidden from public geo discovery
    const geoBefore = await request('/api/shops?lat=18.5204&lng=73.8415&radius=5000');
    assert.equal(geoBefore.body.some((s) => s._id === newShopId), false);

    // Reject without reason fails (400)
    const rejNoReason = await request(`/api/admin/shops/${newShopId}/review`, {
        method: 'PUT',
        token: 'm4-admin',
        body: { action: 'reject' },
    });
    assert.equal(rejNoReason.status, 400);

    // Reject with reason succeeds
    const rejOk = await request(`/api/admin/shops/${newShopId}/review`, {
        method: 'PUT',
        token: 'm4-admin',
        body: { action: 'reject', reason: 'Incomplete opening hours' },
    });
    assert.equal(rejOk.status, 200);
    assert.equal(rejOk.body.registrationStatus, 'rejected');

    // Seller resubmits -> pending
    const resub = await request(`/api/shops/${newShopId}`, {
        method: 'PUT',
        token: 'm4-owner-b',
        body: { submitForReview: true, openingHours: '08:00-22:00' },
    });
    assert.equal(resub.status, 200);
    assert.equal(resub.body.registrationStatus, 'pending');

    // Admin approves -> now appears in public geo discovery
    const approved = await request(`/api/admin/shops/${newShopId}/review`, {
        method: 'PUT',
        token: 'm4-admin',
        body: { action: 'approve' },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.registrationStatus, 'approved');

    const geoAfter = await request('/api/shops?lat=18.5204&lng=73.8415&radius=5000');
    assert.equal(geoAfter.body.some((s) => s._id === newShopId), true);

    // Create historical paid order on shopA before suspending shopA
    const histOrder = await Order.create({
        checkoutReference: 'CHK_HIST_1',
        user: fixtures.custA._id,
        shop: fixtures.shopA._id,
        items: [{ product: fixtures.prodA._id, name: 'Organic Honey', price: 350, unitPricePaise: 35000, lineTotalPaise: 35000, quantity: 1 }],
        totalAmount: 350,
        totalAmountPaise: 35000,
        paymentStatus: 'paid',
        orderStatus: 'placed',
    });

    // Pause shopA -> blocks new cart addition
    const pauseRes = await request(`/api/shops/${fixtures.shopA._id}`, {
        method: 'PUT',
        token: 'm4-owner-a',
        body: { isPaused: true },
    });
    assert.equal(pauseRes.status, 200);
    const cartBlocked = await request('/api/cart', {
        method: 'POST',
        token: 'm4-cust-a',
        body: { productId: fixtures.prodA._id, quantity: 1 },
    });
    assert.equal(cartBlocked.status, 400);

    // Resume, then admin suspends shopA -> blocks cart, seller cannot un-suspend, historical order remains accessible
    await request(`/api/shops/${fixtures.shopA._id}`, { method: 'PUT', token: 'm4-owner-a', body: { isPaused: false } });
    const suspRes = await request(`/api/admin/shops/${fixtures.shopA._id}/review`, {
        method: 'PUT',
        token: 'm4-admin',
        body: { action: 'suspend', reason: 'Quality review' },
    });
    assert.equal(suspRes.status, 200);

    const sellerUnsuspend = await request(`/api/shops/${fixtures.shopA._id}`, {
        method: 'PUT',
        token: 'm4-owner-a',
        body: { isPaused: false },
    });
    assert.equal(sellerUnsuspend.status, 403);

    const sellerHistOrders = await request(`/api/orders/shop/${fixtures.shopA._id}`, { token: 'm4-owner-a' });
    assert.equal(sellerHistOrders.status, 200);
    assert.equal(sellerHistOrders.body.some((o) => o._id === histOrder._id.toString()), true);
});

// 3. Product validation, stock adjustments during active reservations, archival & historical snapshot preservation
test('Product validation prevents negative price/stock; stock adjustments preserve reservedStock; archival preserves orders', async () => {
    const negPrice = await request('/api/products', {
        method: 'POST',
        token: 'm4-owner-a',
        body: { shopId: fixtures.shopA._id, name: 'Bad', description: 'Bad price', price: -5, category: 'Fruits', stock: 5 },
    });
    assert.equal(negPrice.status, 400);

    const negStock = await request('/api/products', {
        method: 'POST',
        token: 'm4-owner-a',
        body: { shopId: fixtures.shopA._id, name: 'Bad', description: 'Bad stock', price: 10, category: 'Fruits', stock: -1 },
    });
    assert.equal(negStock.status, 400);

    const fracStock = await request('/api/products', {
        method: 'POST',
        token: 'm4-owner-a',
        body: { shopId: fixtures.shopA._id, name: 'Bad', description: 'Frac stock', price: 10, category: 'Fruits', stock: 2.5 },
    });
    assert.equal(fracStock.status, 400);

    // Reserve 2 units via pending checkout (stock goes 6 -> 4, reservedStock goes 0 -> 2)
    await request('/api/cart', { method: 'POST', token: 'm4-cust-a', body: { productId: fixtures.prodA._id, quantity: 2 } });
    const chk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm4-cust-a',
        body: {
            shippingAddress: {
                recipientName: 'Cust A',
                contactNumber: '9988776655',
                addressLine1: '10 MG Rd',
                city: 'Bengaluru',
                state: 'KA',
                postalCode: '560001',
                country: 'India',
            },
        },
    });
    assert.equal(chk.status, 201);

    // Seller adjusts available stock to 10 (even passing reservedStock: 0 must NOT clobber reservedStock!)
    const adj = await request(`/api/products/${fixtures.prodA._id}`, {
        method: 'PUT',
        token: 'm4-owner-a',
        body: { stock: 10, reservedStock: 0 },
    });
    assert.equal(adj.status, 200);
    assert.equal(adj.body.stock, 10);
    assert.equal(adj.body.reservedStock, 2);

    // Deleting order-referenced product soft-archives it instead of hard deleting
    const delRes = await request(`/api/products/${fixtures.prodA._id}`, {
        method: 'DELETE',
        token: 'm4-owner-a',
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.archived, true);

    const searchAfterArchive = await request('/api/products/search');
    assert.equal(searchAfterArchive.body.some((p) => p._id === fixtures.prodA._id.toString()), false);

    // Historical order remains readable
    const custOrders = await request('/api/orders/myorders', { token: 'm4-cust-a' });
    assert.equal(custOrders.status, 200);
    assert.equal(custOrders.body.length, 1);
    assert.equal(custOrders.body[0].items[0].name, 'Organic Honey');
});

// 4. Seller analytics, tenant isolation, user suspension & audit logs
test('Tenant isolation, analytics computation, user suspension, and audit logging enforce authorization', async () => {
    // Owner B cannot mutate Owner A's shop or products
    const crossShop = await request(`/api/shops/${fixtures.shopA._id}`, {
        method: 'PUT',
        token: 'm4-owner-b',
        body: { isPaused: true },
    });
    assert.equal(crossShop.status, 403);

    const crossProd = await request(`/api/products/${fixtures.prodA._id}`, {
        method: 'PUT',
        token: 'm4-owner-b',
        body: { price: 1 },
    });
    assert.equal(crossProd.status, 403);

    // Customer cannot access seller or admin endpoints
    assert.equal((await request('/api/shops/mine', { token: 'm4-cust-a' })).status, 403);
    assert.equal((await request('/api/products/mine', { token: 'm4-cust-a' })).status, 403);
    assert.equal((await request('/api/admin/audit-logs', { token: 'm4-cust-a' })).status, 403);
    assert.equal((await request('/api/admin/audit-logs', { token: 'm4-owner-a' })).status, 403);

    // Create 1 paid order and 1 unpaid order on shopA -> analytics must count only paid order in revenue
    await Order.create([
        {
            checkoutReference: 'CHK_PAID_1',
            user: fixtures.custA._id,
            shop: fixtures.shopA._id,
            items: [{ product: fixtures.prodA._id, name: 'Organic Honey', price: 350, unitPricePaise: 35000, lineTotalPaise: 70000, quantity: 2 }],
            totalAmount: 700,
            totalAmountPaise: 70000,
            paymentStatus: 'paid',
            orderStatus: 'delivered',
        },
        {
            checkoutReference: 'CHK_UNPAID_1',
            user: fixtures.custA._id,
            shop: fixtures.shopA._id,
            items: [{ product: fixtures.prodA._id, name: 'Organic Honey', price: 350, unitPricePaise: 35000, lineTotalPaise: 35000, quantity: 1 }],
            totalAmount: 350,
            totalAmountPaise: 35000,
            paymentStatus: 'pending',
            orderStatus: 'placed',
        },
    ]);

    const analyticsRes = await request('/api/shops/analytics/summary', { token: 'm4-owner-a' });
    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.body.summary.grossPaidOrderValuePaise, 70000);
    assert.equal(analyticsRes.body.summary.completedOrders, 1);
    assert.equal(analyticsRes.body.summary.pendingOrders, 1);
    assert.equal(analyticsRes.body.bestSellingProducts[0].unitsSold, 2);

    // Admin suspends Customer A -> Customer A blocked from cart mutations
    const suspUser = await request(`/api/admin/users/${fixtures.custA._id}`, {
        method: 'PUT',
        token: 'm4-admin',
        body: { status: 'suspended', reason: 'Abuse' },
    });
    assert.equal(suspUser.status, 200);

    const blockedCart = await request('/api/cart', {
        method: 'POST',
        token: 'm4-cust-a',
        body: { productId: fixtures.prodA._id, quantity: 1 },
    });
    assert.equal(blockedCart.status, 403);

    // Admin cannot suspend self
    const selfSusp = await request(`/api/admin/users/${fixtures.adminUser._id}`, {
        method: 'PUT',
        token: 'm4-admin',
        body: { status: 'suspended' },
    });
    assert.equal(selfSusp.status, 400);

    // Audit log captured user.suspended
    const logsRes = await request('/api/admin/audit-logs?resourceType=user', { token: 'm4-admin' });
    assert.equal(logsRes.status, 200);
    assert.equal(logsRes.body.some((l) => l.action === 'user.suspended'), true);
});

// 5. Image upload validation, magic-byte checking, ownership deletion & production safety guard
test('Image storage validates magic bytes, rejects SVG/executables, enforces asset ownership, and rejects local storage in production', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevProv = process.env.UPLOAD_STORAGE_PROVIDER;
    try {
        process.env.NODE_ENV = 'production';
        process.env.UPLOAD_STORAGE_PROVIDER = 'local';
        assert.throws(() => assertSafeStorageConfig(), /production/);
    } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevProv === undefined) delete process.env.UPLOAD_STORAGE_PROVIDER;
        else process.env.UPLOAD_STORAGE_PROVIDER = prevProv;
    }

    // Reject SVG masquerading as PNG
    const svgForm = new FormData();
    svgForm.append('images', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/png' }), 'evil.png');
    const svgRes = await fetch(`${baseUrl}/api/upload`, {
        method: 'POST',
        headers: { Authorization: 'Bearer m4-owner-a' },
        body: svgForm,
    });
    assert.equal(svgRes.status, 400);

    // Reject MZ executable masquerading as JPG
    const exeForm = new FormData();
    exeForm.append('images', new Blob([Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff')], { type: 'image/jpeg' }), 'malware.jpg');
    const exeRes = await fetch(`${baseUrl}/api/upload`, {
        method: 'POST',
        headers: { Authorization: 'Bearer m4-owner-a' },
        body: exeForm,
    });
    assert.equal(exeRes.status, 400);

    // Upload valid PNG bytes as Owner A
    const pngForm = new FormData();
    pngForm.append('images', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'item.png');
    const upRes = await fetch(`${baseUrl}/api/upload`, {
        method: 'POST',
        headers: { Authorization: 'Bearer m4-owner-a' },
        body: pngForm,
    });
    assert.equal(upRes.status, 200);
    const upJson = await upRes.json();
    assert.equal(upJson.provider, 'local');
    assert.equal(upJson.urls.length, 1);

    const assetPath = new URL(upJson.urls[0]).pathname; // /api/upload/local/:ownerId/:filename
    const fetchImg = await fetch(`${baseUrl}${assetPath}`);
    assert.equal(fetchImg.status, 200);
    assert.equal(fetchImg.headers.get('x-content-type-options'), 'nosniff');

    // Owner B cannot delete Owner A's asset -> 403
    const forbidDel = await request(assetPath, { method: 'DELETE', token: 'm4-owner-b' });
    assert.equal(forbidDel.status, 403);

    // Owner A can delete own asset -> 200
    const ownDel = await request(assetPath, { method: 'DELETE', token: 'm4-owner-a' });
    assert.equal(ownDel.status, 200);
});
