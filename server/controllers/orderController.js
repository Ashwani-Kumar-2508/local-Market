const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const stripe = require('stripe')(process.env.STRIPE_SECRET);

// @desc    Create Stripe Checkout Session
// @route   POST /api/orders/create-checkout-session
// @access  Private (Customer)
const createCheckoutSession = async (req, res) => {
    try {
        const { items, totalAmount } = req.body;

        if (!items || items.length === 0) {
            return res.status(400).json({ message: 'No items in cart' });
        }

        // We assume all items from the same shop for simplicity in this MVP
        // In a real app, you'd handle multiple shops or split orders
        const shopId = items[0].product.shop;

        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: items.map(item => ({
                price_data: {
                    currency: 'inr',
                    product_data: {
                        name: item.product.name,
                        images: [item.product.image],
                    },
                    unit_amount: Math.round(item.product.price * 100),
                },
                quantity: item.quantity,
            })),
            mode: 'payment',
            success_url: `${process.env.FRONTEND_URL}/orders?success=true&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${process.env.FRONTEND_URL}/cart?canceled=true`,
            metadata: {
                userId: req.user._id.toString(),
                shopId: shopId.toString(),
                items: JSON.stringify(items.map(i => ({ product: i.product._id, quantity: i.quantity, price: i.product.price })))
            }
        });

        res.json({ id: session.id, url: session.url });
    } catch (error) {
        console.error('Stripe Session Error:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Create new order (after successful payment)
// @route   POST /api/orders
// @access  Private (Customer)
const createOrder = async (req, res) => {
    const { shopId, items, totalAmount, shippingAddress, paymentId } = req.body;

    if (items && items.length === 0) {
        return res.status(400).json({ message: 'No ordered items' });
    }

    try {
        // Create Stripe Payment Intent
        const paymentIntent = await stripe.paymentIntents.create({
            amount: Math.round(totalAmount * 100), // amount in cents
            currency: 'inr',
            payment_method: paymentId,
            confirm: true,
            automatic_payment_methods: {
                enabled: true,
                allow_redirects: 'never'
            }
        });

        const order = new Order({
            user: req.user._id,
            shop: shopId,
            items,
            totalAmount,
            shippingAddress,
            paymentStatus: 'paid',
            paymentId: paymentIntent.id
        });

        const createdOrder = await order.save();

        // Clear cart after order
        await Cart.findOneAndUpdate({ user: req.user._id }, { items: [] });

        res.status(201).json(createdOrder);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id).populate('user', 'name email').populate('shop', 'name');

        if (order) {
            if (order.user._id.toString() !== req.user._id.toString() && req.user.role !== 'shop-owner') {
                return res.status(401).json({ message: 'Not authorized' });
            }
            res.json(order);
        } else {
            res.status(404).json({ message: 'Order not found' });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
        res.json(orders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get shop orders
// @route   GET /api/orders/shop/:shopId
// @access  Private (Shop Owner)
const getShopOrders = async (req, res) => {
    try {
        const orders = await Order.find({ shop: req.params.shopId }).populate('user', 'name').sort({ createdAt: -1 });
        res.json(orders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update order status
// @route   PUT /api/orders/:id/status
// @access  Private (Shop Owner)
const updateOrderStatus = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id).populate('user', 'name email').populate('shop', 'name');
        if (!order) return res.status(404).json({ message: 'Order not found' });

        order.orderStatus = req.body.status;
        order.statusHistory.push({ status: req.body.status, timestamp: new Date() });
        const updatedOrder = await order.save();

        // Send Email Notification if Shipped, Out for delivery, or Delivered
        if (['shipped', 'out-for-delivery', 'delivered'].includes(req.body.status)) {
            let statusMessage = 'Your order status has been updated.';
            if (req.body.status === 'shipped') statusMessage = 'Your order has been shipped and is on its way!';
            if (req.body.status === 'out-for-delivery') statusMessage = 'Your order is out for delivery!';
            if (req.body.status === 'delivered') statusMessage = 'Your order has been delivered. Enjoy your purchase!';

            const emailHtml = `
                <h2>Order Update from LocalShop Marketplace</h2>
                <p>Hello ${order.user.name},</p>
                <p>Good news! Your order from <strong>${order.shop.name}</strong> is now <strong>${req.body.status.toUpperCase()}</strong>.</p>
                <p>${statusMessage}</p>
                <p>Order ID: ${order._id}</p>
                <br />
                <p>Thank you for shopping local!</p>
            `;

            try {
                await sendEmail({
                    email: order.user.email,
                    subject: `Your Order is ${req.body.status.toUpperCase()}`,
                    html: emailHtml
                });
            } catch (emailErr) {
                console.error("Failed to send order status email:", emailErr);
                // Do not crash the API if email fails
            }
        }

        res.json(updatedOrder);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Confirm Stripe Payment and Create Order
// @route   POST /api/orders/confirm
// @access  Private (Customer)
const confirmPayment = async (req, res) => {
    const { sessionId } = req.body;
    try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);

        if (session.payment_status === 'paid') {
            const metadata = session.metadata;
            const items = JSON.parse(metadata.items);

            // Check if order already exists for this payment intent
            const existingOrder = await Order.findOne({ paymentId: session.payment_intent });
            if (existingOrder) {
                return res.json(existingOrder);
            }

            const order = new Order({
                user: metadata.userId,
                shop: metadata.shopId,
                items: items,
                totalAmount: session.amount_total / 100,
                paymentStatus: 'paid',
                paymentId: session.payment_intent,
                orderStatus: 'placed'
            });

            const createdOrder = await order.save();

            // Update product stock
            for (const item of items) {
                await Product.findByIdAndUpdate(item.product, {
                    $inc: { stock: -item.quantity }
                });
            }

            // Clear cart
            await Cart.findOneAndUpdate({ user: metadata.userId }, { items: [] });

            res.status(201).json(createdOrder);
        } else {
            res.status(400).json({ message: 'Payment not completed' });
        }
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { createCheckoutSession, confirmPayment, createOrder, getOrderById, getMyOrders, getShopOrders, updateOrderStatus };
