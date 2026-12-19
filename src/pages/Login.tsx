import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Solo en `npm run dev`: entrar con correo y contraseña a las cuentas de prueba (npm run seed:test).
 * En el build de producción este bloque no existe.
 */
function DevPasswordLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setError(error ? error.message : '');
  };
  return (
    <form onSubmit={submit} className="card">
      <h3>Entrar con contraseña (solo pruebas)</h3>
      <label>Correo<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="conductor1@example.com" /></label>
      <label>Contraseña<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button type="submit">Entrar</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

export default function Login({ notice = '' }: { notice?: string }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const google = () =>
    supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });

  const magicLink = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const { error } = await supabase.auth.signInWithOtp({
      email, options: { emailRedirectTo: window.location.origin },
    });
    if (error) setError(error.message);
    else setSent(true);
  };

  return (
    <main className="page narrow">
      <h1>True Ride Share</h1>
      {notice && <p className="notice" role="alert">{notice}</p>}
      <p>Comparte ride con tus compañeros de trabajo. Sin contraseñas: entra con Google o con un enlace a tu correo.</p>
      <button className="primary" onClick={google}>Entrar con Google</button>
      <hr />
      {sent ? (
        <p>Te mandamos un enlace a <strong>{email}</strong>. Ábrelo en este mismo dispositivo.</p>
      ) : (
        <form onSubmit={magicLink}>
          <label>
            Correo
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit">Mandarme un enlace</button>
          {error && <p className="error">{error}</p>}
        </form>
      )}
      {import.meta.env.DEV && <DevPasswordLogin />}
    </main>
  );
}
