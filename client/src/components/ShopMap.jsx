import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { Button, Card, Badge } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { MapPin, Store } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix leaflet icon issue in react
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';
import iconRetina from 'leaflet/dist/images/marker-icon-2x.png';

let DefaultIcon = L.icon({
  iconUrl: icon,
  shadowUrl: iconShadow,
  iconRetinaUrl: iconRetina,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});
L.Marker.prototype.options.icon = DefaultIcon;

const ShopMap = ({ shops, userLocation }) => {
    // Default center to India or User Location
    const center = userLocation ? [userLocation.lat, userLocation.lng] : [20.5937, 78.9629]; 
    const zoom = userLocation ? 12 : 4;

    // Filter out shops that don't have valid non-zero coordinates
    // Assuming shop.location.coordinates = [lng, lat]
    const validShops = shops.filter(shop => shop.location && shop.location.coordinates && (shop.location.coordinates[0] !== 0 || shop.location.coordinates[1] !== 0));

    return (
        <div className="bg-white py-5">
            <div className="container">
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <h2 className="fw-bold mb-0 d-flex align-items-center gap-2">
                        <MapPin className="text-primary" /> Map View
                    </h2>
                    <Badge bg="success" className="px-3 py-2 rounded-pill h6 mb-0">{validShops.length} Mappable Shops</Badge>
                </div>
                
                <Card className="border-0 shadow-sm rounded-4 overflow-hidden" style={{ height: '500px' }}>
                    <MapContainer center={center} zoom={zoom} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
                        <TileLayer
                            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
                            url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                        />
                        
                        {userLocation && (
                            <Marker position={[userLocation.lat, userLocation.lng]}>
                                <Popup>
                                    <strong>You are here</strong>
                                </Popup>
                            </Marker>
                        )}
                        
                        {validShops.map(shop => (
                            <Marker 
                                key={shop._id} 
                                position={[shop.location.coordinates[1], shop.location.coordinates[0]]} // [lat, lng]
                            >
                                <Popup>
                                    <div className="text-center p-2" style={{ minWidth: '150px' }}>
                                        <img src={shop.image} alt={shop.name} style={{ width: '100%', height: '80px', objectFit: 'cover', borderRadius: '8px', marginBottom: '10px' }} />
                                        <h6 className="fw-bold mb-1">{shop.name}</h6>
                                        <p className="small text-muted mb-2">{shop.category}</p>
                                        <Button as={Link} to={`/shop/${shop._id}`} size="sm" variant="primary" className="rounded-pill w-100">
                                            Visit Shop
                                        </Button>
                                    </div>
                                </Popup>
                            </Marker>
                        ))}
                    </MapContainer>
                </Card>
            </div>
        </div>
    );
};

export default ShopMap;
