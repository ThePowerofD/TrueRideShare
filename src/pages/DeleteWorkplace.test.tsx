import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DeleteWorkplace } from './Workplaces';
import type { Workplace } from '../lib/types';

const api = vi.hoisted(() => ({
  workplaceDeletePreview: vi.fn().mockResolvedValue({ members: 4, routes: 2, open_requests: 1 }),
  deleteWorkplace: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../lib/api', () => api);
vi.mock('../lib/session', () => ({ useSession: () => ({}) }));
vi.mock('../components/MapView', () => ({ default: () => null }));

const wp = { id: 'w1', name: 'Mova', role: 'admin' } as Workplace;

it('solo borra cuando escribes el nombre y muestra qué se pierde', async () => {
  const onDeleted = vi.fn();
  render(<DeleteWorkplace wp={wp} onDeleted={onDeleted} />);
  fireEvent.click(screen.getByRole('button', { name: /borrar este lugar/i }));
  await waitFor(() => expect(screen.getByText(/4 miembro\(s\), 2 ruta\(s\) y 1 ride/)).toBeInTheDocument());

  const confirm = screen.getByRole('button', { name: /borrar para siempre/i });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Mov' } });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' mova ' } });
  expect(confirm).toBeEnabled();

  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
  expect(api.deleteWorkplace).toHaveBeenCalledOnce();
  expect(api.deleteWorkplace).toHaveBeenCalledWith('w1', ' mova ');
});
