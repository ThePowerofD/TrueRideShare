import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { LngLat } from '../lib/types';

export interface MapMarker {
  at: LngLat;
  label?: string;
  color?: string;
}

interface Props {
  center: LngLat;
  zoom?: number;
  markers?: MapMarker[];
  lines?: { points: LngLat[]; color?: string }[];
  onPick?: (p: LngLat) => void;
  height?: number;
}

function ClickHandler({ onPick }: { onPick: (p: LngLat) => void }) {
  useMapEvents({ click: (e) => onPick([e.latlng.lng, e.latlng.lat]) });
  return null;
}

const toLatLng = ([lng, lat]: LngLat): [number, number] => [lat, lng];

/** Mapa de OpenStreetMap. Las coordenadas entran como [lng, lat], igual que en PostGIS. */
export default function MapView({ center, zoom = 13, markers = [], lines = [], onPick, height = 320 }: Props) {
  return (
    <div className="map" style={{ height }}>
      <MapContainer center={toLatLng(center)} zoom={zoom} style={{ height: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onPick && <ClickHandler onPick={onPick} />}
        {lines.map((l, i) => (
          <Polyline key={i} positions={l.points.map(toLatLng)} pathOptions={{ color: l.color ?? '#0f766e', weight: 5 }} />
        ))}
        {markers.map((m, i) => (
          <CircleMarker key={i} center={toLatLng(m.at)} radius={8}
            pathOptions={{ color: m.color ?? '#0f766e', fillOpacity: 0.8 }}>
            {m.label && <Tooltip>{m.label}</Tooltip>}
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
