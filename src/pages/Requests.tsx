import { useEffect, useState } from 'react';
import { cancelRequest, getContact, myRequests, reportUser, respondRequest } from '../lib/api';
import { directionLabel, statusLabel, waitWindow, whatsappLink } from '../lib/format';
import type { MyRequest } from '../lib/types';

function RequestItem({ r, reload }: { r: MyRequest; reload: () => void }) {
  const [phone, setPhone] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const act = (fn: () => Promise<unknown>) => fn().then(reload).catch((e) => setError(e.message));

  const showContact = async () => setPhone(await getContact(r.other_user_id));
  const report = async () => {
    const reason = prompt('¿Qué pasó? (lo ve el administrador del lugar)');
    if (reason === null) return;
    const block = confirm('¿También quieres bloquear a esta persona? Ya no se verán entre ustedes.');
    act(() => reportUser(r.workplace_id, r.other_user_id, reason, block));
  };

  const open = r.status === 'pending' || r.status === 'accepted';
  return (
    <li>
      <span>
        <strong>{r.ride_date}</strong> · {directionLabel[r.direction]} · {waitWindow(r.depart_time, r.max_wait_min)}
        <br />
        {r.my_role === 'rider' ? 'Conductor' : 'Pasajero'}: {r.other_name || 'Sin nombre'}
        {r.rider_zone && <> · {r.rider_zone}</>} · <em>{statusLabel[r.status]}</em>
        {phone && <> · <a href={whatsappLink(phone)} target="_blank" rel="noreferrer">WhatsApp</a></>}
        {phone === null && <> · Sin WhatsApp registrado</>}
        {error && <span className="error"> {error}</span>}
      </span>
      <span>
        {r.my_role === 'driver' && r.status === 'pending' && <>
          <button className="primary" onClick={() => act(() => respondRequest(r.id, true))}>Aceptar</button>
          <button onClick={() => act(() => respondRequest(r.id, false))}>Rechazar</button>
        </>}
        {r.status === 'accepted' && phone === undefined && <button onClick={showContact}>Ver WhatsApp</button>}
        {open && <button onClick={() => confirm('¿Cancelar este ride?') && act(() => cancelRequest(r.id))}>Cancelar</button>}
        <button className="link" onClick={report}>Reportar</button>
      </span>
    </li>
  );
}

export default function Requests() {
  const [items, setItems] = useState<MyRequest[]>([]);
  const [error, setError] = useState('');
  const load = () => myRequests().then(setItems).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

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
