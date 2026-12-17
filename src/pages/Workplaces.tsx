import { useEffect, useState, type FormEvent } from 'react';
import MapView from '../components/MapView';
import { createWorkplace, joinWorkplace, pendingMembers, regenerateCode, reviewMember } from '../lib/api';
import { useSession } from '../lib/session';
import type { AccessMode, LngLat, Workplace } from '../lib/types';

const DEFAULT_CENTER: LngLat = [-99.1332, 19.4326];

function JoinForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const status = await joinWorkplace(code);
      setMsg(status === 'approved' ? 'Ya estás dentro.' : 'Listo. Falta que el administrador te apruebe.');
      setCode('');
      onDone();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  return (
    <form onSubmit={submit} className="card">
      <h2>Unirme con un código</h2>
      <label>Código del lugar
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} required />
      </label>
      <button type="submit">Unirme</button>
      {msg && <p>{msg}</p>}
    </form>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [point, setPoint] = useState<LngLat | null>(null);
  const [mode, setMode] = useState<AccessMode>('code_approval');
  const [domain, setDomain] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!point) return setError('Marca en el mapa dónde está el lugar (aproximado).');
    try {
      await createWorkplace(name, point, mode, mode === 'email_domain' ? domain : null);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <form onSubmit={submit} className="card">
      <h2>Crear un lugar de trabajo</h2>
      <p className="hint">No uses el nombre de la empresa si no quieres; basta un nombre que reconozcan tus compañeros.</p>
      <label>Nombre<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} /></label>
      <p>Toca el mapa para marcar el lugar (se guarda redondeado).</p>
      <MapView center={point ?? DEFAULT_CENTER} markers={point ? [{ at: point, label: 'Lugar' }] : []} onPick={setPoint} />
      <fieldset>
        <legend>¿Cómo se entra?</legend>
        <label className="inline"><input type="radio" checked={mode === 'code_approval'} onChange={() => setMode('code_approval')} />
          Con código y tu aprobación</label>
        <label className="inline"><input type="radio" checked={mode === 'email_domain'} onChange={() => setMode('email_domain')} />
          Con código y correo de un dominio (entran directo)</label>
      </fieldset>
      {mode === 'email_domain' && (
        <label>Dominio permitido<input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="ejemplo.com" required /></label>
      )}
      <button className="primary" type="submit">Crear</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function AdminPanel({ wp, onChange }: { wp: Workplace; onChange: () => void }) {
  const [pending, setPending] = useState<{ user_id: string; display_name: string }[]>([]);
  const load = () => pendingMembers(wp.id).then(setPending).catch(console.error);
  useEffect(() => { load(); }, [wp.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const review = async (userId: string, approve: boolean) => {
    await reviewMember(wp.id, userId, approve);
    load();
  };
  const regen = async () => {
    if (confirm('El código actual dejará de servir. ¿Generar uno nuevo?')) {
      await regenerateCode(wp.id);
      onChange();
    }
  };
  return (
    <div className="card">
      <h3>Administrar {wp.name}</h3>
      <p>Código para invitar: <strong className="code">{wp.join_code}</strong>{' '}
        <button onClick={regen}>Cambiar código</button></p>
      {pending.length === 0 ? <p className="hint">Nadie esperando aprobación.</p> : (
        <ul className="list">
          {pending.map((p) => (
            <li key={p.user_id}>
              {p.display_name || 'Sin nombre'}
              <span>
                <button className="primary" onClick={() => review(p.user_id, true)}>Aprobar</button>
                <button onClick={() => review(p.user_id, false)}>Rechazar</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Workplaces() {
  const { workplaces, current, setCurrentId, reloadWorkplaces } = useSession();
  return (
    <main className="page">
      <h1>Lugares de trabajo</h1>
      {workplaces.length > 0 && (
        <ul className="list">
          {workplaces.map((w) => (
            <li key={w.id}>
              <span>{w.name} {w.status === 'pending' && <em>(esperando aprobación)</em>}</span>
              {w.status === 'approved' && (
                current?.id === w.id ? <strong>Actual</strong> : <button onClick={() => setCurrentId(w.id)}>Usar</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {current?.role === 'admin' && <AdminPanel wp={current} onChange={reloadWorkplaces} />}
      <JoinForm onDone={reloadWorkplaces} />
      <CreateForm onDone={reloadWorkplaces} />
    </main>
  );
}
