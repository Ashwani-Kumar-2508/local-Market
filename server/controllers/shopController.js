const Shop = require('../models/Shop');

// @desc    Get all shops
// @route   GET /api/shops
// @access  Public
const getShops = async (req, res) => {
    try {
        const { lat, lng, radius = 5000 } = req.query; // radius in meters

        let query = {};

        if (lat && lng) {
            query["address.location"] = {
                $near: {
                    $geometry: {
                        type: "Point",
                        coordinates: [parseFloat(lng), parseFloat(lat)]
                    },
                    $maxDistance: parseInt(radius)
                }
            };
        }

        const shops = await Shop.find(query);
        res.json(shops);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get single shop
// @route   GET /api/shops/:id
// @access  Public
const getShopById = async (req, res) => {
    try {
        const shop = await Shop.findById(req.params.id).populate('owner', 'name email');
        if (!shop) return res.status(404).json({ message: 'Shop not found' });
        res.json(shop);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Register a shop
// @route   POST /api/shops
// @access  Private (Shop Owner)
const registerShop = async (req, res) => {
    const { name, description, category, address, image } = req.body;

    try {
        // Enforce a default location if none provided to satisfy 2dsphere index if necessary
        const shopAddress = {
            ...address,
            location: {
                type: 'Point',
                coordinates: [0, 0] // Default to 0,0 if no geo calculation is yet implemented
            }
        };

        const shop = await Shop.create({
            owner: req.user._id,
            name,
            description,
            category,
            address: shopAddress,
            image
        });
        res.status(201).json(shop);
    } catch (error) {
        console.error('Registration Error:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update shop
// @route   PUT /api/shops/:id
// @access  Private (Owner only)
const updateShop = async (req, res) => {
    try {
        let shop = await Shop.findById(req.params.id);
        if (!shop) return res.status(404).json({ message: 'Shop not found' });

        if (shop.owner.toString() !== req.user._id.toString()) {
            return res.status(401).json({ message: 'Not authorized' });
        }

        shop = await Shop.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(shop);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { getShops, getShopById, registerShop, updateShop };
