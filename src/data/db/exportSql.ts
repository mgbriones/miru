import type { PGlite } from '@electric-sql/pglite';

/** Tablas en el orden en que se deben insertar (cada una solo apunta a las anteriores). */
const TABLES: { name: string; columns: string[] }[] = [
  { name: 'profiles', columns: ['id', 'name', 'email', 'color'] },
  { name: 'groups', columns: ['id', 'name', 'currency', 'theme', 'created_by'] },
  { name: 'group_members', columns: ['id', 'group_id', 'profile_id', 'name', 'color', 'status', 'sort'] },
  { name: 'categories', columns: ['id', 'group_id', 'name', 'short', 'icon', 'color', 'tint', 'sort'] },
  { name: 'expenses', columns: ['id', 'group_id', 'date', 'description', 'category_id', 'amount', 'payer_id', 'mode', 'created_by'] },
  { name: 'expense_shares', columns: ['expense_id', 'member_id', 'amount'] },
  { name: 'payments', columns: ['id', 'group_id', 'date', 'from_id', 'to_id', 'amount'] },
  { name: 'personal_budgets', columns: ['profile_id', 'month', 'amount'] },
];

const literal = (v: unknown): string => {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return `'${String(v).replace(/'/g, "''")}'`;
};

/**
 * Genera un archivo SQL con todos los datos, listo para correr en el editor SQL de Supabase
 * después de aplicar supabase/migrations/0001_esquema_inicial.sql.
 */
export async function exportSql(db: PGlite): Promise<string> {
  const profileId = (await db.query<{ value: string }>("select value #>> '{}' as value from app_settings where key = 'profile_id'")).rows[0]?.value;
  const lines: string[] = [
    '-- Datos exportados desde Miru (base local).',
    '-- Antes de correrlo en Supabase:',
    '--   1. Aplica supabase/migrations/0001_esquema_inicial.sql.',
    '--   2. Crea tu usuario en Supabase Auth y copia su id.',
    `--   3. Reemplaza en todo este archivo ${profileId ?? '<profile_id>'} por ese id (profiles.id debe existir en auth.users).`,
    'begin;',
    '',
  ];
  for (const t of TABLES) {
    const cols = t.columns.map((c) => (c === 'date' ? 'date::text as date' : c)).join(', ');
    const rows = (await db.query<Record<string, unknown>>(`select ${cols} from ${t.name}`)).rows;
    if (!rows.length) continue;
    lines.push(`-- ${t.name}: ${rows.length}`);
    for (const r of rows) {
      lines.push(`insert into public.${t.name} (${t.columns.join(', ')}) values (${t.columns.map((c) => literal(r[c])).join(', ')});`);
    }
    lines.push('');
  }
  lines.push('commit;', '');
  return lines.join('\n');
}
