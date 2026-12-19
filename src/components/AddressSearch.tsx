import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Geocoder, Place } from '../lib/geocode';
import type { LngLat } from '../lib/types';

interface Props {
  geocoder: Geocoder;
  near: () => LngLat | null;
  onSelect: (p: Place) => void;
  /** Espera tras la última tecla antes de buscar (solo con autocompletar). */
  debounceMs?: number;
}

/** Caja para buscar una dirección o un lugar y llevar el mapa ahí. */
export default function AddressSearch({ geocoder, near, onSelect, debounceMs = 400 }: Props) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const run = async (q: string) => {
    abort.current?.abort();
    if (q.trim().length < 3) return setResults([]);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setLoading(true);
    setError('');
    try {
      const found = await geocoder.search(q, near(), ctrl.signal);
      if (!ctrl.signal.aborted) {
        setResults(found);
        if (found.length === 0) setError('No encontré ese lugar. Prueba con calle y colonia, o un lugar conocido.');
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError((e as Error).message);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  };

  // Con autocompletar, busca un rato después de la última tecla.
  useEffect(() => {
    if (!geocoder.autocomplete) return;
    const t = setTimeout(() => run(text), debounceMs);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => abort.current?.abort(), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void run(text);
  };

  const pick = (p: Place) => {
    onSelect(p);
    setResults([]);
    setText(p.label);
  };

  return (
    <div className="address-search">
      <div className="row">
        <input
          type="search" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(e); }}
          placeholder="Buscar dirección o lugar (ej. calle y colonia, una plaza)"
          aria-label="Buscar dirección o lugar"
        />
        {!geocoder.autocomplete && <button type="button" onClick={submit} disabled={loading}>Buscar</button>}
      </div>
      {loading && <p className="hint">Buscando…</p>}
      {error && <p className="hint">{error}</p>}
      {results.length > 0 && (
        <ul className="results" role="listbox">
          {results.map((p, i) => (
            <li key={i}><button type="button" role="option" aria-selected={false} onClick={() => pick(p)}>{p.label}</button></li>
          ))}
        </ul>
      )}
      <p className="hint small">{geocoder.attribution}. Luego puedes ajustar el punto tocando el mapa.</p>
    </div>
  );
}
