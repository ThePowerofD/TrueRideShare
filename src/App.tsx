import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { SessionProvider, useSession } from './lib/session';
import Login from './pages/Login';
import Offer from './pages/Offer';
import Profile from './pages/Profile';
import Requests from './pages/Requests';
import Search from './pages/Search';
import Setup from './pages/Setup';
import Workplaces from './pages/Workplaces';

function Shell() {
  const { session, loading, current, notice } = useSession();
  if (loading) return <main className="page"><p>Cargando…</p></main>;
  if (!session) return <Login notice={notice} />;

  return (
    <>
      <header className="topbar">
        <strong>True Ride Share</strong>
        {current && <span className="hint">{current.name}</span>}
      </header>
      <Routes>
        <Route path="/lugares" element={<Workplaces />} />
        <Route path="/perfil" element={<Profile />} />
        {current ? (
          <>
            <Route path="/buscar" element={<Search />} />
            <Route path="/ofrecer" element={<Offer />} />
            <Route path="/solicitudes" element={<Requests />} />
            <Route path="*" element={<Navigate to="/buscar" replace />} />
          </>
        ) : (
          <Route path="*" element={<Navigate to="/lugares" replace />} />
        )}
      </Routes>
      <nav className="tabs">
        {current && <>
          <NavLink to="/buscar">Buscar</NavLink>
          <NavLink to="/ofrecer">Ofrecer</NavLink>
          <NavLink to="/solicitudes">Solicitudes</NavLink>
        </>}
        <NavLink to="/lugares">Lugar</NavLink>
        <NavLink to="/perfil">Perfil</NavLink>
      </nav>
    </>
  );
}

export default function App() {
  if (!isConfigured) return <Setup />;
  return (
    <SessionProvider>
      <Shell />
    </SessionProvider>
  );
}
