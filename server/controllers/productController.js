const Product = require('../models/Product');
const Shop = require('../models/Shop');

// @desc    Get products by shop
// @route   GET /api/products/shop/:shopId
// @access  Public
const getProductsByShop = async (req, res) => {
    try {
        const products = await Product.find({ shop: req.params.shopId });
        res.json(products);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Add product
// @route   POST /api/products
// @access  Private (Shop Owner)
const addProduct = async (req, res) => {
    const { shopId, shop: bodyShopId, name, description, price, category, stock = 10, image } = req.body;
    const finalShopId = shopId || bodyShopId;

    try {
        if (!finalShopId) return res.status(400).json({ message: 'Shop ID is required' });

        const shop = await Shop.findById(finalShopId);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        if (shop.owner.toString() !== req.user._id.toString()) {
            return res.status(401).json({ message: 'Not authorized' });
        }

        const product = await Product.create({
            shop: finalShopId,
            name,
            description,
            price,
            category,
            stock,
            image
        });

        res.status(201).json(product);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update product
// @route   PUT /api/products/:id
// @access  Private (Owner)
const updateProduct = async (req, res) => {
    try {
        let product = await Product.findById(req.params.id).populate('shop');
        if (!product) return res.status(404).json({ message: 'Product not found' });

        if (product.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(401).json({ message: 'Not authorized' });
        }

        product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(product);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Delete product
// @route   DELETE /api/products/:id
// @access  Private (Owner)
const deleteProduct = async (req, res) => {
    try {
        const product = await Product.findById(req.params.id).populate('shop');
        if (!product) return res.status(404).json({ message: 'Product not found' });

        if (product.shop.owner.toString() !== req.user._id.toString()) {
            return res.status(401).json({ message: 'Not authorized' });
        }

        await product.deleteOne();
        res.json({ message: 'Product removed' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { getProductsByShop, addProduct, updateProduct, deleteProduct };
