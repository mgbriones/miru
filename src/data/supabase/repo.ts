import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category, Expense, Member, Payment } from '../../core';
import type { AppData } from '../appData';
import { diff } from '../diff';

/** Lanza el error de Supabase como una excepción normal. */
function ok<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export interface Usuario { id: string; name: string; email: string }
export interface GrupoResumen { id: string; name: string; createdBy: string }

/** Cambia el personaje de la persona conectada (null = volver a la inicial). */
export async function cambiarPersonaje(sb: SupabaseClient, id: string, avatar: string | null): Promise<void> {
  ok(await sb.from('profiles').update({ avatar }).eq('id', id));
}

export async function miPerfil(sb: SupabaseClient, id: string): Promise<Usuario> {
  const row = ok(await sb.from('profiles').select('id, name, email').eq('id', id).single());
  return row as Usuario;
}

/** Los grupos donde la persona es integrante (RLS ya filtra el resto). */
export async function misGrupos(sb: SupabaseClient): Promise<GrupoResumen[]> {
  const rows = ok(await sb.from('groups').select('id, name, created_by').order('created_at')) as { id: string; name: string; created_by: string }[];
  return rows.map((r) => ({ id: r.id, name: r.name, createdBy: r.created_by }));
}

/** Elimina la cuenta con todos sus gastos, pagos e integrantes. El servidor exige que la haya creado quien llama. */
export async function eliminarGrupo(sb: SupabaseClient, id: string): Promise<void> {
  ok(await sb.rpc('delete_group', { target_group: id }));
}

export async function crearGrupo(sb: SupabaseClient, nombre: string): Promise<string> {
  return ok(await sb.rpc('create_group', { group_name: nombre })) as string;
}

export async function aceptarInvitacion(sb: SupabaseClient, codigo: string): Promise<string> {
  return ok(await sb.rpc('accept_invite', { invite_code: codigo })) as string;
}

/** ¿La persona conectada es administradora? Solo sirve para mostrar u ocultar la sección: el servidor decide. */
export async function esAdmin(sb: SupabaseClient): Promise<boolean> {
  const r = await sb.rpc('is_admin');
  return !r.error && r.data === true;
}

/**
 * Crea una cuenta para otra persona con la función de servidor admin-create-user.
 * La persona recibe un correo para elegir su contraseña. Devuelve un mensaje de error, o nada si salió bien.
 */
export async function crearCuenta(
  sb: SupabaseClient,
  p: { name: string; email: string; groupId?: string; redirectTo: string },
): Promise<string | void> {
  const { error } = await sb.functions.invoke('admin-create-user', { body: p });
  if (!error) return;
  // Los errores de la función vienen en el cuerpo de la respuesta: { error: "..." }.
  const ctx = (error as { context?: Response }).context;
  try {
    const body = ctx ? await ctx.json() : null;
    if (body?.error) return String(body.error);
  } catch {
    // respuesta sin JSON
  }
  return 'No se pudo crear la cuenta. Intenta de nuevo.';
}

// ----- Invitaciones dentro de la app -----

export interface CuentaEncontrada { id: string; name: string; color: string; isMember: boolean; hasPending: boolean }
export interface InvitacionEnviada { id: string; name: string; email: string }
export interface InvitacionRecibida { id: string; groupId: string; groupName: string; invitedBy: string }

/** Busca una cuenta de Miru por su correo exacto, para invitarla al grupo. null si no existe. */
export async function buscarCuenta(sb: SupabaseClient, groupId: string, email: string): Promise<CuentaEncontrada | null> {
  const rows = ok(await sb.rpc('find_user_by_email', { target_group: groupId, target_email: email })) as
    { id: string; name: string; color: string; is_member: boolean; has_pending: boolean }[];
  const r = rows[0];
  return r ? { id: r.id, name: r.name, color: r.color, isMember: r.is_member, hasPending: r.has_pending } : null;
}

export interface UsuarioEncontrado extends CuentaEncontrada { email: string }

/** Busca usuarios por parte del nombre o el comienzo del correo (mínimo 3 letras, máximo 6 resultados). */
export async function buscarUsuarios(sb: SupabaseClient, groupId: string, texto: string): Promise<UsuarioEncontrado[]> {
  const rows = ok(await sb.rpc('search_users', { target_group: groupId, query: texto })) as
    { id: string; name: string; color: string; email: string; is_member: boolean; has_pending: boolean }[];
  return rows.map((r) => ({ id: r.id, name: r.name, color: r.color, email: r.email, isMember: r.is_member, hasPending: r.has_pending }));
}

export async function invitarAlGrupo(sb: SupabaseClient, groupId: string, profileId: string): Promise<void> {
  ok(await sb.rpc('invite_to_group', { target_group: groupId, target_profile: profileId }));
}

export async function invitacionesEnviadas(sb: SupabaseClient, groupId: string): Promise<InvitacionEnviada[]> {
  const rows = ok(await sb.rpc('group_pending_invitations', { target_group: groupId })) as
    { id: string; invited_name: string; invited_email: string }[];
  return rows.map((r) => ({ id: r.id, name: r.invited_name, email: r.invited_email }));
}

export async function cancelarInvitacion(sb: SupabaseClient, id: string): Promise<void> {
  ok(await sb.rpc('cancel_invitation', { invitation_id: id }));
}

export async function misInvitaciones(sb: SupabaseClient): Promise<InvitacionRecibida[]> {
  const rows = ok(await sb.rpc('my_invitations')) as { id: string; group_id: string; group_name: string; invited_by_name: string }[];
  return rows.map((r) => ({ id: r.id, groupId: r.group_id, groupName: r.group_name, invitedBy: r.invited_by_name }));
}

/** Acepta o rechaza una invitación propia. Devuelve el id del grupo. */
export async function responderInvitacion(sb: SupabaseClient, id: string, aceptar: boolean): Promise<string> {
  return ok(await sb.rpc('respond_invitation', { invitation_id: id, accept: aceptar })) as string;
}

/** Avisa cuando cambian las invitaciones (una nueva para mí, o una respondida/cancelada en mi grupo). */
export function suscribirInvitaciones(sb: SupabaseClient, clave: string, alCambiar: () => void): () => void {
  const canal = sb.channel(`invitaciones-${clave}`);
  canal.on('postgres_changes', { event: '*', schema: 'public', table: 'group_invitations' }, alCambiar);
  canal.subscribe();
  return () => { void sb.removeChannel(canal); };
}

/** Crea una invitación para el grupo y devuelve su código. */
export async function crearInvitacion(sb: SupabaseClient, groupId: string, userId: string): Promise<string> {
  const row = ok(await sb.from('invites').insert({ group_id: groupId, created_by: userId }).select('code').single());
  return (row as { code: string }).code;
}

/** Lee todo el grupo con las políticas RLS de la persona que inició sesión. */
export async function loadData(sb: SupabaseClient, groupId: string, user: Usuario): Promise<AppData> {
  const [group, members, categories, expenses, shares, payments, budget] = await Promise.all([
    sb.from('groups').select('name, theme').eq('id', groupId).single(),
    sb.from('group_members').select('id, name, color, status, profile_id, profiles(avatar)').eq('group_id', groupId).order('sort').order('created_at'),
    sb.from('categories').select('id, name, short, icon, color, tint').eq('group_id', groupId).order('sort'),
    sb.from('expenses').select('id, date, description, category_id, amount, payer_id, mode').eq('group_id', groupId)
      .order('date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('expense_shares').select('expense_id, member_id, amount, expenses!inner(group_id)').eq('expenses.group_id', groupId),
    sb.from('payments').select('id, date, from_id, to_id, amount').eq('group_id', groupId)
      .order('date', { ascending: false }).order('created_at', { ascending: false }),
    // El presupuesto es de la persona (group_id nulo), el mismo en todas sus cuentas.
    sb.from('personal_budgets').select('amount').is('group_id', null).eq('profile_id', user.id).eq('month', 'base').maybeSingle(),
  ]);

  const g = ok(group) as { name: string; theme: string };
  const memberRows = ok(members) as unknown as { id: string; name: string; color: string; status: Member["status"]; profile_id: string | null; profiles: { avatar: string | null } | null }[];
  const order = new Map(memberRows.map((m, i) => [m.id, i]));
  const sharesBy = new Map<string, Expense['shares']>();
  for (const s of ok(shares) as { expense_id: string; member_id: string; amount: number }[]) {
    const list = sharesBy.get(s.expense_id) ?? [];
    list.push({ memberId: s.member_id, amount: Number(s.amount) });
    sharesBy.set(s.expense_id, list);
  }
  for (const list of sharesBy.values()) list.sort((a, b) => (order.get(a.memberId) ?? 0) - (order.get(b.memberId) ?? 0));

  return {
    groupId,
    profileId: user.id,
    meId: memberRows.find((m) => m.profile_id === user.id)?.id ?? memberRows[0]?.id ?? '',
    session: { name: user.name, email: user.email },
    groupName: g.name,
    theme: g.theme,
    members: memberRows.map(({ id, name, color, status, profile_id, profiles }) => ({ id, name, color, status, profileId: profile_id, avatar: profiles?.avatar ?? null })),
    categories: ok(categories) as Category[],
    expenses: (ok(expenses) as { id: string; date: string; description: string; category_id: string | null; amount: number; payer_id: string; mode: Expense['mode'] }[])
      .map((e) => ({
        id: e.id, date: e.date, description: e.description, categoryId: e.category_id ?? '', amount: Number(e.amount),
        payerId: e.payer_id, mode: e.mode, shares: sharesBy.get(e.id) ?? [],
      })),
    payments: (ok(payments) as { id: string; date: string; from_id: string; to_id: string; amount: number }[])
      .map((p) => ({ id: p.id, date: p.date, fromId: p.from_id, toId: p.to_id, amount: Number(p.amount) } as Payment)),
    budget: budget.data ? Number((budget.data as { amount: number }).amount) : 0,
    sample: false,
  };
}

/**
 * Guarda en Supabase solo lo que cambió entre dos estados.
 * Un gasto y sus partes viajan juntos por la función save_expense (una transacción).
 * Los integrantes que se eliminan para siempre pasan por purge_member, que hace lo mismo
 * que la app en el servidor; se llama primero y después se guarda lo que quedó.
 */
export async function saveChanges(sb: SupabaseClient, prev: AppData, next: AppData): Promise<void> {
  const members = diff(prev.members, next.members, true);
  const cats = diff(prev.categories, next.categories, true);
  const expenses = diff(prev.expenses, next.expenses);
  const payments = diff(prev.payments, next.payments);

  if (prev.groupName !== next.groupName || prev.theme !== next.theme) {
    ok(await sb.from('groups').update({ name: next.groupName, theme: next.theme }).eq('id', next.groupId));
  }

  // Cambia en todas las cuentas a la vez; guardarlo varias veces deja el mismo valor.
  if (prev.budget !== next.budget) ok(await sb.rpc('set_personal_budget', { new_amount: next.budget }));

  for (const id of members.removed) ok(await sb.rpc('purge_member', { target_member_id: id }));

  const memberRows = next.members.flatMap((m, i) =>
    members.changed.has(m.id) ? [{ id: m.id, group_id: next.groupId, name: m.name, color: m.color, status: m.status, sort: i }] : []);
  if (memberRows.length) ok(await sb.from('group_members').upsert(memberRows, { onConflict: 'id' }));

  const catRows = next.categories.flatMap((c, i) =>
    cats.changed.has(c.id) ? [{ id: c.id, group_id: next.groupId, name: c.name, short: c.short, icon: c.icon, color: c.color, tint: c.tint, sort: i }] : []);
  if (catRows.length) ok(await sb.from('categories').upsert(catRows, { onConflict: 'id' }));

  for (const e of next.expenses) {
    if (!expenses.changed.has(e.id)) continue;
    ok(await sb.rpc('save_expense', {
      expense: {
        id: e.id, group_id: next.groupId, date: e.date, description: e.description, category_id: e.categoryId || null,
        amount: e.amount, payer_id: e.payerId, mode: e.mode,
        shares: e.shares.map((s) => ({ member_id: s.memberId, amount: s.amount })),
      },
    }));
  }

  const payRows = next.payments.flatMap((p) =>
    payments.changed.has(p.id) ? [{ id: p.id, group_id: next.groupId, date: p.date, from_id: p.fromId, to_id: p.toId, amount: p.amount }] : []);
  if (payRows.length) ok(await sb.from('payments').upsert(payRows, { onConflict: 'id' }));

  if (payments.removed.length) ok(await sb.from('payments').delete().in('id', payments.removed));
  if (expenses.removed.length) ok(await sb.from('expenses').delete().in('id', expenses.removed));
  if (cats.removed.length) ok(await sb.from('categories').delete().in('id', cats.removed));
}

/**
 * Avisa cuando algo cambia en el grupo (otra persona agregó un gasto, etc.). Devuelve cómo desuscribirse.
 * No se filtra por grupo: Supabase no filtra los borrados, y RLS ya deja pasar solo lo de mis grupos.
 * Un aviso de otro grupo (solo los borrados llegan así) cuesta una recarga, nada más.
 */
export function suscribir(sb: SupabaseClient, groupId: string, alCambiar: () => void): () => void {
  const canal = sb.channel(`grupo-${groupId}`);
  for (const table of ['expenses', 'expense_shares', 'payments', 'group_members']) {
    canal.on('postgres_changes', { event: '*', schema: 'public', table }, alCambiar);
  }
  canal.subscribe();
  return () => { void sb.removeChannel(canal); };
}
