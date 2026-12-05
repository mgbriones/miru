import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Con las dos variables definidas la app usa Supabase (cuentas reales y base compartida).
 * Sin ellas, o con VITE_USAR_LOCAL=true, usa la base local del navegador (PGlite) para
 * desarrollar sin conexión.
 */
export const remoto = Boolean(url && key) && import.meta.env.VITE_USAR_LOCAL !== 'true';

export const supabase: SupabaseClient | null = remoto ? createClient(url!, key!) : null;

/** Cliente de Supabase; solo se pide en modo remoto. */
export function sb(): SupabaseClient {
  if (!supabase) throw new Error('Supabase no está configurado');
  return supabase;
}
