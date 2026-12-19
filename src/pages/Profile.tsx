import { useEffect, useState, type FormEvent } from 'react';
import { deleteMyAccount, getMyWhatsapp, getProfile, saveMyWhatsapp, saveProfile } from '../lib/api';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/session';
import { useBusy } from '../lib/useBusy';

export default function Profile() {
  const { session } = useSession();
  const uid = session!.user.id;
  const [name, setName] = useState('');
  const [shift, setShift] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const { busy, run } = useBusy();
  const [msg, setMsg] = useState('');

  useEffect(() => {
    getProfile(uid)
      .then((p) => { setName(p?.display_name ?? ''); setShift(p?.usual_shift ?? ''); })
      .catch((e: Error) => setMsg(e.message));
    getMyWhatsapp(uid).then(setWhatsapp).catch((e: Error) => setMsg(e.message));
  }, [uid]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      try {
        await saveProfile(uid, name, shift);
        await saveMyWhatsapp(uid, whatsapp);
        setMsg('Guardado.');
      } catch (err) {
        setMsg((err as Error).message);
      }
    });
  };

  const remove = async () => {
    if (!confirm('Se borran tu cuenta, tus rutas y tus solicitudes. No se puede deshacer. ¿Seguir?')) return;
    await run(async () => {
      await deleteMyAccount();
      await supabase.auth.signOut();
    });
  };

  return (
    <main className="page narrow">
      <h1>Mi perfil</h1>
      <form onSubmit={save} className="card">
        <label>Nombre<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required /></label>
        <label>Turno habitual<input value={shift} onChange={(e) => setShift(e.target.value)} placeholder="Ej. 2 pm a 11 pm" maxLength={60} /></label>
        <label>WhatsApp
          <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+52 33 1234 5678" inputMode="tel" />
        </label>
        <p className="hint">Tu WhatsApp solo lo ve alguien con quien tengas un ride aceptado.</p>
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        {msg && <p>{msg}</p>}
      </form>
      <div className="card">
        <button onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
        <button className="danger" onClick={remove} disabled={busy}>Borrar mi cuenta</button>
      </div>
    </main>
  );
}
