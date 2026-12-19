import { render, screen } from '@testing-library/react';
import Setup from './pages/Setup';

it('sin Supabase configurado se ve cómo conectarlo', () => {
  render(<Setup />);
  expect(screen.getByRole('heading', { name: /falta conectar supabase/i })).toBeInTheDocument();
});
