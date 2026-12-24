export const DEFAULT_PRODUCT_IMAGE = '/demo/fallback-product.svg';
export const DEFAULT_SHOP_IMAGE = '/demo/fallback-shop.svg';

const UNRELIABLE_PLACEHOLDER_PATTERN = /via\.placeholder\.com/i;

export function getSafeImageUrl(url, fallback = DEFAULT_PRODUCT_IMAGE) {
    if (!url || typeof url !== 'string' || !url.trim()) {
        return fallback;
    }
    if (UNRELIABLE_PLACEHOLDER_PATTERN.test(url)) {
        return fallback;
    }
    return url;
}

export function handleImageError(event, fallback = DEFAULT_PRODUCT_IMAGE) {
    const img = event.currentTarget;
    if (img.dataset.fallbackApplied === 'true') {
        img.onerror = null;
        return;
    }
    img.dataset.fallbackApplied = 'true';
    img.onerror = null;
    img.src = fallback;
}
