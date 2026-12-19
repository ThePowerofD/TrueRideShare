import { render, screen, waitFor } from '@testing-library/react';
import { SessionProvider, useSession } from './session';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn().mockResolvedValue({ error: null }),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
}));
const rpc = vi.hoisted(() => vi.fn().mockResolvedValue({ data: [], error: null }));

vi.mock('./supabase', () => ({ supabase: { auth, rpc }, isConfigured: true }));

function Probe() {
  const { session, loading, notice } = useSession();
  if (loading) return <p>cargando</p>;
  return <p>{session ? 'dentro' : `fuera: ${notice}`}</p>;
}

const fakeSession = { user: { id: 'u1' }, access_token: 't' };

describe('SessionProvider', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cierra la sesión guardada si la cuenta ya no existe', async () => {
    auth.getSession.mockResolvedValue({ data: { session: fakeSession } });
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 403, code: 'user_not_found', message: 'User not found' } });
    render(<SessionProvider><Probe /></SessionProvider>);
    await waitFor(() => expect(screen.getByText(/fuera: Tu sesión ya no es válida/)).toBeInTheDocument());
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('sin red conserva la sesión', async () => {
    auth.getSession.mockResolvedValue({ data: { session: fakeSession } });
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'Failed to fetch' } });
    render(<SessionProvider><Probe /></SessionProvider>);
    await waitFor(() => expect(screen.getByText('dentro')).toBeInTheDocument());
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('si la base de datos rechaza la sesión a medio uso, también la cierra', async () => {
    auth.getSession.mockResolvedValue({ data: { session: fakeSession } });
    auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    rpc.mockResolvedValueOnce({ data: null, error: { code: '28000', message: 'Tu sesión ya no es válida. Vuelve a entrar.' } });
    render(<SessionProvider><Probe /></SessionProvider>);
    await waitFor(() => expect(screen.getByText(/fuera: Tu sesión ya no es válida/)).toBeInTheDocument());
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
