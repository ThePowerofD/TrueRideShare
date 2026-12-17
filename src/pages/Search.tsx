import { useState, type FormEvent } from 'react';
import MapView from '../components/MapView';
import { matchRoutes, requestRide } from '../lib/api';
import {
  directionLabel, formatDistance, isoWeekday, matchKindLabel, sameWeekdayDates, todayLocal, waitWindow, DAY_LABELS,
} from '../lib/format';
import { useSession } from '../lib/session';
import type { Direction, LngLat, RouteMatch } from '../lib/types';

export default function Search() {
  const { current } = useSession();
  const site: LngLat = [current!.lng, current!.lat];
  const [direction, setDirection] = useState<Direction>('from_work');
  const [date, setDate] = useState(todayLocal());
  const [time, setTime] = useState('18:00');
  const [margin, setMargin] = useState(15);
  const [walk, setWalk] = useState(1000);
  const [point, setPoint] = useState<LngLat | null>(null);
  const [zone, setZone] = useState('');
  const [results, setResults] = useState<RouteMatch[] | null>(null);
  const [picked, setPicked] = useState<RouteMatch | null>(null);
  const [dates, setDates] = useState<string[]>([]);
  const [msg, setMsg] = useState('');

  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    setMsg('');
    setPicked(null);
    if (!point) return setMsg('Toca el mapa para marcar a dónde vas (o de dónde sales).');
    try {
      setResults(await matchRoutes({
        workplaceId: current!.id, direction, date, time, marginMin: margin, point, maxWalkM: walk,
      }));
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const choose = (r: RouteMatch) => {
    setPicked(r);
    setDates([date]);
  };

  const ask = async () => {
    if (!picked || !point) return;
    try {
      await requestRide(picked.route_id, dates, point, zone);
      setMsg(`Listo, pediste lugar con ${picked.driver_name} para ${dates.length} fecha(s). Te avisamos en Solicitudes.`);
      setPicked(null);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const candidates = sameWeekdayDates(date, 4);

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
        <p>Toca el mapa en la zona a donde {direction === 'from_work' ? 'vas' : 'estás'}. No hace falta que sea tu casa.</p>
        <MapView
          center={site}
          markers={[
            { at: site, label: 'Trabajo', color: '#1d4ed8' },
            ...(point ? [{ at: point, label: 'Tu zona', color: '#b45309' }] : []),
            ...(results ?? []).map((r) => ({ at: [r.closest_lng, r.closest_lat] as LngLat, label: `${r.driver_name}: ${matchKindLabel[r.match_kind]}` })),
          ]}
          onPick={setPoint}
        />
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

      {results && (
        results.length === 0 ? <p className="hint">Nadie pasa por ahí a esa hora. Prueba con más margen o más distancia a pie.</p> : (
          <ul className="list">
            {results.map((r) => (
              <li key={r.route_id}>
                <span>
                  <span className={`badge ${r.match_kind}`}>{matchKindLabel[r.match_kind]}</span>{' '}
                  <strong>{r.driver_name}</strong> · {waitWindow(r.depart_time, r.max_wait_min)} · a {formatDistance(r.distance_m)}
                  · {r.seats_left} lugar(es){r.zone_label && <> · {r.zone_label}</>}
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
          <p>Puedes pedir varios {DAY_LABELS[isoWeekday(date) - 1]}. Cada fecha se acepta aparte.</p>
          {candidates.map((d) => (
            <label key={d} className="inline">
              <input type="checkbox" checked={dates.includes(d)}
                onChange={() => setDates((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]))} /> {d}
            </label>
          ))}
          <label>Zona donde te deja o te recoge (opcional)
            <input value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Ej. Por la plaza" maxLength={80} />
          </label>
          <button className="primary" disabled={dates.length === 0} onClick={ask}>Pedir</button>
        </div>
      )}
    </main>
  );
}
