import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** true cuando .env.local tiene la URL y la llave pública de Supabase. */
export const isConfigured = Boolean(url && anonKey && !url.includes('TU-PROYECTO'));

export const supabase: SupabaseClient = isConfigured
  ? createClient(url!, anonKey!)
  : (null as unknown as SupabaseClient);
