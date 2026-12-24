import { useState, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import { Button, Col, Form, Row, Alert } from 'react-bootstrap';
import { MapPin, Navigation } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';
import iconRetina from 'leaflet/dist/images/marker-icon-2x.png';

const PickerIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconRetinaUrl: iconRetina,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
});

const DEFAULT_FALLBACK = [20.5937, 78.9629];

const MapClickHandler = ({ onPick }) => {
    useMapEvents({
        click(e) {
            onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
        },
    });
    return null;
};

const MapRecenter = ({ position, zoom }) => {
    const map = useMap();
    useEffect(() => {
        if (position) {
            map.setView(position, zoom);
        }
    }, [map, position, zoom]);
    return null;
};

/**
 * Interactive Leaflet coordinate picker storing GeoJSON [longitude, latitude].
 */
const ShopLocationPicker = ({ coordinates = [0, 0], onChange }) => {
    const [locating, setLocating] = useState(false);
    const [geoError, setGeoError] = useState('');

    const lng = Number(coordinates?.[0] ?? 0);
    const lat = Number(coordinates?.[1] ?? 0);
    const hasValidPin =
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        !(lat === 0 && lng === 0) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180;

    const mapCenter = useMemo(() => (hasValidPin ? [lat, lng] : DEFAULT_FALLBACK), [hasValidPin, lat, lng]);
    const mapZoom = hasValidPin ? 14 : 4;

    const updateLatLng = (nextLat, nextLng) => {
        setGeoError('');
        onChange([nextLng, nextLat]);
    };

    const handleUseCurrentLocation = () => {
        if (!navigator.geolocation) {
            setGeoError('Geolocation is not supported by your browser. Click on the map or enter coordinates manually.');
            return;
        }
        setLocating(true);
        setGeoError('');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                updateLatLng(
                    Number(pos.coords.latitude.toFixed(6)),
                    Number(pos.coords.longitude.toFixed(6))
                );
                setLocating(false);
            },
            () => {
                setLocating(false);
                setGeoError('Location permission denied. Click directly on the map or enter coordinates below.');
            }
        );
    };

    return (
        <div className="border rounded-3 p-3 bg-light">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div className="small fw-bold d-flex align-items-center gap-1">
                    <MapPin size={15} style={{ color: 'var(--ls-forest)' }} />
                    Storefront Map Location (Click map or drag pin)
                </div>
                <Button
                    type="button"
                    size="sm"
                    variant="outline-primary"
                    onClick={handleUseCurrentLocation}
                    disabled={locating}
                >
                    <Navigation size={14} /> {locating ? 'Locating...' : 'Use Current Location'}
                </Button>
            </div>

            {geoError && <Alert variant="warning" className="small py-2 mb-2">{geoError}</Alert>}
            {!hasValidPin && (
                <Alert variant="info" className="small py-2 mb-2">
                    Click on the map or enter valid non-zero coordinates so customers can discover your shop on the map.
                </Alert>
            )}

            <div className="rounded-3 overflow-hidden border mb-3" style={{ height: '240px' }}>
                <MapContainer center={mapCenter} zoom={mapZoom} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
                    <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <MapRecenter position={mapCenter} zoom={mapZoom} />
                    <MapClickHandler onPick={updateLatLng} />
                    {hasValidPin && (
                        <Marker
                            position={[lat, lng]}
                            icon={PickerIcon}
                            draggable
                            eventHandlers={{
                                dragend(e) {
                                    const pos = e.target.getLatLng();
                                    updateLatLng(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
                                },
                            }}
                        />
                    )}
                </MapContainer>
            </div>

            <Row className="g-2">
                <Col sm={6}>
                    <Form.Group controlId="shopLatInput">
                        <Form.Label className="small fw-semibold">Latitude (−90 to 90)</Form.Label>
                        <Form.Control
                            type="number"
                            step="any"
                            min="-90"
                            max="90"
                            value={Number.isFinite(lat) ? lat : 0}
                            onChange={(e) => updateLatLng(Number(e.target.value), lng)}
                        />
                    </Form.Group>
                </Col>
                <Col sm={6}>
                    <Form.Group controlId="shopLngInput">
                        <Form.Label className="small fw-semibold">Longitude (−180 to 180)</Form.Label>
                        <Form.Control
                            type="number"
                            step="any"
                            min="-180"
                            max="180"
                            value={Number.isFinite(lng) ? lng : 0}
                            onChange={(e) => updateLatLng(lat, Number(e.target.value))}
                        />
                    </Form.Group>
                </Col>
            </Row>
        </div>
    );
};

export default ShopLocationPicker;
