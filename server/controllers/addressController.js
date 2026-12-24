const mongoose = require('mongoose');
const Address = require('../models/Address');

const validateAndNormalizeAddress = (input = {}) => {
    const errors = [];
    const recipientName = String(input.recipientName || '').trim();
    const contactNumber = String(input.contactNumber || '').trim();
    const addressLine1 = String(input.addressLine1 || input.street || '').trim();
    const addressLine2 = String(input.addressLine2 || '').trim();
    const city = String(input.city || '').trim();
    const state = String(input.state || '').trim();
    const postalCode = String(input.postalCode || input.zipCode || '').trim();
    const country = String(input.country || 'India').trim();
    const deliveryInstructions = String(input.deliveryInstructions || '').trim();

    if (recipientName.length < 2) errors.push('Recipient name is required');
    const digitsCount = contactNumber.replace(/\D/g, '').length;
    if (digitsCount < 7 || digitsCount > 15) {
        errors.push('Valid contact number (7-15 digits) is required');
    }
    if (addressLine1.length < 3) errors.push('Address line 1 is required');
    if (city.length < 2) errors.push('City is required');
    if (state.length < 2) errors.push('State is required');
    if (postalCode.length < 3 || postalCode.length > 15) errors.push('Valid postal code is required');
    if (country.length < 2) errors.push('Country is required');

    if (errors.length > 0) {
        const err = new Error(errors.join('; '));
        err.statusCode = 400;
        throw err;
    }

    return {
        recipientName,
        contactNumber,
        addressLine1,
        addressLine2,
        city,
        state,
        postalCode,
        country,
        deliveryInstructions,
    };
};

// @desc    Get logged-in user's saved addresses
// @route   GET /api/addresses
// @access  Private
const getAddresses = async (req, res) => {
    try {
        const addresses = await Address.find({ user: req.user._id }).sort({ isDefault: -1, updatedAt: -1 });
        return res.json(addresses);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

// @desc    Create a new saved address
// @route   POST /api/addresses
// @access  Private
const createAddress = async (req, res) => {
    try {
        const normalized = validateAndNormalizeAddress(req.body);
        const isDefault = Boolean(req.body.isDefault);

        if (isDefault) {
            await Address.updateMany({ user: req.user._id }, { $set: { isDefault: false } });
        } else {
            const count = await Address.countDocuments({ user: req.user._id });
            if (count === 0) normalized.isDefault = true;
        }

        const address = await Address.create({
            user: req.user._id,
            ...normalized,
            isDefault: normalized.isDefault ?? isDefault,
        });

        return res.status(201).json(address);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

// @desc    Update a saved address (owner only)
// @route   PUT /api/addresses/:id
// @access  Private
const updateAddress = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid address ID' });
    }

    try {
        const address = await Address.findById(req.params.id);
        if (!address) return res.status(404).json({ message: 'Address not found' });
        if (address.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to modify this address' });
        }

        const normalized = validateAndNormalizeAddress({ ...address.toObject(), ...req.body });
        const hasDefault = Object.prototype.hasOwnProperty.call(req.body, 'isDefault');
        const isDefault = hasDefault ? Boolean(req.body.isDefault) : address.isDefault;

        if (isDefault && !address.isDefault) {
            await Address.updateMany(
                { user: req.user._id, _id: { $ne: address._id } },
                { $set: { isDefault: false } }
            );
        }

        Object.assign(address, normalized, { isDefault });
        await address.save();

        return res.json(address);
    } catch (error) {
        return res.status(error.statusCode || 500).json({ message: error.message });
    }
};

// @desc    Delete a saved address (owner only)
// @route   DELETE /api/addresses/:id
// @access  Private
const deleteAddress = async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ message: 'Invalid address ID' });
    }

    try {
        const address = await Address.findById(req.params.id);
        if (!address) return res.status(404).json({ message: 'Address not found' });
        if (address.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Not authorized to delete this address' });
        }

        await address.deleteOne();
        return res.json({ message: 'Address deleted' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    validateAndNormalizeAddress,
    getAddresses,
    createAddress,
    updateAddress,
    deleteAddress,
};
