import { useEffect, useState, type FormEvent } from 'react';
import MapView from '../components/MapView';
import {
  createWorkplace, deleteWorkplace, joinWorkplace, workplaceDeletePreview, memberFeedback, memberFeedbackSummary, pendingMembers, regenerateCode, reviewMember, suspendMember,
} from '../lib/api';
import { useSession } from '../lib/session';
import type { AccessMode, LngLat, MemberFeedback, Workplace } from '../lib/types';
import { useBusy } from '../lib/useBusy';

const DEFAULT_CENTER: LngLat = [-99.1332, 19.4326];

function JoinForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const { busy, run } = useBusy();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
    try {
      const status = await joinWorkplace(code);
      setMsg(status === 'approved' ? 'Ya estás dentro.' : 'Listo. Falta que el administrador te apruebe.');
      setCode('');
      onDone();
    } catch (err) {
      setMsg((err as Error).message);
    }
    });
  };
  return (
    <form onSubmit={submit} className="card">
      <h2>Unirme con un código</h2>
      <label>Código del lugar
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} required />
      </label>
      <button type="submit" disabled={busy}>{busy ? 'Uniendo…' : 'Unirme'}</button>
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
  const { busy, run } = useBusy();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!point) return setError('Marca en el mapa dónde está el lugar (aproximado).');
    void run(async () => {
      try {
        await createWorkplace(name, point, mode, mode === 'email_domain' ? domain : null);
        onDone();
      } catch (err) {
        setError((err as Error).message);
      }
    });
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
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

/** Calificaciones privadas y reportes. Solo el administrador las ve; puede suspender a alguien. */
function MembersPanel({ wp }: { wp: Workplace }) {
  const [rows, setRows] = useState<MemberFeedback[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [comments, setComments] = useState<{ rating: number; comment: string | null; created_at: string }[]>([]);
  const [error, setError] = useState('');
  const load = () => memberFeedbackSummary(wp.id).then(setRows).catch((e) => setError(e.message));
  useEffect(() => { void load(); }, [wp.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (userId: string) => {
    if (open === userId) return setOpen(null);
    setComments(await memberFeedback(wp.id, userId));
    setOpen(userId);
  };
  const suspend = async (m: MemberFeedback) => {
    const text = m.suspended ? `¿Reactivar a ${m.display_name}?` : `¿Suspender a ${m.display_name}? Sus rutas dejan de verse y no podrá buscar ni pedir.`;
    if (!confirm(text)) return;
    await suspendMember(wp.id, m.user_id, !m.suspended).catch((e) => setError(e.message));
    void load();
  };

  return (
    <>
      <h4>Miembros y calificaciones</h4>
      {error && <p className="error">{error}</p>}
      <ul className="list">
        {rows.map((m) => (
          <li key={m.user_id}>
            <span>
              {m.display_name || 'Sin nombre'} {m.suspended && <em>(suspendido)</em>}
              <br />
              {m.ratings > 0 ? <>{Number(m.avg_rating).toFixed(1)} ★ de {m.ratings}</> : 'Sin calificaciones'}
              {m.low_ratings > 0 && <> · {m.low_ratings} baja(s)</>}
              {m.reports > 0 && <> · {m.reports} reporte(s)</>}
              {open === m.user_id && (
                <ul>
                  {comments.length === 0 ? <li>Sin comentarios</li> : comments.map((c, i) => (
                    <li key={i}>{'★'.repeat(c.rating)} {c.comment ?? ''}</li>
                  ))}
                </ul>
              )}
            </span>
            <span>
              {m.ratings > 0 && <button onClick={() => toggle(m.user_id)}>{open === m.user_id ? 'Ocultar' : 'Comentarios'}</button>}
              {m.role !== 'admin' && (
                <button className={m.suspended ? '' : 'danger'} onClick={() => suspend(m)}>{m.suspended ? 'Reactivar' : 'Suspender'}</button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Borrar el lugar: hay que escribir su nombre; se muestra antes lo que se pierde. */
export function DeleteWorkplace({ wp, onDeleted }: { wp: Workplace; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [preview, setPreview] = useState<{ members: number; routes: number; open_requests: number } | null>(null);
  const [error, setError] = useState('');
  const { busy, run } = useBusy();
  const matches = typed.trim().toLowerCase() === wp.name.trim().toLowerCase();

  const start = async () => {
    setError('');
    setTyped('');
    setOpen(true);
    try {
      setPreview(await workplaceDeletePreview(wp.id));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const remove = () => run(async () => {
    try {
      await deleteWorkplace(wp.id, typed);
      setOpen(false);
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
    }
  });

  if (!open) return <button className="danger" onClick={start}>Borrar este lugar…</button>;
  return (
    <div className="card danger-zone">
      <h4>Borrar "{wp.name}"</h4>
      <p>Esto no se puede deshacer. Se borra el lugar y, con él,
        {preview ? <> sus {preview.members} miembro(s), {preview.routes} ruta(s) y {preview.open_requests} ride(s) por venir</> : ' sus miembros, rutas y solicitudes'}.
        Las cuentas de las personas no se borran.</p>
      <label>Escribe <strong>{wp.name}</strong> para confirmar
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </label>
      <div className="row">
        <button className="danger" disabled={!matches || busy} onClick={remove}>{busy ? 'Borrando…' : 'Borrar para siempre'}</button>
        <button onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function AdminPanel({ wp, onChange }: { wp: Workplace; onChange: () => void }) {
  const [pending, setPending] = useState<{ user_id: string; display_name: string }[]>([]);
  const load = () => pendingMembers(wp.id).then(setPending).catch(console.error);
  useEffect(() => { void load(); }, [wp.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const review = async (userId: string, approve: boolean) => {
    await reviewMember(wp.id, userId, approve);
    void load();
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
      <MembersPanel wp={wp} />
      <h4>Zona de peligro</h4>
      <DeleteWorkplace wp={wp} onDeleted={onChange} />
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
              <span>{w.name} {w.status === 'pending' && <em>(esperando aprobación)</em>}{w.suspended && <em>(suspendido por el administrador)</em>}</span>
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
