import { PGlite } from '@electric-sql/pglite';
import { migrate } from './repo';

let instance: Promise<PGlite> | null = null;

/**
 * Base de datos local del navegador: Postgres (PGlite) guardado en IndexedDB con el nombre "miru".
 * Los datos quedan en este navegador hasta que se conecte Supabase.
 */
export function getDb(): Promise<PGlite> {
  instance ??= (async () => {
    const db = await PGlite.create('idb://miru');
    await migrate(db);
    return db;
  })();
  return instance;
}
