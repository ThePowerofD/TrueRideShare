import { act, fireEvent, render, screen } from '@testing-library/react';
import AddressSearch from './AddressSearch';
import type { Geocoder } from '../lib/geocode';

const place = { label: 'Plaza Centro', at: [-99.1, 19.4] as [number, number] };

afterEach(() => vi.useRealTimers());

it('con autocompletar espera a que dejes de escribir y busca una vez', async () => {
  vi.useFakeTimers();
  const g: Geocoder = { autocomplete: true, attribution: 'x', search: vi.fn().mockResolvedValue([place]) };
  const onSelect = vi.fn();
  render(<AddressSearch geocoder={g} near={() => [-99.13, 19.43]} onSelect={onSelect} debounceMs={400} />);
  const box = screen.getByRole('searchbox');
  for (const t of ['pl', 'pla', 'plaz', 'plaza']) fireEvent.change(box, { target: { value: t } });
  await act(async () => { await vi.advanceTimersByTimeAsync(399); });
  expect(g.search).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(g.search).toHaveBeenCalledTimes(1);
  expect(g.search).toHaveBeenCalledWith('plaza', [-99.13, 19.43], expect.any(AbortSignal));
  fireEvent.click(screen.getByRole('option', { name: 'Plaza Centro' }));
  expect(onSelect).toHaveBeenCalledWith(place);
});

it('sin autocompletar solo busca al presionar Buscar', async () => {
  const g: Geocoder = { autocomplete: false, attribution: 'x', search: vi.fn().mockResolvedValue([place]) };
  render(<AddressSearch geocoder={g} near={() => null} onSelect={vi.fn()} debounceMs={0} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'plaza centro' } });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(g.search).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar' })); });
  expect(g.search).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole('option', { name: 'Plaza Centro' })).toBeInTheDocument();
});
