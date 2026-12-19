import { useEffect, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import AddressSearch from './AddressSearch';
import { geocoder as defaultGeocoder, type Geocoder } from '../lib/geocode';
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
  /** Al tocar el mapa o elegir un resultado de la búsqueda. */
  onPick?: (p: LngLat) => void;
  height?: number;
  /** Muestra la búsqueda por dirección (por defecto, si se puede marcar puntos). */
  search?: boolean;
  geocoder?: Geocoder;
}

const toLatLng = ([lng, lat]: LngLat): [number, number] => [lat, lng];

function ClickHandler({ onPick }: { onPick: (p: LngLat) => void }) {
  useMapEvents({ click: (e) => onPick([e.latlng.lng, e.latlng.lat]) });
  return null;
}

/** Recuerda el centro que se está viendo (para sesgar la búsqueda) y mueve el mapa cuando se elige un lugar. */
function ViewSync({ centerRef, focus }: { centerRef: React.MutableRefObject<LngLat>; focus: LngLat | null }) {
  const map = useMap();
  useMapEvents({ moveend: () => { const c = map.getCenter(); centerRef.current = [c.lng, c.lat]; } });
  useEffect(() => {
    if (focus) map.setView(toLatLng(focus), Math.max(map.getZoom(), 16));
  }, [focus, map]);
  return null;
}

/** Mapa de OpenStreetMap. Las coordenadas entran como [lng, lat], igual que en PostGIS. */
export default function MapView({
  center, zoom = 13, markers = [], lines = [], onPick, height = 320, search, geocoder = defaultGeocoder,
}: Props) {
  const centerRef = useRef<LngLat>(center);
  const [focus, setFocus] = useState<LngLat | null>(null);
  const showSearch = search ?? Boolean(onPick);

  return (
    <>
      {showSearch && (
        <AddressSearch
          geocoder={geocoder}
          near={() => centerRef.current}
          onSelect={(p) => {
            setFocus(p.at);
            onPick?.(p.at);
          }}
        />
      )}
      <div className="map" style={{ height }}>
        <MapContainer center={toLatLng(center)} zoom={zoom} style={{ height: '100%' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ViewSync centerRef={centerRef} focus={focus} />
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
    </>
  );
}
