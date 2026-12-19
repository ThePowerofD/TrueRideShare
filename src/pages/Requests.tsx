import { useEffect, useState } from 'react';
import { cancelRequest, getContact, leaveFeedback, myRequests, reportUser, respondRequest } from '../lib/api';
import { directionLabel, statusLabel, todayLocal, waitWindow, whatsappLink } from '../lib/format';
import type { MyRequest } from '../lib/types';
import { useBusy } from '../lib/useBusy';

const osmLink = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

function FeedbackForm({ r, done }: { r: MyRequest; done: () => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useBusy();
  const send = () => run(() => leaveFeedback(r.id, rating, comment).then(done).catch((e) => setError(e.message)));
  return (
    <div className="feedback">
      <span>¿Cómo te fue? Solo lo ve el administrador.</span>
      <select value={rating} onChange={(e) => setRating(+e.target.value)} aria-label="Calificación">
        {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
      </select>
      <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} placeholder="Comentario (opcional)" />
      <button onClick={send} disabled={busy}>{busy ? 'Enviando…' : 'Enviar'}</button>
      {error && <span className="error"> {error}</span>}
    </div>
  );
}

function RequestItem({ r, reload }: { r: MyRequest; reload: () => void }) {
  const [noPhone, setNoPhone] = useState(false);
  const [error, setError] = useState('');
  const { busy, run } = useBusy();
  const act = (fn: () => Promise<unknown>) => run(() => fn().then(reload).catch((e) => setError(e.message)));

  // El número no se muestra: solo se abre la conversación de WhatsApp, y solo con el viaje aceptado.
  const openWhatsapp = async () => {
    const tab = window.open('', '_blank');
    try {
      const phone = await getContact(r.other_user_id);
      if (!phone) {
        tab?.close();
        return setNoPhone(true);
      }
      if (tab) tab.location.href = whatsappLink(phone);
      else window.location.href = whatsappLink(phone);
    } catch (e) {
      tab?.close();
      setError((e as Error).message);
    }
  };
  const report = async () => {
    const reason = prompt('¿Qué pasó? (lo ve el administrador del lugar)');
    if (reason === null) return;
    const block = confirm('¿También quieres bloquear a esta persona? Ya no se verán entre ustedes.');
    act(() => reportUser(r.workplace_id, r.other_user_id, reason, block));
  };

  const open = (r.status === 'pending' || r.status === 'accepted') && r.ride_date >= todayLocal();
  const canRate = !r.i_rated && (r.status === 'accepted' || r.status === 'completed') && r.ride_date <= todayLocal();
  return (
    <li>
      <span>
        <strong>{r.ride_date}</strong> · {directionLabel[r.direction]} · {waitWindow(r.depart_time, r.max_wait_min)}
        <br />
        {r.my_role === 'rider' ? 'Conductor' : 'Pasajero'}: {r.other_name || 'Sin nombre'}
        {r.rider_zone && <> · {r.rider_zone}</>} · <em>{statusLabel[r.status]}</em>
        {r.meeting_label && <><br />Encuentro: {r.meeting_label}</>}
        {r.dropoff_lat !== null && r.dropoff_lng !== null && <>
          <br />{r.direction === 'from_work' ? 'Se baja en' : 'Lo recoge en'}:{' '}
          <a href={osmLink(r.dropoff_lat, r.dropoff_lng)} target="_blank" rel="noreferrer">ver en mapa</a>
        </>}
        {r.message && <><br />“{r.message}”</>}
        {noPhone && <> · No registró WhatsApp</>}
        {error && <span className="error"> {error}</span>}
        {canRate && <FeedbackForm r={r} done={reload} />}
      </span>
      <span>
        {r.my_role === 'driver' && r.status === 'pending' && <>
          <button className="primary" disabled={busy} onClick={() => act(() => respondRequest(r.id, true))}>Aceptar</button>
          <button disabled={busy} onClick={() => act(() => respondRequest(r.id, false))}>Rechazar</button>
        </>}
        {r.status === 'accepted' && <button onClick={openWhatsapp}>Abrir WhatsApp</button>}
        {open && <button disabled={busy} onClick={() => confirm('¿Cancelar este ride?') && act(() => cancelRequest(r.id))}>Cancelar</button>}
        <button className="link" onClick={report}>Reportar</button>
      </span>
    </li>
  );
}

export default function Requests() {
  const [items, setItems] = useState<MyRequest[]>([]);
  const [error, setError] = useState('');
  const load = () => myRequests().then(setItems).catch((e) => setError(e.message));
  useEffect(() => { void load(); }, []);

  const driver = items.filter((r) => r.my_role === 'driver');
  const rider = items.filter((r) => r.my_role === 'rider');
  return (
    <main className="page">
      <h1>Solicitudes</h1>
      {error && <p className="error">{error}</p>}
      <h2>Me piden lugar</h2>
      {driver.length === 0 ? <p className="hint">Nada por ahora.</p> : (
        <ul className="list">{driver.map((r) => <RequestItem key={r.id} r={r} reload={load} />)}</ul>
      )}
      <h2>Pedí lugar</h2>
      {rider.length === 0 ? <p className="hint">Nada por ahora.</p> : (
        <ul className="list">{rider.map((r) => <RequestItem key={r.id} r={r} reload={load} />)}</ul>
      )}
    </main>
  );
}
