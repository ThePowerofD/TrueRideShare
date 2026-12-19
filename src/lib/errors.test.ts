import { STALE_SESSION_MESSAGE, isStaleSession, setStaleSessionHandler, toAppError } from './errors';

describe('sesión de una cuenta que ya no existe', () => {
  it('reconoce el error de la base de datos y el de llave foránea hacia la cuenta', () => {
    expect(isStaleSession({ code: '28000', message: 'Tu sesión ya no es válida' })).toBe(true);
    expect(isStaleSession({
      code: '23503',
      message: 'insert or update on table "workplaces" violates foreign key constraint "workplaces_created_by_fkey"',
    })).toBe(true);
    expect(isStaleSession({ code: '23503', message: 'violates foreign key constraint "ride_requests_route_id_fkey"' })).toBe(false);
    expect(isStaleSession({ code: '22023', message: 'Ya no hay lugares' })).toBe(false);
  });

  it('cambia el mensaje crudo por uno claro y avisa a la sesión', () => {
    const handler = vi.fn();
    setStaleSessionHandler(handler);
    const e = toAppError({ code: '23503', message: 'violates foreign key constraint "workplaces_created_by_fkey"' });
    expect(e.message).toBe(STALE_SESSION_MESSAGE);
    expect(handler).toHaveBeenCalledOnce();
    expect(toAppError({ code: '22023', message: 'Ya no hay lugares' }).message).toBe('Ya no hay lugares');
    expect(handler).toHaveBeenCalledOnce();
    setStaleSessionHandler(null);
  });
});
