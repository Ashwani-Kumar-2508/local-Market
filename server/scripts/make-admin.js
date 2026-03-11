/**
 * Admin Setup Script
 * ==================
 * Run this to promote any existing user to admin role.
 * 
 * Usage: node server/scripts/make-admin.js <email>
 * Example: node server/scripts/make-admin.js ashwani@example.com
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');

const email = process.argv[2];

if (!email) {
    console.log('\n❌ Please provide an email address.');
    console.log('   Usage: node server/scripts/make-admin.js <email>\n');
    process.exit(1);
}

const run = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('✅ Connected to MongoDB');

        const user = await User.findOne({ email: email.toLowerCase() });

        if (!user) {
            console.log(`\n❌ No user found with email: ${email}`);
            console.log('\n📋 Available users:');
            const users = await User.find({}, 'email name role').limit(10);
            users.forEach(u => console.log(`   ${u.email} (${u.role}) - ${u.name}`));
            process.exit(1);
        }

        if (user.role === 'admin') {
            console.log(`\n✅ ${user.name} (${user.email}) is already an admin.`);
            process.exit(0);
        }

        const previousRole = user.role;
        user.role = 'admin';
        await user.save();

        console.log(`\n🎉 SUCCESS! User promoted to admin:`);
        console.log(`   Name:  ${user.name}`);
        console.log(`   Email: ${user.email}`);
        console.log(`   Role:  ${previousRole} → admin\n`);
        console.log('   Now log out and log back in to see the Admin Panel.\n');
    } catch (error) {
        console.error('❌ Error:', error.message);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
};

run();
