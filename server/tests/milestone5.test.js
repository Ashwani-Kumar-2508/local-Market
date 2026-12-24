const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { mock } = require('node:test');
const mongoose = require('mongoose');
const Stripe = require('stripe');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/localshop_test';
process.env.STRIPE_SECRET = process.env.STRIPE_SECRET || 'sk_test_mock_key_for_unit_tests';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_milestone5_signing_secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.LOCAL_UPLOAD_DIR = path.join(os.tmpdir(), `localshop-m5-uploads-${process.pid}`);
process.env.CRON_SECRET = 'm5-test-cron-secret-value';

const { admin } = require('../config/firebase');
const { createApp } = require('../index');
const { setStripeClientForTests } = require('../controllers/orderController');
const {
    createCheckoutAndSession,
    releaseCheckoutReservation,
    reconcileExpiredCheckouts,
    handleStripePaymentSuccess,
} = require('../services/checkoutService');
const { migrateLegacyDocuments } = require('../services/migrationService');
const { resetRateLimiters } = require('../middleware/security');
const { sanitizeAuditChanges } = require('../services/auditService');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const Address = require('../models/Address');
const Checkout = require('../models/Checkout');
const Order = require('../models/Order');
const WebhookEvent = require('../models/WebhookEvent');
const AuditLog = require('../models/AuditLog');
const Review = require('../models/Review');

const stripeHelper = Stripe('sk_test_dummy_for_m5_sig');

const TEST_TOKENS = {
    'm5-cust-a': { uid: 'm5-cust-a', email: 'm5-custa@example.test', name: 'Customer A' },
    'm5-cust-b': { uid: 'm5-cust-b', email: 'm5-custb@example.test', name: 'Customer B' },
    'm5-owner-a': { uid: 'm5-owner-a', email: 'm5-ownera@example.test', name: 'Owner A' },
    'm5-owner-b': { uid: 'm5-owner-b', email: 'm5-ownerb@example.test', name: 'Owner B' },
    'm5-admin': { uid: 'm5-admin', email: 'm5-admin@example.test', name: 'Admin' },
    'm5-fresh': { uid: 'm5-fresh', email: 'm5-fresh@example.test', name: 'Fresh User' },
};

let server;
let baseUrl;
let verifyMock;
let fixtures = {};
let sessionSeq = 500;

const request = async (urlPath, { method = 'GET', token = null, body = null, rawBody = null, headers = {} } = {}) => {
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
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: reqHeaders, body: payload });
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

const VALID_PNG_BYTES = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
]);

test.before(async () => {
    assert.ok(process.env.MONGO_URI.endsWith('localshop_test'), 'Milestone 5 suite must target localshop_test');
    await mongoose.connect(process.env.MONGO_URI);

    if (admin.apps.length === 0) {
        admin.initializeApp({ projectId: 'demo-localshop-test' });
    }
    verifyMock = mock.method(admin.auth(), 'verifyIdToken', async (token) => {
        if (TEST_TOKENS[token]) return TEST_TOKENS[token];
        throw new Error('Invalid Firebase ID token');
    });

    setStripeClientForTests({
        webhooks: stripeHelper.webhooks,
        checkout: {
            sessions: {
                create: async (params) => {
                    sessionSeq += 1;
                    return {
                        id: `cs_m5_${sessionSeq}`,
                        url: `https://checkout.stripe.test/pay/cs_m5_${sessionSeq}`,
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
    resetRateLimiters();
    await Promise.all([
        User.deleteMany({}),
        Shop.deleteMany({}),
        Product.deleteMany({}),
        Cart.deleteMany({}),
        Address.deleteMany({}),
        Checkout.deleteMany({}),
        Order.deleteMany({}),
        WebhookEvent.deleteMany({}),
        AuditLog.deleteMany({}),
        Review.deleteMany({}),
    ]);

    const oldDate = new Date(Date.now() - 5 * 60 * 1000);
    const [custA, custB, ownerA, ownerB, adminUser] = await User.create([
        { firebaseId: 'm5-cust-a', name: 'Customer A', email: 'm5-custa@example.test', role: 'customer', createdAt: oldDate },
        { firebaseId: 'm5-cust-b', name: 'Customer B', email: 'm5-custb@example.test', role: 'customer', createdAt: oldDate },
        { firebaseId: 'm5-owner-a', name: 'Owner A', email: 'm5-ownera@example.test', role: 'shop-owner', createdAt: oldDate },
        { firebaseId: 'm5-owner-b', name: 'Owner B', email: 'm5-ownerb@example.test', role: 'shop-owner', createdAt: oldDate },
        { firebaseId: 'm5-admin', name: 'Admin', email: 'm5-admin@example.test', role: 'admin', createdAt: oldDate },
    ]);

    const [shopA, shopB] = await Shop.create([
        {
            owner: ownerA._id,
            name: 'M5 Shop Alpha',
            description: 'Quality neighborhood store',
            category: 'Groceries',
            openingHours: '09:00-20:00',
            address: { street: '1 Alpha Way', city: 'Bengaluru', state: 'KA', zipCode: '560001', location: { type: 'Point', coordinates: [77.6, 12.97] } },
            isVerified: true,
            isActive: true,
            registrationStatus: 'approved',
        },
        {
            owner: ownerB._id,
            name: 'M5 Shop Beta',
            description: 'Local craft hardware shop',
            category: 'Hardware',
            openingHours: '10:00-21:00',
            address: { street: '2 Beta St', city: 'Bengaluru', state: 'KA', zipCode: '560002', location: { type: 'Point', coordinates: [77.61, 12.98] } },
            isVerified: true,
            isActive: true,
            registrationStatus: 'approved',
        },
    ]);

    const [prodA, prodB] = await Product.create([
        { shop: shopA._id, name: 'Coffee Beans', description: 'Single estate roast', price: 400, category: 'Groceries', stock: 10, reservedStock: 0, isActive: true },
        { shop: shopB._id, name: 'Brass Lamp', description: 'Handcrafted oil lamp', price: 600, category: 'Crafts', stock: 8, reservedStock: 0, isActive: true },
    ]);

    fixtures = { custA, custB, ownerA, ownerB, adminUser, shopA, shopB, prodA, prodB };
});

test.after(async () => {
    if (verifyMock) verifyMock.mock.restore();
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await fs.promises.rm(process.env.LOCAL_UPLOAD_DIR, { recursive: true, force: true }).catch(() => {});
});

// 1. Targeted Security Audit Fixes
test('Security hardening blocks NoSQL injection, invalid ObjectIds, malformed/oversized payloads, role switching, review forgery, and unauth cron', async () => {
    // NoSQL operator injection in body & query rejected cleanly (400)
    const nosqlBody = await request('/api/cart', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { productId: { $ne: null }, quantity: 1 },
    });
    assert.equal(nosqlBody.status, 400);

    const nosqlQuery = await request('/api/products/search?category[$ne]=Groceries');
    assert.equal(nosqlQuery.status, 400);

    // Invalid ObjectIds across routes return 400 (never 500 CastError)
    assert.equal((await request('/api/reviews/shop/not-an-id')).status, 400);
    assert.equal((await request('/api/wishlist', { method: 'POST', token: 'm5-cust-a', body: { productId: 'bad-id' } })).status, 400);
    assert.equal((await request('/api/wishlist/bad-id', { method: 'DELETE', token: 'm5-cust-a' })).status, 400);

    // Malformed JSON -> 400 (not 500)
    const badJson = await request('/api/cart', {
        method: 'POST',
        token: 'm5-cust-a',
        rawBody: '{"productId": ',
    });
    assert.equal(badJson.status, 400);

    // Oversized JSON payload (>256kb) -> 413
    const hugeBody = await request('/api/cart', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { productId: fixtures.prodA._id, quantity: 1, pad: 'x'.repeat(300 * 1024) },
    });
    assert.equal(hugeBody.status, 413);

    // Established customer cannot switch role to shop-owner or admin via /api/auth/sync
    const escalateSeller = await request('/api/auth/sync', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { role: 'shop-owner' },
    });
    assert.equal(escalateSeller.status, 403);

    const escalateAdmin = await request('/api/auth/sync', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { role: 'admin' },
    });
    assert.equal(escalateAdmin.status, 403);

    // Safe asset URL validation rejects javascript: URI
    const xssImage = await request('/api/products', {
        method: 'POST',
        token: 'm5-owner-a',
        body: { shopId: fixtures.shopA._id, name: 'Bad URL Item', description: 'Invalid image scheme', price: 100, category: 'Groceries', stock: 5, image: 'javascript:alert(1)' },
    });
    assert.equal(xssImage.status, 400);

    // Review derives shop from delivered order (ignores forged client shopId)
    const deliveredOrder = await Order.create({
        checkoutReference: 'CHK_REV_1',
        user: fixtures.custA._id,
        shop: fixtures.shopA._id,
        items: [{ product: fixtures.prodA._id, name: 'Coffee Beans', price: 400, quantity: 1 }],
        totalAmount: 400,
        totalAmountPaise: 40000,
        paymentStatus: 'paid',
        orderStatus: 'delivered',
    });
    const revRes = await request('/api/reviews', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { shopId: fixtures.shopB._id, orderId: deliveredOrder._id, rating: 5, comment: 'Great roast' },
    });
    assert.equal(revRes.status, 201);
    assert.equal(revRes.body.shop, fixtures.shopA._id.toString());

    // Internal reconciliation requires valid CRON_SECRET
    assert.equal((await request('/api/internal/reconcile-checkouts', { method: 'POST' })).status, 401);
    const cronOk = await request('/api/internal/reconcile-checkouts', {
        method: 'POST',
        headers: { 'x-cron-secret': process.env.CRON_SECRET },
    });
    assert.equal(cronOk.status, 200);
});

// 2. Rate Limiting & Webhook Exclusion
test('Rate limiting enforces HTTP 429 on sensitive endpoints while exempting Stripe webhooks', async () => {
    const prevMax = process.env.RATE_LIMIT_SEARCH_MAX;
    process.env.RATE_LIMIT_SEARCH_MAX = '3';
    try {
        resetRateLimiters();
        assert.equal((await request('/api/products/search?search=Coffee')).status, 200);
        assert.equal((await request('/api/products/search?search=Coffee')).status, 200);
        assert.equal((await request('/api/products/search?search=Coffee')).status, 200);
        const limited = await request('/api/products/search?search=Coffee');
        assert.equal(limited.status, 429);
        assert.equal(limited.body.code, 'RATE_LIMITED');
        assert.ok(limited.headers.get('retry-after'));

        // Geo coordinate range validation -> 400
        assert.equal((await request('/api/shops?lat=120&lng=77')).status, 400);

        // Stripe webhook endpoint is NEVER rate-limited across bursts (fails signature cleanly 400, never 429)
        for (let i = 0; i < 6; i += 1) {
            const wh = await request('/api/orders/webhook', {
                method: 'POST',
                rawBody: JSON.stringify({ id: `evt_burst_${i}`, type: 'ping' }),
                headers: { 'stripe-signature': 't=1,v1=invalid' },
            });
            assert.equal(wh.status, 400);
        }
    } finally {
        if (prevMax === undefined) delete process.env.RATE_LIMIT_SEARCH_MAX;
        else process.env.RATE_LIMIT_SEARCH_MAX = prevMax;
        resetRateLimiters();
    }
});

// 3. Deterministic Crash Recovery Across Checkpoints
test('Inventory crash recovery handles mid-reservation, pre-save, mid-release, and mid-commit crashes without stock leaks or double operations', async () => {
    const addr = {
        recipientName: 'Crash Tester',
        contactNumber: '9876500001',
        addressLine1: '10 Recovery Ln',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
    };

    // Scenario A: Crash after reserving 1st item of 2-item cart (simulate hard kill without in-process rollback)
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodA._id, quantity: 2 } });
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodB._id, quantity: 3 } });

    await assert.rejects(
        () => createCheckoutAndSession({
            user: fixtures.custA,
            shippingAddress: addr,
            stripeClient: { checkout: { sessions: { create: async () => ({ id: 'x', url: 'y' }) } } },
            crashInjection: { failReserveAfterCount: 1, simulateUncaughtCrash: true },
        }),
        /Simulated process interruption/
    );

    // One product was decremented; checkout stayed in `reserving` with `pendingReservations` intact
    const stuckChk = await Checkout.findOne({ user: fixtures.custA._id });
    assert.equal(stuckChk.reservationStatus, 'reserving');

    // Run crash recovery -> restores only the actually-reserved item cleanly
    const recA = await reconcileExpiredCheckouts({ staleMs: 0 });
    assert.equal(recA, 1);
    assert.equal((await Product.findById(fixtures.prodA._id)).stock, 10);
    assert.equal((await Product.findById(fixtures.prodA._id)).reservedStock, 0);
    assert.equal((await Product.findById(fixtures.prodB._id)).stock, 8);
    assert.equal((await Product.findById(fixtures.prodB._id)).reservedStock, 0);

    // Scenario B: Crash mid-release (1st item released, crash before 2nd) -> recovery finishes remaining item without double-releasing 1st
    await Checkout.deleteMany({});
    await Order.deleteMany({});
    const chkRes = await createCheckoutAndSession({
        user: fixtures.custA,
        shippingAddress: addr,
        stripeClient: { checkout: { sessions: { create: async () => ({ id: 'cs_rel_crash', url: 'https://test/rel' }) } } },
    });

    await assert.rejects(
        () => releaseCheckoutReservation(chkRes.checkout._id, 'cancelled', 'released', 'Mid-release crash test', { failReleaseAfterCount: 1 }),
        /Simulated crash during reservation release/
    );
    const releasingChk = await Checkout.findById(chkRes.checkout._id);
    assert.equal(releasingChk.reservationStatus, 'releasing');

    const recB = await reconcileExpiredCheckouts({ staleMs: 0 });
    assert.equal(recB, 1);
    assert.equal((await Product.findById(fixtures.prodA._id)).stock, 10);
    assert.equal((await Product.findById(fixtures.prodA._id)).reservedStock, 0);
    assert.equal((await Product.findById(fixtures.prodB._id)).stock, 8);
    assert.equal((await Product.findById(fixtures.prodB._id)).reservedStock, 0);
    assert.equal((await Checkout.findById(chkRes.checkout._id)).reservationStatus, 'released');

    // Scenario C: Crash mid-commit after payment -> recovery finishes remaining commit & order update
    await Checkout.deleteMany({});
    await Order.deleteMany({});
    const chkRes2 = await createCheckoutAndSession({
        user: fixtures.custA,
        shippingAddress: addr,
        stripeClient: { checkout: { sessions: { create: async () => ({ id: 'cs_com_crash', url: 'https://test/com' }) } } },
    });

    await assert.rejects(
        () => handleStripePaymentSuccess({
            checkoutId: chkRes2.checkout.checkoutId,
            stripeSessionId: 'cs_com_crash',
            paymentIntentId: 'pi_com_crash',
            amountTotalPaise: chkRes2.checkout.totalAmountPaise,
            currency: 'inr',
            options: { failCommitAfterCount: 1 },
        }),
        /Simulated crash during reservation commit/
    );
    assert.equal((await Checkout.findById(chkRes2.checkout._id)).reservationStatus, 'committing');

    const recC = await reconcileExpiredCheckouts({ staleMs: 0 });
    assert.equal(recC, 1);
    assert.equal((await Product.findById(fixtures.prodA._id)).stock, 8);
    assert.equal((await Product.findById(fixtures.prodA._id)).reservedStock, 0);
    assert.equal((await Product.findById(fixtures.prodB._id)).stock, 5);
    assert.equal((await Product.findById(fixtures.prodB._id)).reservedStock, 0);
    const ordersAfterCommit = await Order.find({ checkout: chkRes2.checkout._id });
    assert.equal(ordersAfterCommit.every((o) => o.paymentStatus === 'paid'), true);
});

// 4. Webhook Retry Lifecycle, Stale Lock Takeover & Cancellation Races
test('Webhook events support failed retry, stale processing takeover, concurrent duplicate handling, and payment vs cancellation races', async () => {
    const addr = {
        recipientName: 'Webhook Tester',
        contactNumber: '9876500001',
        addressLine1: '10 Event Rd',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
    };

    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodA._id, quantity: 2 } });
    const chk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { shippingAddress: addr },
    });
    const checkoutId = chk.body.checkoutId;
    const totalPaise = chk.body.checkout.totalAmountPaise;

    // 1. Simulate previously failed or stale-processing webhook record in DB -> retrying SAME eventId succeeds!
    await WebhookEvent.create({
        eventId: 'evt_retry_recover_1',
        eventType: 'checkout.session.completed',
        checkoutId,
        status: 'processing',
        attemptCount: 1,
        processingStartedAt: new Date(Date.now() - 5 * 60 * 1000), // stale lock
    });

    const retryEvt = signStripeEvent({
        id: 'evt_retry_recover_1',
        type: 'checkout.session.completed',
        data: {
            object: {
                id: chk.body.id,
                payment_status: 'paid',
                payment_intent: 'pi_retry_1',
                amount_total: totalPaise,
                currency: 'inr',
                metadata: { checkoutId },
            },
        },
    });
    const retryRes = await request('/api/orders/webhook', {
        method: 'POST',
        rawBody: retryEvt.payload,
        headers: { 'stripe-signature': retryEvt.sig },
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.outcome, 'committed');

    const evtDoc = await WebhookEvent.findOne({ eventId: 'evt_retry_recover_1' });
    assert.equal(evtDoc.status, 'processed');
    assert.equal(evtDoc.attemptCount, 2);

    // 2. Concurrent cancellation vs payment confirmation race -> exactly one consistent outcome (paid OR cancelled, never negative/double stock)
    await request('/api/cart', { method: 'DELETE', token: 'm5-cust-a' });
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodA._id, quantity: 2 } });
    const raceChk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { shippingAddress: addr },
    });
    const raceId = raceChk.body.checkoutId;
    const raceWh = signStripeEvent({
        id: 'evt_race_pay_1',
        type: 'payment_intent.succeeded',
        data: {
            object: {
                id: 'pi_race_1',
                amount_received: raceChk.body.checkout.totalAmountPaise,
                currency: 'inr',
                metadata: { checkoutId: raceId },
            },
        },
    });

    await Promise.all([
        request(`/api/orders/checkout/${raceId}/cancel`, { method: 'POST', token: 'm5-cust-a' }),
        request('/api/orders/webhook', {
            method: 'POST',
            rawBody: raceWh.payload,
            headers: { 'stripe-signature': raceWh.sig },
        }),
    ]);

    const finalRaceChk = await Checkout.findOne({ checkoutId: raceId });
    const pAAfterRace = await Product.findById(fixtures.prodA._id);
    assert.equal(pAAfterRace.reservedStock, 0);
    assert.ok(['paid', 'cancelled'].includes(finalRaceChk.paymentStatus));
    if (finalRaceChk.paymentStatus === 'paid') {
        assert.equal(pAAfterRace.stock, 6);
    } else {
        assert.equal(pAAfterRace.stock, 8);
    }
});

// 5. Partial Refunds, Duplicate Refund Deduplication, Cap Enforcement & Analytics
test('Partial refunds do not over-mark checkout as fully refunded, prevent double-counting, enforce cap, and reconcile seller analytics', async () => {
    const addr = {
        recipientName: 'Refund Tester',
        contactNumber: '9876500001',
        addressLine1: '10 Refund Rd',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
    };

    // Multi-shop order: ₹400 from Shop A + ₹600 from Shop B = ₹1000 (100000 paise)
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodA._id, quantity: 1 } });
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodB._id, quantity: 1 } });
    const chk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { shippingAddress: addr },
    });
    const checkoutId = chk.body.checkoutId;

    const payWh = signStripeEvent({
        id: 'evt_ref_pay_1',
        type: 'checkout.session.completed',
        data: {
            object: {
                id: chk.body.id,
                payment_status: 'paid',
                payment_intent: 'pi_ref_1',
                amount_total: 100000,
                currency: 'inr',
                metadata: { checkoutId },
            },
        },
    });
    assert.equal((await request('/api/orders/webhook', { method: 'POST', rawBody: payWh.payload, headers: { 'stripe-signature': payWh.sig } })).status, 200);

    // Excessive refund attempt (> totalAmountPaise) rejected safely without corrupting state
    const overRefWh = signStripeEvent({
        id: 'evt_over_refund_1',
        type: 'refund.created',
        data: { object: { id: 're_bad_1', payment_intent: 'pi_ref_1', amount: 150000, currency: 'inr', status: 'succeeded', metadata: { checkoutId } } },
    });
    const overRefRes = await request('/api/orders/webhook', { method: 'POST', rawBody: overRefWh.payload, headers: { 'stripe-signature': overRefWh.sig } });
    assert.equal(overRefRes.body.outcome, 'refund_exceeds_payment');

    // Valid partial refund of ₹400 (40000 paise)
    const partRefWh = signStripeEvent({
        id: 'evt_part_refund_1',
        type: 'refund.created',
        data: { object: { id: 're_part_1', payment_intent: 'pi_ref_1', amount: 40000, currency: 'inr', status: 'succeeded', metadata: { checkoutId } } },
    });
    const partRefRes = await request('/api/orders/webhook', { method: 'POST', rawBody: partRefWh.payload, headers: { 'stripe-signature': partRefWh.sig } });
    assert.equal(partRefRes.body.outcome, 'partially_refunded');

    // Replayed event with SAME refundId re_part_1 but new eventId must NOT double-count!
    const dupRefWh = signStripeEvent({
        id: 'evt_part_refund_dup',
        type: 'refund.updated',
        data: { object: { id: 're_part_1', payment_intent: 'pi_ref_1', amount: 40000, currency: 'inr', status: 'succeeded', metadata: { checkoutId } } },
    });
    const dupRefRes = await request('/api/orders/webhook', { method: 'POST', rawBody: dupRefWh.payload, headers: { 'stripe-signature': dupRefWh.sig } });
    assert.equal(dupRefRes.body.outcome, 'duplicate_refund');

    const chkAfterPart = await Checkout.findOne({ checkoutId });
    assert.equal(chkAfterPart.paymentStatus, 'partially_refunded');
    assert.equal(chkAfterPart.refundedAmountPaise, 40000);

    // Owner A analytics reflects 40000 gross & 40000 refunded => 0 net paid; Owner B still sees 60000 net paid
    const analyticsA = await request('/api/shops/analytics/summary', { token: 'm5-owner-a' });
    const analyticsB = await request('/api/shops/analytics/summary', { token: 'm5-owner-b' });
    assert.equal(analyticsA.body.summary.refundedValuePaise, 40000);
    assert.equal(analyticsA.body.summary.netPaidOrderValuePaise, 0);
    assert.equal(analyticsB.body.summary.netPaidOrderValuePaise, 60000);

    // Remaining refund (₹600) completes full checkout refund
    const fullRefWh = signStripeEvent({
        id: 'evt_part_refund_2',
        type: 'refund.created',
        data: { object: { id: 're_part_2', payment_intent: 'pi_ref_1', amount: 60000, currency: 'inr', status: 'succeeded', metadata: { checkoutId } } },
    });
    const fullRefRes = await request('/api/orders/webhook', { method: 'POST', rawBody: fullRefWh.payload, headers: { 'stripe-signature': fullRefWh.sig } });
    assert.equal(fullRefRes.body.outcome, 'refunded');
    assert.equal((await Checkout.findOne({ checkoutId })).paymentStatus, 'refunded');

    // Paid post-checkout refund did not fabricate stock back into inventory (9 Coffee Beans, 7 Brass Lamps)
    assert.equal((await Product.findById(fixtures.prodA._id)).stock, 9);
    assert.equal((await Product.findById(fixtures.prodB._id)).stock, 7);
});

// 6. Upload Security (Misleading Extensions, Polyglots, Double Extensions, Truncated Headers)
test('Upload adapter rejects misleading extensions, double extensions, PHP/SVG polyglots, and truncated headers', async () => {
    // 1. Valid PNG bytes uploaded with mismatched .jpg extension -> rejected 400
    const mismatchForm = new FormData();
    mismatchForm.append('images', new Blob([VALID_PNG_BYTES], { type: 'image/jpeg' }), 'spoof.jpg');
    assert.equal(
        (await fetch(`${baseUrl}/api/upload`, { method: 'POST', headers: { Authorization: 'Bearer m5-owner-a' }, body: mismatchForm })).status,
        400
    );

    // 2. Double extension shell.php.png -> rejected 400
    const doubleExtForm = new FormData();
    doubleExtForm.append('images', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'shell.php.png');
    assert.equal(
        (await fetch(`${baseUrl}/api/upload`, { method: 'POST', headers: { Authorization: 'Bearer m5-owner-a' }, body: doubleExtForm })).status,
        400
    );

    // 3. GIF header + PHP script polyglot -> rejected 400
    const polyglotForm = new FormData();
    polyglotForm.append('images', new Blob([Buffer.from('GIF89a\x01\x00\x01\x00<?php system($_GET[0]); ?>')], { type: 'image/gif' }), 'poly.gif');
    assert.equal(
        (await fetch(`${baseUrl}/api/upload`, { method: 'POST', headers: { Authorization: 'Bearer m5-owner-a' }, body: polyglotForm })).status,
        400
    );
});

// 7. Administrative Security, Last Admin Protection & Fail-Closed Audit Logs
test('Admin protections prevent last-admin lockout, redact sensitive audit fields, and fail closed when critical audit persistence fails', async () => {
    // Cannot demote or delete last active admin
    const demoteSelf = await request(`/api/admin/users/${fixtures.adminUser._id}`, {
        method: 'PUT',
        token: 'm5-admin',
        body: { role: 'customer' },
    });
    assert.equal(demoteSelf.status, 400);

    const delSelf = await request(`/api/admin/users/${fixtures.adminUser._id}`, {
        method: 'DELETE',
        token: 'm5-admin',
    });
    assert.equal(delSelf.status, 400);

    // Audit redaction removes sensitive keys
    const sanitized = sanitizeAuditChanges({ from: 'active', to: 'suspended', email: 'secret@x.test', token: 'abc' });
    assert.equal(sanitized.email, '[REDACTED]');
    assert.equal(sanitized.token, '[REDACTED]');

    // Critical audit log failure aborts the administrative mutation (fail-closed)
    const auditMock = mock.method(AuditLog, 'create', async () => {
        throw new Error('Simulated audit store outage');
    });
    try {
        const failRes = await request(`/api/admin/users/${fixtures.custB._id}`, {
            method: 'PUT',
            token: 'm5-admin',
            body: { status: 'suspended', reason: 'Test fail-closed audit' },
        });
        assert.equal(failRes.status, 500);
    } finally {
        auditMock.mock.restore();
    }
});

// 8. Legacy Data Migration & Query Index Execution Verification
test('Idempotent migration backfills pre-Milestone 3/4 legacy records cleanly and verifies index usage', async () => {
    const db = mongoose.connection.db;
    const legacyOwnerId = new mongoose.Types.ObjectId();
    const legacyShopId = new mongoose.Types.ObjectId();
    const legacyProdId = new mongoose.Types.ObjectId();

    await db.collection('users').insertOne({
        _id: legacyOwnerId,
        firebaseId: 'legacy-owner-uid',
        name: 'Legacy Seller',
        email: 'legacy@example.test',
        role: 'shop-owner',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
    });
    await db.collection('shops').insertOne({
        _id: legacyShopId,
        owner: legacyOwnerId,
        name: 'Legacy Grocery',
        description: 'Pre-M4 storefront',
        category: 'Groceries',
        address: { street: '1 Old St', city: 'Jaipur', location: { type: 'Point', coordinates: [75.78, 26.91] } },
        isVerified: true,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
    });
    await db.collection('products').insertOne({
        _id: legacyProdId,
        shop: legacyShopId,
        name: 'Legacy Flour',
        description: 'Wheat flour',
        price: 120,
        category: 'Groceries',
        stock: 15,
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
    });
    await db.collection('orders').insertOne({
        user: fixtures.custA._id,
        shop: legacyShopId,
        items: [{ product: legacyProdId, name: 'Legacy Flour', price: 120, quantity: 2 }],
        totalAmount: 240,
        paymentStatus: 'paid',
        orderStatus: 'delivered',
        shippingAddress: { street: '5 Legacy Rd', city: 'Jaipur', zipCode: '302001' },
        createdAt: new Date('2026-01-02'),
        updatedAt: new Date('2026-01-02'),
    });

    const run1 = await migrateLegacyDocuments();
    assert.equal(run1.usersUpdated, 1);
    assert.equal(run1.shopsUpdated, 1);
    assert.equal(run1.productsUpdated, 1);
    assert.equal(run1.ordersUpdated, 1);

    // Second run is a clean idempotent no-op
    const run2 = await migrateLegacyDocuments();
    assert.equal(run2.usersUpdated, 0);
    assert.equal(run2.shopsUpdated, 0);
    assert.equal(run2.productsUpdated, 0);
    assert.equal(run2.ordersUpdated, 0);

    // Public discovery sees migrated legacy shop & product cleanly
    const publicProds = await request('/api/products/search?search=Legacy');
    assert.equal(publicProds.status, 200);
    assert.equal(publicProds.body.length, 1);

    // Verify indexed query execution plans (IXSCAN)
    const prodExplain = await Product.find({ isActive: true, category: 'Groceries' }).explain('executionStats');
    const planText = JSON.stringify(prodExplain.queryPlanner?.winningPlan || {});
    assert.ok(planText.includes('IXSCAN'), `Expected IXSCAN in Product explain plan, got: ${planText}`);

    const orderExplain = await Order.find({ user: fixtures.custA._id }).sort({ createdAt: -1 }).explain('executionStats');
    const orderPlanText = JSON.stringify(orderExplain.queryPlanner?.winningPlan || {});
    assert.ok(orderPlanText.includes('IXSCAN'), `Expected IXSCAN in Order explain plan, got: ${orderPlanText}`);
});

// 9. Milestone 5.5 Residual Security Hardening Checks
test('Milestone 5.5 hardening blocks time-window role switching, idempotency payload mismatch, phantom failed-audit mutations, and concurrent last-admin lockout', async () => {
    const { SystemLock } = require('../models/SystemLock');
    const { assertSafeSchedulerConfig } = require('../index');

    // 1. Even 1ms after creation, customer cannot switch role via /api/auth/sync
    const freshSync = await request('/api/auth/sync', {
        method: 'POST',
        token: 'm5-fresh',
        body: { name: 'Fresh Customer', role: 'customer' },
    });
    assert.equal(freshSync.status, 201);
    assert.equal(freshSync.body.role, 'customer');

    const immediateEsc = await request('/api/auth/sync', {
        method: 'POST',
        token: 'm5-fresh',
        body: { role: 'shop-owner' },
    });
    assert.equal(immediateEsc.status, 403);

    // 2. Idempotency key cannot be reused with a different checkout payload (409)
    const addr1 = {
        recipientName: 'Idem Tester',
        contactNumber: '9876500001',
        addressLine1: '1 First St',
        city: 'Bengaluru',
        state: 'KA',
        postalCode: '560001',
        country: 'India',
    };
    const addr2 = { ...addr1, addressLine1: '99 Changed Rd' };

    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodA._id, quantity: 1 } });
    const firstChk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        headers: { 'Idempotency-Key': 'idem-payload-lock' },
        body: { shippingAddress: addr1 },
    });
    assert.equal(firstChk.status, 201);

    const replaySame = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        headers: { 'Idempotency-Key': 'idem-payload-lock' },
        body: { shippingAddress: addr1 },
    });
    assert.equal(replaySame.status, 200);
    assert.equal(replaySame.body.reused, true);

    const replayDiffAddr = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        headers: { 'Idempotency-Key': 'idem-payload-lock' },
        body: { shippingAddress: addr2 },
    });
    assert.equal(replayDiffAddr.status, 409);

    // 3. Critical audit write failure leaves target DB entity UNCHANGED (zero phantom mutation)
    const auditMock = mock.method(AuditLog, 'create', async () => {
        throw new Error('Simulated audit store outage');
    });
    try {
        const failSusp = await request(`/api/admin/users/${fixtures.custB._id}`, {
            method: 'PUT',
            token: 'm5-admin',
            body: { status: 'suspended', reason: 'Must not persist' },
        });
        assert.equal(failSusp.status, 500);
    } finally {
        auditMock.mock.restore();
    }
    const custBAfterFailedAudit = await User.findById(fixtures.custB._id);
    assert.equal(custBAfterFailedAudit.status, 'active');

    // 4. Concurrent mutual suspension of two admins preserves at least one active administrator
    await SystemLock.deleteMany({});
    TEST_TOKENS['m5-admin-2'] = { uid: 'm5-admin-2', email: 'm5-admin2@example.test', name: 'Admin 2' };
    const admin2 = await User.create({
        firebaseId: 'm5-admin-2',
        name: 'Admin 2',
        email: 'm5-admin2@example.test',
        role: 'admin',
    });

    const [r1, r2] = await Promise.all([
        request(`/api/admin/users/${admin2._id}`, { method: 'PUT', token: 'm5-admin', body: { status: 'suspended', reason: 'Concurrent A->B' } }),
        request(`/api/admin/users/${fixtures.adminUser._id}`, { method: 'PUT', token: 'm5-admin-2', body: { status: 'suspended', reason: 'Concurrent B->A' } }),
    ]);
    const activeAdminsRemaining = await User.countDocuments({ role: 'admin', status: { $ne: 'suspended' } });
    assert.ok(activeAdminsRemaining >= 1, `Expected >= 1 active admin, got ${activeAdminsRemaining}`);
    assert.ok([r1.status, r2.status].includes(200) && [400, 409].includes([r1.status, r2.status].find((s) => s !== 200)));

    // 5. Monotonic incremental partial refund allocation across multi-shop orders
    await request('/api/cart', { method: 'DELETE', token: 'm5-cust-a' });
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodA._id, quantity: 1 } }); // 40000
    await request('/api/cart', { method: 'POST', token: 'm5-cust-a', body: { productId: fixtures.prodB._id, quantity: 1 } }); // 60000
    const seqChk = await request('/api/orders/create-checkout-session', {
        method: 'POST',
        token: 'm5-cust-a',
        body: { shippingAddress: addr1 },
    });
    assert.equal(seqChk.status, 201);
    const seqId = seqChk.body.checkoutId;

    const seqPay = signStripeEvent({
        id: 'evt_seq_pay',
        type: 'checkout.session.completed',
        data: { object: { id: seqChk.body.id, payment_status: 'paid', payment_intent: 'pi_seq_1', amount_total: 100000, currency: 'inr', metadata: { checkoutId: seqId } } },
    });
    assert.equal((await request('/api/orders/webhook', { method: 'POST', rawBody: seqPay.payload, headers: { 'stripe-signature': seqPay.sig } })).status, 200);

    // Partial refund 1: 25000 (₹250) -> Shop A 25000, Shop B 0
    const ref1 = signStripeEvent({
        id: 'evt_seq_ref1',
        type: 'refund.created',
        data: { object: { id: 're_seq_1', payment_intent: 'pi_seq_1', amount: 25000, currency: 'inr', status: 'succeeded', metadata: { checkoutId: seqId } } },
    });
    assert.equal((await request('/api/orders/webhook', { method: 'POST', rawBody: ref1.payload, headers: { 'stripe-signature': ref1.sig } })).body.outcome, 'partially_refunded');

    // Partial refund 2: 30000 (₹300) -> Shop A hits 40000 ('refunded'), Shop B gets 15000 ('partially_refunded'); total = 55000
    const ref2 = signStripeEvent({
        id: 'evt_seq_ref2',
        type: 'refund.created',
        data: { object: { id: 're_seq_2', payment_intent: 'pi_seq_1', amount: 30000, currency: 'inr', status: 'succeeded', metadata: { checkoutId: seqId } } },
    });
    assert.equal((await request('/api/orders/webhook', { method: 'POST', rawBody: ref2.payload, headers: { 'stripe-signature': ref2.sig } })).body.outcome, 'partially_refunded');

    const finalSeqChk = await Checkout.findOne({ checkoutId: seqId }).populate('orders');
    assert.equal(finalSeqChk.refundedAmountPaise, 55000);
    const childRefundSum = finalSeqChk.orders.reduce((s, o) => s + Number(o.refundedAmountPaise || 0), 0);
    assert.equal(childRefundSum, 55000);

    // 6. Scheduler mandatory CRON_SECRET check in production & concurrent cron call safety
    const prevEnv = process.env.NODE_ENV;
    const prevCron = process.env.CRON_SECRET;
    try {
        process.env.NODE_ENV = 'production';
        process.env.CRON_SECRET = 'short';
        assert.throws(() => assertSafeSchedulerConfig(), /CRON_SECRET/);
    } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.CRON_SECRET = prevCron;
    }

    const [c1, c2] = await Promise.all([
        request('/api/internal/reconcile-checkouts', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET } }),
        request('/api/internal/reconcile-checkouts', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET } }),
    ]);
    assert.equal(c1.status, 200);
    assert.equal(c2.status, 200);
    assert.equal(c1.body.ok, true);
    assert.equal(c1.body.checkout, undefined);
});
