import { useEffect, useState, type FormEvent } from 'react';
import MapView from '../components/MapView';
import { createRoute, deleteRoute, myRoutes, setRouteActive } from '../lib/api';
import { DAY_LABELS, directionLabel, formatDays, routeWithSite, waitWindow } from '../lib/format';
import { canSuggestRoutes, suggestRoute } from '../lib/routing';
import { useSession } from '../lib/session';
import type { Direction, LngLat, MyRoute } from '../lib/types';

export default function Offer() {
  const { current } = useSession();
  const site: LngLat = [current!.lng, current!.lat];
  const [direction, setDirection] = useState<Direction>('from_work');
  const [time, setTime] = useState('18:00');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [seats, setSeats] = useState(3);
  const [maxWait, setMaxWait] = useState(10);
  const [zone, setZone] = useState('');
  const [drawn, setDrawn] = useState<LngLat[]>([]);
  const [routes, setRoutes] = useState<MyRoute[]>([]);
  const [msg, setMsg] = useState('');

  const load = () => myRoutes(current!.id).then(setRoutes).catch((e) => setMsg(e.message));
  useEffect(() => { load(); }, [current!.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fullPath = routeWithSite(site, drawn, direction);
  const toggleDay = (d: number) => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]));

  const suggest = async () => {
    const far = drawn[drawn.length - 1];
    if (!far) return setMsg('Primero toca en el mapa la zona a donde vas (no tu casa).');
    try {
      const line = direction === 'to_work' ? await suggestRoute(far, site) : await suggestRoute(site, far);
      // Se guarda sin el punto del sitio, que se agrega solo.
      setDrawn(direction === 'to_work' ? line.slice(0, -1) : line.slice(1));
      setMsg('Ruta sugerida. Toca el mapa para agregar puntos o "Deshacer" para quitar.');
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (drawn.length < 1) return setMsg('Dibuja tu ruta tocando el mapa.');
    if (days.length === 0) return setMsg('Elige al menos un día.');
    try {
      await createRoute({
        workplaceId: current!.id, direction, departTime: time, days, seats,
        maxWaitMin: maxWait, zoneLabel: zone, path: fullPath,
      });
      setDrawn([]);
      setMsg('Ruta publicada.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <main className="page">
      <h1>Ofrecer ride</h1>
      <form onSubmit={submit} className="card">
        <div className="row">
          {(['from_work', 'to_work'] as Direction[]).map((d) => (
            <label key={d} className="inline">
              <input type="radio" checked={direction === d} onChange={() => setDirection(d)} /> {directionLabel[d]}
            </label>
          ))}
        </div>
        <p>Toca el mapa para dibujar tu camino {direction === 'from_work' ? 'desde' : 'hacia'} el trabajo.
          Termina en una zona, no en tu casa.</p>
        <MapView
          center={site}
          markers={[{ at: site, label: 'Trabajo', color: '#1d4ed8' }]}
          lines={fullPath.length > 1 ? [{ points: fullPath }] : []}
          onPick={(p) => setDrawn((d) => (direction === 'to_work' ? [p, ...d] : [...d, p]))}
        />
        <div className="row">
          <button type="button" onClick={() => setDrawn((d) => (direction === 'to_work' ? d.slice(1) : d.slice(0, -1)))}>Deshacer</button>
          <button type="button" onClick={() => setDrawn([])}>Borrar ruta</button>
          {canSuggestRoutes && <button type="button" onClick={suggest}>Sugerir ruta</button>}
        </div>
        <label>Zona (para que te ubiquen)<input value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Ej. Rumbo a la plaza del centro" maxLength={80} /></label>
        <div className="row">
          <label>Hora<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
          <label>Lugares<input type="number" min={1} max={8} value={seats} onChange={(e) => setSeats(+e.target.value)} /></label>
          <label>Espero hasta (min)<input type="number" min={0} max={120} value={maxWait} onChange={(e) => setMaxWait(+e.target.value)} /></label>
        </div>
        <fieldset className="row">
          <legend>Días</legend>
          {DAY_LABELS.map((l, i) => (
            <label key={l} className="inline"><input type="checkbox" checked={days.includes(i + 1)} onChange={() => toggleDay(i + 1)} /> {l}</label>
          ))}
        </fieldset>
        <button className="primary" type="submit">Publicar ruta</button>
        {msg && <p>{msg}</p>}
      </form>

      <h2>Mis rutas</h2>
      {routes.length === 0 ? <p className="hint">Aún no publicas rutas.</p> : (
        <ul className="list">
          {routes.map((r) => (
            <li key={r.id}>
              <span>
                <strong>{directionLabel[r.direction]}</strong> · {waitWindow(r.depart_time, r.max_wait_min)} · {formatDays(r.days)} · {r.seats} lugares
                {r.zone_label && <> · {r.zone_label}</>} {!r.active && <em>(pausada)</em>}
              </span>
              <span>
                <button onClick={() => setRouteActive(r.id, !r.active).then(load)}>{r.active ? 'Pausar' : 'Activar'}</button>
                <button className="danger" onClick={() => confirm('¿Borrar esta ruta?') && deleteRoute(r.id).then(load)}>Borrar</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
