/**
 * Extract Leaflet [lat, lng] from GeoJSON [lng, lat] coordinates stored under shop.address.location.
 */
export function getShopLatLng(shop) {
    const coords = shop?.address?.location?.coordinates ?? shop?.location?.coordinates;
    if (!Array.isArray(coords) || coords.length !== 2) return null;

    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat === 0 && lng === 0) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

    return [lat, lng];
}

/**
 * Compute straight-line distance in kilometers between two [lat, lng] points.
 * Returns null if either coordinate is unavailable.
 */
export function calculateDistanceKm(userLocation, shop) {
    if (!userLocation || !Number.isFinite(userLocation.lat) || !Number.isFinite(userLocation.lng)) {
        return null;
    }
    const shopLatLng = getShopLatLng(shop);
    if (!shopLatLng) return null;

    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(shopLatLng[0] - userLocation.lat);
    const dLng = toRad(shopLatLng[1] - userLocation.lng);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(userLocation.lat)) *
            Math.cos(toRad(shopLatLng[0])) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}
