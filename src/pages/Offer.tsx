import { useEffect, useState, type FormEvent } from 'react';
import MapView, { type MapMarker } from '../components/MapView';
import { createRoute, deleteRoute, myRoutes, setRouteActive } from '../lib/api';
import { DAY_LABELS, directionLabel, formatDays, formatDistance, routeWithSite, waitWindow } from '../lib/format';
import { lineLength } from '../lib/geo';
import { routing } from '../lib/routing';
import { useSession } from '../lib/session';
import type { Direction, LngLat, MeetingPoint, MyRoute } from '../lib/types';
import { useBusy } from '../lib/useBusy';

const MAX_ROUTES = 5;
const MAX_MEETING = 5;

/** Qué hace un toque en el mapa. */
type Pick = 'dest' | 'via' | 'meet' | 'draw';

export default function Offer() {
  const { current } = useSession();
  const site: LngLat = [current!.lng, current!.lat];
  const [direction, setDirection] = useState<Direction>('from_work');
  const [time, setTime] = useState('18:00');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [seats, setSeats] = useState(2);
  const [maxWait, setMaxWait] = useState(10);
  const [zone, setZone] = useState('');
  const [pick, setPick] = useState<Pick>(routing ? 'dest' : 'draw');
  const [manual, setManual] = useState(!routing);
  const [dest, setDest] = useState<LngLat | null>(null);
  const [via, setVia] = useState<LngLat[]>([]);
  const [generated, setGenerated] = useState<LngLat[]>([]);
  const [drawn, setDrawn] = useState<LngLat[]>([]);
  const [meeting, setMeeting] = useState<MeetingPoint[]>([]);
  const [routes, setRoutes] = useState<MyRoute[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const { busy: saving, run } = useBusy();

  const load = () => myRoutes(current!.id).then(setRoutes).catch((e) => setMsg(e.message));
  useEffect(() => { void load(); }, [current!.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const path = manual ? routeWithSite(site, drawn, direction) : generated;

  // Genera la ruta en coche: sitio → pasos → destino (o al revés si va al trabajo).
  useEffect(() => {
    if (!routing || !dest || manual) return;
    const points = direction === 'from_work' ? [site, ...via, dest] : [dest, ...via, site];
    let alive = true;
    setBusy(true);
    routing.route(points, 'car')
      .then((line) => alive && setGenerated(line))
      .catch((e) => alive && setMsg(`${(e as Error).message}. Puedes dibujarla a mano.`))
      .finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [dest, via, direction, manual]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPick = (p: LngLat) => {
    setMsg('');
    if (pick === 'meet') {
      if (meeting.length >= MAX_MEETING) return setMsg(`Máximo ${MAX_MEETING} puntos de encuentro.`);
      const label = prompt('Nombre del punto (ej. Puerta del edificio, Salida norte)')?.trim();
      if (label) setMeeting((m) => [...m, { label: label.slice(0, 40), lng: +p[0].toFixed(5), lat: +p[1].toFixed(5) }]);
    } else if (manual) {
      setDrawn((d) => (direction === 'to_work' ? [p, ...d] : [...d, p]));
    } else if (!dest || pick === 'dest') {
      setDest(p);
      setPick('via');
    } else {
      setVia((v) => [...v, p]);
    }
  };

  const clear = () => {
    setDest(null);
    setVia([]);
    setGenerated([]);
    setDrawn([]);
    setPick(manual ? 'draw' : 'dest');
  };

  const switchManual = (m: boolean) => {
    setManual(m);
    setPick(m ? 'draw' : dest ? 'via' : 'dest');
    // Al pasar a mano se parte de la ruta generada para poder retocarla.
    if (m && generated.length > 1) setDrawn(direction === 'to_work' ? generated.slice(0, -1) : generated.slice(1));
  };

  const toggleDay = (d: number) => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (path.length < 2) return setMsg(manual ? 'Dibuja tu ruta tocando el mapa.' : 'Marca tu destino para generar la ruta.');
    if (days.length === 0) return setMsg('Elige al menos un día.');
    await run(async () => {
      try {
        await createRoute({
          workplaceId: current!.id, direction, departTime: time, days, seats,
          maxWaitMin: maxWait, zoneLabel: zone, meetingPoints: meeting, path,
        });
        clear();
        setMeeting([]);
        setMsg('Ruta guardada.');
        void load();
      } catch (err) {
        setMsg((err as Error).message);
      }
    });
  };

  const markers: MapMarker[] = [
    { at: site, label: 'Trabajo', color: '#1d4ed8' },
    ...(dest && !manual ? [{ at: dest, label: 'Tu destino (zona)', color: '#b45309' }] : []),
    ...(manual ? [] : via.map((v, i) => ({ at: v, label: `Paso por ${i + 1}`, color: '#6b7280' }))),
    ...meeting.map((m) => ({ at: [m.lng, m.lat] as LngLat, label: m.label, color: '#7c3aed' })),
  ];

  const routeMode = manual ? 'draw' : dest ? 'via' : 'dest';

  return (
    <main className="page">
      <h1>Ofrecer ride</h1>
      <form onSubmit={submit} className="card">
        <div className="row">
          {(['from_work', 'to_work'] as Direction[]).map((d) => (
            <label key={d} className="inline">
              <input type="radio" checked={direction === d} onChange={() => { setDirection(d); setDrawn([]); }} /> {directionLabel[d]}
            </label>
          ))}
        </div>
        <p>
          {manual
            ? <>Toca el mapa para dibujar tu camino {direction === 'from_work' ? 'desde' : 'hacia'} el trabajo. Termina en una zona, no en tu casa.</>
            : <>Toca la zona {direction === 'from_work' ? 'a donde vas' : 'de donde sales'} (no tu casa) y la ruta se genera sola.
              Si tomas otro camino, toca el mapa para agregar puntos de "paso por".</>}
        </p>
        <div className="row">
          <button type="button" className={pick !== 'meet' ? 'primary' : ''} onClick={() => setPick(routeMode)}>
            {manual ? 'Dibujar ruta' : dest ? 'Agregar paso por' : 'Marcar destino'}
          </button>
          <button type="button" className={pick === 'meet' ? 'primary' : ''} onClick={() => setPick('meet')}>Punto de encuentro</button>
          {routing && (
            <button type="button" onClick={() => switchManual(!manual)}>{manual ? 'Generar automática' : 'Editar a mano'}</button>
          )}
        </div>
        <MapView center={site} markers={markers} lines={path.length > 1 ? [{ points: path }] : []} onPick={onPick} />
        <div className="row">
          {manual && <button type="button" onClick={() => setDrawn((d) => (direction === 'to_work' ? d.slice(1) : d.slice(0, -1)))}>Deshacer</button>}
          {!manual && via.length > 0 && <button type="button" onClick={() => setVia((v) => v.slice(0, -1))}>Quitar último paso</button>}
          <button type="button" onClick={clear}>Borrar ruta</button>
          {busy && <span className="hint">Generando ruta…</span>}
          {path.length > 1 && <span className="hint">{formatDistance(lineLength(path))}</span>}
        </div>

        {meeting.length > 0 && (
          <ul className="list">
            {meeting.map((m, i) => (
              <li key={i}>{m.label}
                <button type="button" onClick={() => setMeeting((ms) => ms.filter((_, j) => j !== i))}>Quitar</button>
              </li>
            ))}
          </ul>
        )}
        <p className="hint">Puntos de encuentro: dónde recoges a la gente (ej. "Puerta del edificio", "Salida norte"). Hasta {MAX_MEETING}.</p>

        <label>Zona (para que te ubiquen)<input value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Ej. Rumbo a la plaza del centro" maxLength={80} /></label>
        <div className="row">
          <label>Hora de salida<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
          <label>Lugares para pasajeros<input type="number" min={1} max={8} value={seats} onChange={(e) => setSeats(+e.target.value)} /></label>
          <label>Espero hasta (min)<input type="number" min={0} max={120} value={maxWait} onChange={(e) => setMaxWait(+e.target.value)} /></label>
        </div>
        <fieldset className="row">
          <legend>Días</legend>
          {DAY_LABELS.map((l, i) => (
            <label key={l} className="inline"><input type="checkbox" checked={days.includes(i + 1)} onChange={() => toggleDay(i + 1)} /> {l}</label>
          ))}
        </fieldset>
        <button className="primary" type="submit" disabled={saving || routes.length >= MAX_ROUTES}>{saving ? 'Guardando…' : 'Guardar ruta'}</button>
        {routes.length >= MAX_ROUTES && <p className="hint">Ya tienes {MAX_ROUTES} rutas guardadas. Borra una para agregar otra.</p>}
        {msg && <p>{msg}</p>}
      </form>

      <h2>Mis rutas ({routes.length}/{MAX_ROUTES})</h2>
      {routes.length === 0 ? <p className="hint">Aún no guardas rutas.</p> : (
        <ul className="list">
          {routes.map((r) => (
            <li key={r.id}>
              <span>
                <strong>{directionLabel[r.direction]}</strong> · {waitWindow(r.depart_time, r.max_wait_min)} · {formatDays(r.days)} · {r.seats} lugares
                {r.zone_label && <> · {r.zone_label}</>}
                {r.meeting_points.length > 0 && <> · Encuentro: {r.meeting_points.map((m) => m.label).join(', ')}</>}
                {!r.active && <em> (pausada)</em>}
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
