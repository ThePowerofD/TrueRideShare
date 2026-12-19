import { useEffect, useState, type FormEvent } from 'react';
import MapView, { type MapMarker } from '../components/MapView';
import { matchRoutes, requestRide } from '../lib/api';
import {
  directionLabel, formatDistance, isoWeekday, matchKindLabel, sameWeekdayDates, todayLocal, waitWindow, DAY_LABELS,
} from '../lib/format';
import { routing, type TravelMode } from '../lib/routing';
import { useSession } from '../lib/session';
import { savedPlaces } from '../lib/storage';
import type { Direction, LngLat, RouteMatch } from '../lib/types';
import { useBusy } from '../lib/useBusy';

export default function Search() {
  const { current } = useSession();
  const site: LngLat = [current!.lng, current!.lat];
  const [direction, setDirection] = useState<Direction>('from_work');
  const [date, setDate] = useState(todayLocal());
  const [time, setTime] = useState('18:00');
  const [margin, setMargin] = useState(15);
  const [walk, setWalk] = useState(1000);
  const [mode, setMode] = useState<TravelMode>('car');
  const [point, setPoint] = useState<LngLat | null>(null);
  const [myPath, setMyPath] = useState<LngLat[]>([]);
  const [places, setPlaces] = useState(() => savedPlaces.values());
  const [results, setResults] = useState<RouteMatch[] | null>(null);
  const [picked, setPicked] = useState<RouteMatch | null>(null);
  const [dropoff, setDropoff] = useState<LngLat | null>(null);
  const [meetingLabel, setMeetingLabel] = useState('');
  const [note, setNote] = useState('');
  const [dates, setDates] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const { busy: asking, run } = useBusy();

  const fromWork = direction === 'from_work';
  const dropWord = fromWork ? 'Te bajas en' : 'Te recoge en';

  // Tu ruta del sitio a tu destino (o al revés). Se guarda en el navegador para no pedirla otra vez.
  useEffect(() => {
    setMyPath([]);
    if (!routing || !point) return;
    let alive = true;
    routing.route(fromWork ? [site, point] : [point, site], mode)
      .then((line) => alive && setMyPath(line))
      .catch(() => alive && setMyPath([]));
    return () => { alive = false; };
  }, [point, mode, direction]); // eslint-disable-line react-hooks/exhaustive-deps

  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    setMsg('');
    setPicked(null);
    if (!point) return setMsg(`Toca el mapa para marcar a dónde ${fromWork ? 'vas' : 'estás'}.`);
    try {
      setResults(await matchRoutes({
        workplaceId: current!.id, direction, date, time, marginMin: margin, point, maxWalkM: walk,
        riderPath: myPath.length > 1 ? myPath : undefined,
      }));
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const savePlace = () => {
    if (!point) return;
    const label = prompt('Nombre para este destino (ej. Casa de mi mamá, Parada de la avenida)')?.trim();
    if (!label) return;
    savedPlaces.set(label, { label: label.slice(0, 40), at: point });
    setPlaces(savedPlaces.values());
  };

  const choose = (r: RouteMatch) => {
    setPicked(r);
    setDropoff([r.dropoff_lng, r.dropoff_lat]);
    setMeetingLabel(r.meeting_points[0]?.label ?? '');
    setDates([date]);
    setMsg('');
  };

  const ask = async () => {
    if (!picked || !point) return;
    await run(async () => {
      try {
        await requestRide({
          routeId: picked.route_id, dates, destination: point, zoneLabel: '',
          dropoff, meetingLabel: meetingLabel || null, message: note,
        });
        setMsg(`Listo, pediste lugar con ${picked.driver_name} para ${dates.length} fecha(s). Te avisamos en Solicitudes.`);
        setPicked(null);
        setNote('');
      } catch (err) {
        setMsg((err as Error).message);
      }
    });
  };

  const candidates = sameWeekdayDates(date, 4);
  const markers: MapMarker[] = [
    { at: site, label: 'Trabajo', color: '#1d4ed8' },
    ...(point ? [{ at: point, label: 'Tu destino', color: '#b45309' }] : []),
    ...(picked
      ? [
          ...(dropoff ? [{ at: dropoff, label: dropWord, color: '#dc2626' }] : []),
          ...picked.meeting_points.map((m) => ({ at: [m.lng, m.lat] as LngLat, label: m.label, color: '#7c3aed' })),
        ]
      : (results ?? []).map((r) => ({
          at: [r.dropoff_lng, r.dropoff_lat] as LngLat, label: `${r.driver_name}: ${dropWord.toLowerCase()} aquí`,
        }))),
  ];

  return (
    <main className="page">
      <h1>Buscar ride</h1>
      <form onSubmit={search} className="card">
        <div className="row">
          {(['from_work', 'to_work'] as Direction[]).map((d) => (
            <label key={d} className="inline">
              <input type="radio" checked={direction === d} onChange={() => setDirection(d)} /> {directionLabel[d]}
            </label>
          ))}
        </div>
        <p>Toca el mapa en la zona a donde {fromWork ? 'vas' : 'estás'}. No hace falta que sea tu casa.
          {routing && ' La app arma tu ruta y la compara con la de cada conductor para ver dónde te bajas.'}</p>
        {places.length > 0 && (
          <div className="row">
            {places.map((p) => (
              <button type="button" key={p.label} onClick={() => setPoint(p.at)}>{p.label}</button>
            ))}
          </div>
        )}
        <MapView
          center={site}
          markers={markers}
          lines={myPath.length > 1 ? [{ points: myPath, color: '#b45309' }] : []}
          onPick={(p) => (picked ? setDropoff(p) : setPoint(p))}
        />
        <div className="row">
          {point && !picked && <button type="button" onClick={savePlace}>Guardar destino</button>}
          {routing && (
            <label>Tu camino
              <select value={mode} onChange={(e) => setMode(e.target.value as TravelMode)}>
                <option value="car">En coche o camión</option>
                <option value="walk">Caminando</option>
              </select>
            </label>
          )}
        </div>
        <div className="row">
          <label>Fecha<input type="date" value={date} min={todayLocal()} onChange={(e) => setDate(e.target.value)} required /></label>
          <label>Hora<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
          <label>Margen
            <select value={margin} onChange={(e) => setMargin(+e.target.value)}>
              {[15, 30, 60].map((m) => <option key={m} value={m}>± {m} min</option>)}
            </select>
          </label>
          <label>Camino hasta
            <select value={walk} onChange={(e) => setWalk(+e.target.value)}>
              {[500, 1000, 2000, 3000].map((m) => <option key={m} value={m}>{formatDistance(m)}</option>)}
            </select>
          </label>
        </div>
        <button className="primary" type="submit">Buscar</button>
        {msg && <p>{msg}</p>}
      </form>

      {results && !picked && (
        results.length === 0 ? <p className="hint">Nadie pasa por ahí a esa hora. Prueba con más margen o más distancia a pie.</p> : (
          <ul className="list">
            {results.map((r) => (
              <li key={r.route_id}>
                <span>
                  <span className={`badge ${r.match_kind}`}>{matchKindLabel[r.match_kind]}</span>{' '}
                  <strong>{r.driver_name}</strong> · {waitWindow(r.depart_time, r.max_wait_min)} · {r.seats_left} lugar(es)
                  <br />
                  {r.shared_m > 0 && <>Van juntos {formatDistance(r.shared_m)} · </>}
                  te quedan {formatDistance(r.remaining_m)}{r.zone_label && <> · {r.zone_label}</>}
                </span>
                <button onClick={() => choose(r)}>Pedir lugar</button>
              </li>
            ))}
          </ul>
        )
      )}

      {picked && (
        <div className="card">
          <h3>Pedir lugar con {picked.driver_name}</h3>
          <p>{dropWord}: el punto rojo del mapa. Si te conviene otro (ej. una parada de camión), toca el mapa para moverlo.
            El conductor lo ve antes de aceptar.</p>
          {picked.meeting_points.length > 0 && (
            <label>Punto de encuentro
              <select value={meetingLabel} onChange={(e) => setMeetingLabel(e.target.value)}>
                {picked.meeting_points.map((m) => <option key={m.label} value={m.label}>{m.label}</option>)}
              </select>
            </label>
          )}
          <p>Puedes pedir varios {DAY_LABELS[isoWeekday(date) - 1]}. Cada fecha se acepta aparte.</p>
          {candidates.map((d) => (
            <label key={d} className="inline">
              <input type="checkbox" checked={dates.includes(d)}
                onChange={() => setDates((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))} /> {d}
            </label>
          ))}
          <label>Mensaje corto (opcional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} rows={2}
              placeholder="Ej. Me bajo en la parada de la avenida, llevo mochila" />
          </label>
          <div className="row">
            <button className="primary" disabled={asking || dates.length === 0} onClick={ask}>{asking ? 'Enviando…' : 'Pedir'}</button>
            <button onClick={() => setPicked(null)}>Volver</button>
          </div>
        </div>
      )}
    </main>
  );
}
