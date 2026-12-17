import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export default function Login() {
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
    </main>
  );
}
