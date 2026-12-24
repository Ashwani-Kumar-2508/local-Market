const PUBLIC_SHOP_FILTER = {
    isActive: { $ne: false },
    isPaused: { $ne: true },
    $or: [
        { registrationStatus: 'approved' },
        { registrationStatus: { $exists: false } },
        { registrationStatus: null },
    ],
};

const isShopPubliclyVisible = (shop) => {
    if (!shop) return false;
    if (shop.isActive === false) return false;
    if (shop.isPaused === true) return false;
    if (shop.registrationStatus && shop.registrationStatus !== 'approved') return false;
    return true;
};

module.exports = { PUBLIC_SHOP_FILTER, isShopPubliclyVisible };
