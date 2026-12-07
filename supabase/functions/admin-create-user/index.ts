// Miru · crear una cuenta para otra persona (solo administradores).
//
// La app llama a esta función con la sesión de quien está conectado. La función:
//  1. confirma que esa persona es administradora (public.is_admin());
//  2. invita a la cuenta nueva por correo: la persona recibe un enlace y elige su propia contraseña,
//     así nadie más la conoce;
//  3. si se pidió, le deja una invitación al grupo indicado (solo si el administrador también es integrante);
//     la persona la acepta desde su sesión.
//
// Usa la clave secreta (service role) que Supabase entrega a las funciones como SUPABASE_SERVICE_ROLE_KEY.
// Esa clave nunca sale del servidor.
//
// Publicar:  npx supabase functions deploy admin-create-user

import { createClient } from 'npm:@supabase/supabase-js@2';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const responder = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

interface Pedido {
  name?: string;
  email?: string;
  /** Grupo al que se invita a la cuenta nueva (opcional). */
  groupId?: string;
  /** Adónde vuelve la persona después de crear su contraseña. */
  redirectTo?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responder(405, { error: 'Método no permitido' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const secreta = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') ?? '';

  // Cliente con la sesión de quien llama: todo lo que lea pasa por sus políticas RLS.
  const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: quien, error: errSesion } = await comoUsuario.auth.getUser();
  if (errSesion || !quien.user) return responder(401, { error: 'Debes iniciar sesión.' });

  const { data: esAdmin, error: errAdmin } = await comoUsuario.rpc('is_admin');
  if (errAdmin) return responder(500, { error: 'No se pudo revisar tus permisos.' });
  if (!esAdmin) return responder(403, { error: 'Solo un administrador puede crear cuentas.' });

  let pedido: Pedido;
  try {
    pedido = await req.json();
  } catch {
    return responder(400, { error: 'El pedido no es válido.' });
  }
  const name = String(pedido.name ?? '').trim();
  const email = String(pedido.email ?? '').trim().toLowerCase();
  if (!name) return responder(400, { error: 'Escribe el nombre de la persona.' });
  if (!EMAIL.test(email)) return responder(400, { error: 'Revisa el correo, parece incompleto.' });

  if (pedido.groupId) {
    const { data: miembro } = await comoUsuario.rpc('is_member', { g: pedido.groupId });
    if (!miembro) return responder(403, { error: 'Solo puedes invitar a un grupo donde participas.' });
  }

  // Cliente con la clave secreta: solo para lo que un usuario normal no puede hacer.
  const admin = createClient(url, secreta, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: invitado, error: errInvitar } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { name },
    redirectTo: pedido.redirectTo,
  });
  if (errInvitar || !invitado.user) {
    const msg = errInvitar?.message ?? '';
    if (/already been registered|already registered|exists/i.test(msg)) {
      return responder(409, { error: 'Ese correo ya tiene una cuenta.' });
    }
    return responder(500, { error: 'No se pudo crear la cuenta: ' + msg });
  }
  const nuevoId = invitado.user.id;

  // No se suma directo: queda una invitación pendiente que la persona acepta desde su sesión.
  let invitadoAlGrupo = false;
  if (pedido.groupId) {
    const { data: yaEsta } = await admin.from('group_members').select('id')
      .eq('group_id', pedido.groupId).eq('profile_id', nuevoId).eq('status', 'active').maybeSingle();
    const { data: pendiente } = await admin.from('group_invitations').select('id')
      .eq('group_id', pedido.groupId).eq('invited_profile_id', nuevoId).eq('status', 'pending').maybeSingle();
    if (!yaEsta && !pendiente) {
      const { error: errInv } = await admin.from('group_invitations')
        .insert({ group_id: pedido.groupId, invited_profile_id: nuevoId, invited_by: quien.user.id });
      if (errInv) return responder(500, { error: 'La cuenta se creó, pero no se pudo enviar la invitación al grupo.', userId: nuevoId });
    }
    invitadoAlGrupo = true;
  }

  return responder(200, { userId: nuevoId, email, invitadoAlGrupo });
});
