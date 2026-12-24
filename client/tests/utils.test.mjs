import test from 'node:test';
import assert from 'node:assert/strict';
import { getShopLatLng, calculateDistanceKm } from '../src/utils/geo.js';
import { isShopOwner, getEntityId } from '../src/utils/ownership.js';
import { getSafeImageUrl, DEFAULT_PRODUCT_IMAGE, DEFAULT_SHOP_IMAGE } from '../src/utils/imageFallback.js';

test('geo helpers parse GeoJSON [lng, lat] and compute Haversine distance accurately', () => {
    const bengaluruShop = {
        address: { location: { type: 'Point', coordinates: [77.6408, 12.9784] } },
    };
    const zeroShop = {
        address: { location: { type: 'Point', coordinates: [0, 0] } },
    };

    assert.deepEqual(getShopLatLng(bengaluruShop), [12.9784, 77.6408]);
    assert.equal(getShopLatLng(zeroShop), null);
    assert.equal(getShopLatLng({}), null);

    const dist = calculateDistanceKm({ lat: 12.9716, lng: 77.5946 }, bengaluruShop);
    assert.ok(dist > 4 && dist < 7, `Expected ~5 km in Bengaluru, got ${dist}`);
    assert.equal(calculateDistanceKm(null, bengaluruShop), null);
});

test('ownership helpers handle populated and unpopulated owner refs safely', () => {
    assert.equal(getEntityId({ _id: 'abc123' }), 'abc123');
    assert.equal(getEntityId('abc123'), 'abc123');

    assert.equal(
        isShopOwner({ owner: { _id: 'u1', name: 'Owner' } }, { _id: 'u1', role: 'shop-owner' }),
        true
    );
    assert.equal(
        isShopOwner({ owner: 'u1' }, { _id: 'u1', role: 'shop-owner' }),
        true
    );
    assert.equal(
        isShopOwner({ owner: { _id: 'u2' } }, { _id: 'u1', role: 'shop-owner' }),
        false
    );
    assert.equal(
        isShopOwner({ owner: 'u1' }, { _id: 'u1', role: 'customer' }),
        false
    );
});

test('imageFallback replaces empty and via.placeholder.com URLs', () => {
    assert.equal(getSafeImageUrl('', DEFAULT_PRODUCT_IMAGE), DEFAULT_PRODUCT_IMAGE);
    assert.equal(getSafeImageUrl('https://via.placeholder.com/300x200', DEFAULT_SHOP_IMAGE), DEFAULT_SHOP_IMAGE);
    assert.equal(getSafeImageUrl('/demo/turmeric-powder.svg', DEFAULT_PRODUCT_IMAGE), '/demo/turmeric-powder.svg');
});
