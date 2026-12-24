/**
 * Extract a normalized string ID from either a populated document object or a raw ObjectId string.
 */
export function getEntityId(entity) {
    if (!entity) return null;
    if (typeof entity === 'string') return entity;
    if (typeof entity === 'object' && entity._id) return String(entity._id);
    if (typeof entity.toString === 'function') return String(entity.toString());
    return null;
}

/**
 * Determine if the current authenticated application user owns the given shop.
 * Supports both populated (`shop.owner._id`) and unpopulated (`shop.owner`) references.
 * Frontend checks only control UI visibility; backend middleware enforces authorization.
 */
export function isShopOwner(shop, userData) {
    if (!shop || !userData || userData.role !== 'shop-owner') return false;
    const ownerId = getEntityId(shop.owner);
    const userId = getEntityId(userData._id);
    if (!ownerId || !userId) return false;
    return ownerId === userId;
}
