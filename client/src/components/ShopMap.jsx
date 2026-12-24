import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import { Alert, Badge, Button, Card, Col, Row, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { MapPin, Store } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';
import iconRetina from 'leaflet/dist/images/marker-icon-2x.png';
import { DEFAULT_SHOP_IMAGE, getSafeImageUrl, handleImageError } from '../utils/imageFallback';
import { getShopLatLng } from '../utils/geo';

const DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconRetinaUrl: iconRetina,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
});
L.Marker.prototype.options.icon = DefaultIcon;

const DEFAULT_CENTER = [20.5937, 78.9629];
const DEFAULT_ZOOM = 4;

const MapViewportUpdater = ({ mappableShops, userLocation, selectedShopId }) => {
    const map = useMap();

    useEffect(() => {
        if (selectedShopId) {
            const match = mappableShops.find((entry) => entry.shop._id === selectedShopId);
            if (match) {
                map.setView(match.latLng, Math.max(map.getZoom(), 11), { animate: true });
                return;
            }
        }
        if (userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng)) {
            map.setView([userLocation.lat, userLocation.lng], 12);
            return;
        }
        if (mappableShops.length === 1) {
            map.setView(mappableShops[0].latLng, 12);
            return;
        }
        if (mappableShops.length > 1) {
            const bounds = L.latLngBounds(mappableShops.map((entry) => entry.latLng));
            map.fitBounds(bounds, { padding: [45, 45], maxZoom: 12 });
            return;
        }
        map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    }, [map, mappableShops, userLocation, selectedShopId]);

    return null;
};

const ShopMap = ({
    shops = [],
    userLocation = null,
    loading = false,
    error = '',
    selectedShopId = null,
    onSelectShop = null,
    compact = false,
}) => {
    const [tileError, setTileError] = useState(false);
    const markerRefs = useRef({});

    const mappableShops = useMemo(() => {
        return shops
            .map((shop) => {
                const latLng = getShopLatLng(shop);
                return latLng ? { shop, latLng } : null;
            })
            .filter(Boolean);
    }, [shops]);

    useEffect(() => {
        if (selectedShopId && markerRefs.current[selectedShopId]) {
            markerRefs.current[selectedShopId].openPopup();
        }
    }, [selectedShopId]);

    const unmappedCount = shops.length - mappableShops.length;
    const center = userLocation ? [userLocation.lat, userLocation.lng] : DEFAULT_CENTER;
    const zoom = userLocation ? 12 : DEFAULT_ZOOM;

    const mapContent = (
        <>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                    <h3 className="h5 fw-bold mb-0 d-flex align-items-center gap-2">
                        <MapPin size={18} style={{ color: 'var(--ls-forest)' }} /> Storefront Map
                    </h3>
                    {unmappedCount > 0 && !loading && (
                        <p className="small mb-0 mt-1" style={{ color: 'var(--ls-text-muted)' }}>
                            {unmappedCount} {unmappedCount === 1 ? 'shop has' : 'shops have'} no saved coordinates yet.
                        </p>
                    )}
                </div>
                <Badge bg={mappableShops.length > 0 ? 'success' : 'secondary'} className="px-3 py-2 rounded-pill">
                    {mappableShops.length} Mappable {mappableShops.length === 1 ? 'Shop' : 'Shops'}
                </Badge>
            </div>

            {error && (
                <Alert variant="danger" className="rounded-3 mb-3">
                    {error}
                </Alert>
            )}

            {tileError && (
                <Alert variant="warning" className="rounded-3 mb-3">
                    Map tiles could not be loaded right now. Use the shop directory below to open stores.
                </Alert>
            )}

            {loading ? (
                <Card className="ls-surface d-flex align-items-center justify-content-center" style={{ height: '420px' }}>
                    <Spinner animation="border" variant="primary" className="mb-2" />
                    <span className="small fw-medium" style={{ color: 'var(--ls-text-muted)' }}>
                        Loading map locations...
                    </span>
                </Card>
            ) : mappableShops.length === 0 ? (
                <div className="ls-empty-state">
                    <Store size={38} className="mx-auto mb-3 opacity-50" />
                    <h4 className="h6 fw-bold mb-2">No mappable shops for the current filter</h4>
                    <p className="small mb-0" style={{ color: 'var(--ls-text-muted)' }}>
                        {shops.length > 0
                            ? 'Matching shops do not have saved latitude/longitude coordinates.'
                            : 'Clear your search or GPS filter to view available shops.'}
                    </p>
                </div>
            ) : (
                <>
                    <Card className="ls-surface overflow-hidden" style={{ height: compact ? '440px' : '480px' }}>
                        <MapContainer center={center} zoom={zoom} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
                            <TileLayer
                                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                                eventHandlers={{
                                    tileerror: () => setTileError(true),
                                    tileload: () => setTileError(false),
                                }}
                            />
                            <MapViewportUpdater
                                mappableShops={mappableShops}
                                userLocation={userLocation}
                                selectedShopId={selectedShopId}
                            />

                            {userLocation && (
                                <Marker position={[userLocation.lat, userLocation.lng]}>
                                    <Popup>
                                        <strong>Your location</strong>
                                    </Popup>
                                </Marker>
                            )}

                            {mappableShops.map(({ shop, latLng }) => (
                                <Marker
                                    key={shop._id}
                                    position={latLng}
                                    ref={(el) => {
                                        if (el) markerRefs.current[shop._id] = el;
                                    }}
                                    eventHandlers={{
                                        click: () => {
                                            if (onSelectShop) onSelectShop(shop._id);
                                        },
                                    }}
                                >
                                    <Popup>
                                        <div className="text-center p-1" style={{ minWidth: '165px' }}>
                                            <img
                                                src={getSafeImageUrl(shop.image, DEFAULT_SHOP_IMAGE)}
                                                onError={(e) => handleImageError(e, DEFAULT_SHOP_IMAGE)}
                                                alt={shop.name}
                                                style={{ width: '100%', height: '82px', objectFit: 'cover', borderRadius: '8px', marginBottom: '8px' }}
                                            />
                                            <h6 className="fw-bold mb-1">{shop.name}</h6>
                                            <p className="small text-muted mb-1">{shop.category}</p>
                                            {shop.address?.city && (
                                                <p className="small text-muted mb-2">{shop.address.city}</p>
                                            )}
                                            <Button
                                                as={Link}
                                                to={`/shop/${shop._id}`}
                                                size="sm"
                                                variant="primary"
                                                className="w-100 text-white"
                                            >
                                                Visit Shop
                                            </Button>
                                        </div>
                                    </Popup>
                                </Marker>
                            ))}
                        </MapContainer>
                    </Card>

                    {tileError && (
                        <Row className="mt-3 g-3">
                            {mappableShops.map(({ shop }) => (
                                <Col key={shop._id} md={6}>
                                    <Card className="ls-card p-3 h-100">
                                        <div className="d-flex justify-content-between align-items-start gap-2">
                                            <div>
                                                <h6 className="fw-bold mb-1">{shop.name}</h6>
                                                <p className="text-muted small mb-0">
                                                    {shop.category}{shop.address?.city ? ` • ${shop.address.city}` : ''}
                                                </p>
                                            </div>
                                            <Button as={Link} to={`/shop/${shop._id}`} size="sm" variant="outline-primary">
                                                Open
                                            </Button>
                                        </div>
                                    </Card>
                                </Col>
                            ))}
                        </Row>
                    )}
                </>
            )}
        </>
    );

    if (compact) return mapContent;

    return (
        <section id="map" className="py-4">
            <div className="container">{mapContent}</div>
        </section>
    );
};

export default ShopMap;
