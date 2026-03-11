require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Product = require('../models/Product');

const seedData = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to DB for seeding...');

        // Clear existing data (optional, but good for a fresh look)
        await User.deleteMany({});
        await Shop.deleteMany({});
        await Product.deleteMany({});

        console.log('Cleared existing data.');

        // Create Owner
        const owner = await User.create({
            firebaseId: 'owner-123',
            name: 'Rajesh Kumar',
            email: 'owner@example.com',
            role: 'shop-owner'
        });

        // Create Customer
        await User.create({
            firebaseId: 'customer-123',
            name: 'Amit Singh',
            email: 'customer@example.com',
            role: 'customer'
        });

        // Create Shops
        const shops = await Shop.insertMany([
            {
                owner: owner._id,
                name: 'Organic Roots India',
                description: 'Fresh organic produce sourced directly from farmers across Karnataka. We prioritize health and sustainability.',
                category: 'Groceries',
                address: {
                    street: '12th Main, Indiranagar',
                    city: 'Bengaluru',
                    state: 'Karnataka',
                    zipCode: '560038',
                    location: { type: 'Point', coordinates: [77.6408, 12.9784] }
                },
                image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=80',
                isVerified: true
            },
            {
                owner: owner._id,
                name: 'Tech Zone Delhi',
                description: 'High-end gaming rigs, latest smartphones, and authentic electronics repair in the heart of Nehru Place.',
                category: 'Electronics',
                address: {
                    street: 'Nehru Place Complex',
                    city: 'New Delhi',
                    state: 'Delhi',
                    zipCode: '110019',
                    location: { type: 'Point', coordinates: [77.2512, 28.5487] }
                },
                image: 'https://images.unsplash.com/photo-1531297484001-80022131f5a1?auto=format&fit=crop&w=800&q=80',
                isVerified: true
            },
            {
                owner: owner._id,
                name: 'Mumbai Threads',
                description: 'Contemporary Indian fashion, handcrafted accessories, and designer streetwear for the urban youth.',
                category: 'Fashion',
                address: {
                    street: 'Linking Road, Bandra West',
                    city: 'Mumbai',
                    state: 'Maharashtra',
                    zipCode: '400050',
                    location: { type: 'Point', coordinates: [72.8335, 19.0600] }
                },
                image: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=800&q=80'
            },
            {
                owner: owner._id,
                name: 'Ayurveda Life',
                description: 'Traditional Ayurvedic supplements, herbal skincare, and organic wellness products for a mindful lifestyle.',
                category: 'Health',
                address: {
                    street: 'Mall Road',
                    city: 'Rishikesh',
                    state: 'Uttarakhand',
                    zipCode: '249201',
                    location: { type: 'Point', coordinates: [78.2676, 30.0869] }
                },
                image: 'https://images.unsplash.com/photo-1552046122-03184de85e08?auto=format&fit=crop&w=800&q=80',
                isVerified: true
            },
            {
                owner: owner._id,
                name: 'Jaipur Home Decor',
                description: 'Exquisite hand-painted pottery, ethnic furniture, and vibrant home essentials from the Pink City.',
                category: 'Home & Living',
                address: {
                    street: 'Johri Bazar',
                    city: 'Jaipur',
                    state: 'Rajasthan',
                    zipCode: '302003',
                    location: { type: 'Point', coordinates: [75.8267, 26.9196] }
                },
                image: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&q=80'
            },
            {
                owner: owner._id,
                name: 'Heritage Toys',
                description: 'Classic wooden toys, traditional Indian games, and limited-edition hobby collectibles for all ages.',
                category: 'Electronics',
                address: {
                    street: 'S.P. Road',
                    city: 'Bengaluru',
                    state: 'Karnataka',
                    zipCode: '560002',
                    location: { type: 'Point', coordinates: [77.5855, 12.9654] }
                },
                image: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=80'
            }
        ]);

        // Create Products
        await Product.insertMany([
            // Shop 0: Groceries
            { shop: shops[0]._id, name: 'Premium Alphonso Mangoes', description: 'Handpicked Ratnagiri Alphonso mangoes, naturally ripened.', price: 1200, category: 'Fruits', stock: 50, image: 'https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=800&q=80' },
            { shop: shops[0]._id, name: 'Basmati Rice (5kg)', description: 'Extra long grain aged Basmati rice with rich aroma.', price: 850, category: 'Grain', stock: 100, image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80' },
            { shop: shops[0]._id, name: 'Organic Turmeric Powder', description: 'High curcumin content turmeric, stone-ground and pure.', price: 180, category: 'Spices', stock: 200, image: 'https://images.unsplash.com/photo-1615485245452-1193355d2786?auto=format&fit=crop&w=800&q=80' },

            // Shop 1: Electronics
            { shop: shops[1]._id, name: 'Wireless Noise-Canceling Earbuds', description: 'True wireless stereo with deep bass and active noise cancellation.', price: 4499, category: 'Audio', stock: 30, image: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80' },
            { shop: shops[1]._id, name: 'Mechanical Gaming Keyboard', description: 'Backlit mechanical keys with high response rate for pro gamers.', price: 2999, category: 'Accessories', stock: 20, image: 'https://images.unsplash.com/photo-1511467687858-23d96c32e4ae?auto=format&fit=crop&w=800&q=80' },

            // Shop 2: Fashion
            { shop: shops[2]._id, name: 'Handcrafted Cotton Kurta', description: 'Breathable hand-woven cotton kurta with traditional Chikankari work.', price: 1599, category: 'Clothing', stock: 40, image: 'https://images.unsplash.com/photo-1583391733956-6c78276477e2?auto=format&fit=crop&w=800&q=80' },
            { shop: shops[2]._id, name: 'Tan Leather Kolhapuri Chappals', description: 'Authentic handcrafted leather footwear from Kolhapur.', price: 899, category: 'Footwear', stock: 60, image: 'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=800&q=80' },

            // Shop 3: Health
            { shop: shops[3]._id, name: 'Pure Ashwagandha Tablets', description: 'Standardized root extract for stress relief and vitality.', price: 450, category: 'Supplements', stock: 150, image: 'https://images.unsplash.com/photo-15840174443b1-27bbd3002e33?auto=format&fit=crop&w=800&q=80' },
            { shop: shops[3]._id, name: 'Organic Herbal Tea Infusion', description: 'A calming blend of Tulsi, Ginger, and Lemon Grass.', price: 320, category: 'Beverages', stock: 80, image: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=800&q=80' },

            // Shop 4: Home & Living
            { shop: shops[4]._id, name: 'Blue Pottery Flower Vase', description: 'Classic Jaipuri blue pottery vase with intricate floral designs.', price: 1250, category: 'Decor', stock: 15, image: 'https://images.unsplash.com/photo-1581783898377-1c85bf937427?auto=format&fit=crop&w=800&q=80' },
            { shop: shops[4]._id, name: 'Hand-Tufted Cotton Rug', description: 'Large 4x6 feet rug with ethnic patterns, perfect for living rooms.', price: 3500, category: 'Furnishing', stock: 10, image: 'https://images.unsplash.com/photo-1531835551805-16d864c8d311?auto=format&fit=crop&w=800&q=80' },

            // Shop 5: Electronics/Hobbies
            { shop: shops[5]._id, name: 'Wooden Puzzle Set (India Map)', description: 'Educational wooden puzzle featuring all states and capitals.', price: 650, category: 'Learning', stock: 25, image: 'https://images.unsplash.com/photo-1515488764276-beab7607c1e6?auto=format&fit=crop&w=800&q=80' }
        ]);

        console.log('Successfully seeded 6 Indian shops and 12 products!');
        process.exit();
    } catch (error) {
        console.error('Error seeding data:', error);
        process.exit(1);
    }
};

seedData();
