import { act, fireEvent, render, screen } from '@testing-library/react';
import { useBusy } from './useBusy';

function Form({ onSave }: { onSave: () => Promise<void> }) {
  const { busy, run } = useBusy();
  return <button disabled={busy} onClick={() => run(onSave)}>{busy ? 'Guardando…' : 'Guardar'}</button>;
}

it('tres clics seguidos hacen una sola llamada', async () => {
  let finish!: () => void;
  const onSave = vi.fn(() => new Promise<void>((r) => { finish = r; }));
  render(<Form onSave={onSave} />);
  const button = screen.getByRole('button');
  fireEvent.click(button);
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();
  await act(async () => finish());
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
  fireEvent.click(button);
  expect(onSave).toHaveBeenCalledTimes(2);
});
