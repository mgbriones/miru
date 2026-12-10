import { useEffect, useState, type FormEvent } from 'react';
import { clp, purgeMember, removalImpact, type Category, type IconKey, type Member } from '../../core';
import { initialData, newId } from '../../data/appData';
import { useStore } from '../../data/store';
import { Avatar, CatTile, Face, Sheet } from '../common';
import { CHARACTERS } from '../characters';
import { Icon } from '../Icon';
import { InvitePanel } from '../Invite';
import { BuscarEInvitar } from '../Invitaciones';
import { useAccounts } from '../accounts';
import { BudgetCard } from '../BudgetCard';
import { ICON_CHOICES, PEOPLE_COLORS, SWATCHES, THEMES } from '../theme';

/**
 * Ajustes en dos partes: lo general (tu perfil, presupuesto, apariencia, administración), que vale
 * para todas tus cuentas, y lo de una cuenta, que se elige con sus pestañas.
 */
export function Settings({ today }: { today: string }) {
  const { data, mode, notify, admin, theme, setTheme, groups } = useStore();
  const me = data.members.find((m) => m.id === data.meId);
  const remoto = mode === 'remote';

  return (
    <div className="stack">
      <h2 className="settings-head">General<span>Vale para todas tus cuentas</span></h2>
      <div className="grid-2 cols">
        <ProfileCard me={me} />

        <BudgetCard today={today} />

        <section className="card" aria-label="Apariencia">
          <div className="card-title">Apariencia</div>
          <div className="card-sub">Paleta de colores de la app en este dispositivo</div>
          <div className="themes">
            {THEMES.map((t) => (
              <button key={t.id} className="theme-btn" style={{ borderColor: theme === t.id ? t.primary : undefined }} aria-pressed={theme === t.id} aria-label={`Paleta ${t.name}`} onClick={() => setTheme(t.id)}>
                <span className="swatch" style={{ background: t.bg }}>
                  <span style={{ width: 22, height: 22, borderRadius: 11, background: t.primary }} />
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: t.accent }} />
                </span>
                {t.name}
              </button>
            ))}
          </div>
        </section>

        {admin && <AdminCard crearCuenta={admin.crearCuenta} cuentas={groups.map((g) => ({ id: g.groupId, name: g.groupName }))} notify={notify} />}
        {!remoto && <DatabaseCard />}
      </div>

      <AccountsSection />
    </div>
  );
}

const PASS_MIN = 6;

/**
 * Tu perfil: personaje, correo y clave. El correo cambia recién cuando abres el enlace que llega
 * al correo nuevo; la clave pide la actual antes de cambiarla.
 */
function ProfileCard({ me }: { me?: Member }) {
  const { data, perfil, signOut, notify } = useStore();
  const [form, setForm] = useState<'correo' | 'clave' | null>(null);
  const [picking, setPicking] = useState(false);
  const [correo, setCorreo] = useState('');
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cerrar = () => { setForm(null); setCorreo(''); setActual(''); setNueva(''); setRepetir(''); setError(''); };
  const correr = async (fn: () => Promise<string | void>, ok: () => void) => {
    setBusy(true);
    setError('');
    const fallo = await fn();
    setBusy(false);
    if (fallo) return setError(fallo);
    ok();
  };

  const guardarCorreo = () => {
    const c = correo.trim();
    if (!EMAIL_OK.test(c)) return setError('Revisa el correo, parece incompleto.');
    if (c.toLowerCase() === data.session?.email.toLowerCase()) return setError('Ese ya es tu correo.');
    void correr(() => perfil!.cambiarCorreo(c), () => {
      cerrar();
      setAviso(`Te enviamos un enlace a tu correo actual y a ${c}. El cambio se hace cuando lo confirmes; mientras tanto sigues entrando con el actual.`);
    });
  };
  const guardarClave = () => {
    if (!actual) return setError('Escribe tu clave actual.');
    if (nueva.length < PASS_MIN) return setError(`La clave nueva debe tener al menos ${PASS_MIN} caracteres.`);
    if (nueva !== repetir) return setError('Las claves nuevas no coinciden.');
    void correr(() => perfil!.cambiarClave(actual, nueva), () => { cerrar(); notify('Listo, cambiaste tu clave'); });
  };
  const elegir = (avatar: string | null) => {
    setPicking(false);
    void correr(() => perfil!.cambiarPersonaje(avatar), () => notify(avatar ? 'Listo, cambiaste tu imagen' : 'Volviste a tu inicial'));
  };

  return (
    <section className="card" style={{ paddingBottom: 16 }} aria-label="Tu perfil">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 0 6px' }}>
        {perfil ? (
          <button type="button" className="face-btn" onClick={() => setPicking(true)} aria-label="Cambiar tu imagen">
            <Avatar member={me} size="xl" />
            <span className="face-edit" aria-hidden="true"><Icon name="edit" size={12} stroke={2.4} /></span>
          </button>
        ) : <Avatar member={me} size="lg" />}
        <span className="row-main" style={{ minWidth: 0 }}>
          <strong style={{ fontSize: 17 }}>{data.session?.name}</strong>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{data.session?.email}</span>
        </span>
      </div>

      {aviso && <div className="notice" style={{ background: 'var(--info-bg)', color: 'var(--info-ink)', margin: '6px 0' }}>{aviso}</div>}

      {perfil && (form === 'correo' ? (
        <form className="stack profile-form" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); guardarCorreo(); }} noValidate>
          <label className="field">Correo nuevo
            <input className="input" style={{ height: 44 }} type="email" inputMode="email" autoComplete="email" autoFocus value={correo} onChange={(e) => { setCorreo(e.target.value); setError(''); }} placeholder="nombre@correo.cl" />
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={cerrar}>Cancelar</button>
            <button type="submit" className="btn primary block" disabled={busy}>{busy ? 'Enviando…' : 'Enviar enlace de confirmación'}</button>
          </div>
        </form>
      ) : form === 'clave' ? (
        <form className="stack profile-form" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); guardarClave(); }} noValidate>
          <label className="field">Clave actual
            <input className="input" style={{ height: 44 }} type="password" autoComplete="current-password" autoFocus value={actual} onChange={(e) => { setActual(e.target.value); setError(''); }} />
          </label>
          <label className="field">Clave nueva <span className="hint">Al menos {PASS_MIN} caracteres</span>
            <input className="input" style={{ height: 44 }} type="password" autoComplete="new-password" value={nueva} onChange={(e) => { setNueva(e.target.value); setError(''); }} />
          </label>
          <label className="field">Repite la clave nueva
            <input className="input" style={{ height: 44 }} type="password" autoComplete="new-password" value={repetir} onChange={(e) => { setRepetir(e.target.value); setError(''); }} />
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={cerrar}>Cancelar</button>
            <button type="submit" className="btn primary block" disabled={busy}>{busy ? 'Guardando…' : 'Cambiar clave'}</button>
          </div>
        </form>
      ) : (
        <>
          <button className="row click" onClick={() => { setForm('correo'); setAviso(''); }}>
            <span className="row-main"><strong>Correo</strong><span>Con él entras a Miru</span></span>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>Cambiar</span>
          </button>
          <button className="row click" onClick={() => { setForm('clave'); setAviso(''); }}>
            <span className="row-main"><strong>Clave</strong><span>••••••••</span></span>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>Cambiar</span>
          </button>
          {error && <div className="alert" role="alert" style={{ marginTop: 8 }}>{error}</div>}
        </>
      ))}
      <button className="btn danger block" style={{ marginTop: 12 }} onClick={signOut}>Cerrar sesión</button>

      {picking && (
        <Sheet title="Elige tu imagen" label="Elige tu imagen" onClose={() => setPicking(false)}>
          <p className="card-sub" style={{ padding: 0 }}>Así te verán en todas tus cuentas.</p>
          <div className="char-grid">
            {CHARACTERS.map(([key, emoji, label]) => (
              <button key={key} type="button" className="char-btn" aria-pressed={me?.avatar === key} aria-label={label}
                onClick={() => elegir(key)}>{emoji}</button>
            ))}
          </div>
          <button className="btn block" aria-pressed={!me?.avatar} onClick={() => elegir(null)}>
            <Face name={data.session?.name} color={me?.color} size="sm" />Usar mi inicial
          </button>
        </Sheet>
      )}
    </section>
  );
}

/**
 * Las cuentas como pestañas pegadas a un panel: la pestaña elegida y todo lo que hay dentro del
 * panel comparten color, así se ve que esos ajustes son de esa cuenta y de ninguna otra.
 */
function AccountsSection() {
  const { data, setCurrent, grupos } = useStore();
  const { accs, byId } = useAccounts();
  const [form, setForm] = useState<'nueva' | 'unirse' | null>(null);
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const actual = byId.get(data.groupId);
  const mia = grupos?.lista.find((g) => g.id === data.groupId)?.mia ?? false;
  const n = data.members.filter((m) => m.status === 'active').length;

  const cerrar = () => { setForm(null); setTexto(''); setError(''); };
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!grupos || !texto.trim()) return;
    setBusy(true);
    setError('');
    // Al unirse se acepta el enlace completo o solo el código.
    const fallo = form === 'nueva' ? await grupos.nuevo(texto.trim()) : await grupos.unirse(texto.trim().split('/').pop() ?? '');
    setBusy(false);
    if (fallo) setError(fallo);
  };

  return (
    <section className="stack" style={{ gap: 10 }} aria-label="Cuentas">
      <div className="settings-head-row">
        <h2 className="settings-head">Cuentas<span>{accs.length > 1 ? 'Elige una pestaña para configurarla' : 'Los ajustes de tu cuenta'}</span></h2>
        {grupos && !form && (
          <span style={{ display: 'flex', gap: 6 }}>
            <button className="btn sm" onClick={() => setForm('nueva')}><Icon name="plus" size={16} />Nueva</button>
            <button className="btn sm" onClick={() => setForm('unirse')}>Unirme</button>
          </span>
        )}
      </div>

      {form && (
        <form className="card pad stack" style={{ gap: 8 }} onSubmit={enviar}>
          <label className="field">{form === 'nueva' ? 'Nombre de la cuenta nueva' : 'Enlace o código de invitación'}
            <input className="input" style={{ height: 44 }} autoFocus value={texto} onChange={(e) => { setTexto(e.target.value); setError(''); }}
              placeholder={form === 'nueva' ? 'Viaje, pareja, oficina…' : 'Pega el enlace o el código'} />
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={cerrar}>Cancelar</button>
            <button type="submit" className="btn primary block" disabled={busy || !texto.trim()}>
              {busy ? 'Un momento…' : form === 'nueva' ? 'Crear cuenta' : 'Unirme'}
            </button>
          </div>
        </form>
      )}

      <div style={{ ['--acc' as string]: actual?.color, ['--acc-tint' as string]: actual?.tint }}>
        <div className="acc-tabs no-bar" role="tablist" aria-label="Cuenta a configurar">
          {accs.map((a) => {
            const on = a.g.groupId === data.groupId;
            return (
              <button key={a.g.groupId} type="button" role="tab" aria-selected={on} aria-controls="acc-panel"
                className="acc-tab" style={{ ['--c' as string]: a.color }} onClick={() => !on && setCurrent(a.g.groupId)}>
                <span className="dot" aria-hidden="true" />{a.g.groupName}
              </button>
            );
          })}
        </div>
        <div id="acc-panel" role="tabpanel" className="acc-panel">
          <div className="acc-panel-head">
            <span className="icon-tile" style={{ background: '#fff', color: actual?.color, width: 46, height: 46 }}><Icon name="arriendo" /></span>
            <span className="row-main">
              <strong>{data.groupName}</strong>
              <span>{n} {n === 1 ? 'persona' : 'personas'}{mia ? ' · la creaste tú' : ''} · lo de aquí aplica solo a esta cuenta</span>
            </span>
          </div>
          <AccountSettings key={data.groupId} />
        </div>
      </div>
    </section>
  );
}

/** Todo lo que es de una cuenta: nombre, integrantes, invitaciones, tipos de gasto, borrar datos o la cuenta. */
function AccountSettings() {
  const { data, update, mode, notify, grupos } = useStore();
  const [newName, setNewName] = useState('');
  const [confirm, setConfirm] = useState<{ id: string; step: 'choose' | 'perm' } | null>(null);
  const [editCat, setEditCat] = useState<Category | 'new' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const remoto = mode === 'remote';
  const mia = grupos?.lista.find((g) => g.id === data.groupId)?.mia ?? false;

  const addMember = () => {
    const name = newName.trim();
    if (!name) return;
    const color = PEOPLE_COLORS[data.members.length % PEOPLE_COLORS.length];
    update((d) => ({ ...d, members: [...d.members, { id: newId(), name, color, status: 'active' }] }), `${name} se sumó a ${data.groupName}`, true);
    setNewName('');
  };

  const archive = (m: Member) => {
    update((d) => ({ ...d, members: d.members.map((x) => (x.id === m.id ? { ...x, status: 'archived' } : x)) }), `${m.name} quedó archivado`, true);
    setConfirm(null);
  };
  const restore = (m: Member) =>
    update((d) => ({ ...d, members: d.members.map((x) => (x.id === m.id ? { ...x, status: 'active' } : x)) }), `${m.name} volvió a ${data.groupName}`);
  const purge = (m: Member) => {
    update((d) => {
      const r = purgeMember(m.id, d.expenses, d.payments);
      return { ...d, ...r, members: d.members.filter((x) => x.id !== m.id) };
    }, `${m.name} fue eliminado para siempre`);
    setConfirm(null);
  };

  return (
    <>
      <div className="grid-2">
        <section className="card" style={{ paddingBottom: 16 }} aria-label="Cuenta">
          <div className="card-title">Cuenta</div>
          <label className="field" style={{ padding: '8px 0' }}>Nombre
            <input className="input" style={{ height: 44 }} value={data.groupName} onChange={(e) => update((d) => ({ ...d, groupName: e.target.value }))} />
          </label>
          <div className="row" style={{ justifyContent: 'space-between' }}><span style={{ color: 'var(--muted)' }}>Moneda</span><strong>Peso chileno (CLP)</strong></div>
        </section>

        <section className="card" style={{ paddingBottom: 16 }} aria-label="Integrantes">
          <div className="card-title">Integrantes</div>
          <div className="card-sub">Quienes participan en los gastos de esta cuenta</div>
          {data.members.map((m) => {
            const impact = removalImpact(m.id, data.expenses, data.payments);
            const isMe = m.id === data.meId;
            const open = confirm?.id === m.id;
            const perm = open && (confirm.step === 'perm' || !impact.used);
            return (
              <div key={m.id} style={{ borderTop: '1px solid var(--line-2)', padding: '12px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, opacity: m.status === 'archived' ? 0.6 : 1 }}>
                  <Avatar member={m} />
                  <span className="row-main">
                    <strong>{isMe ? `${m.name} (tú)` : m.name}</strong>
                    <span>{m.status === 'archived' ? 'Archivado · no aparece en gastos nuevos' : impact.used ? `${impact.paidCount + impact.sharedCount} gastos registrados` : 'Sin gastos todavía'}</span>
                  </span>
                  {!isMe && m.status === 'active' && !open && (
                    <button className="icon-btn" onClick={() => setConfirm({ id: m.id, step: 'choose' })} aria-label={`Quitar a ${m.name}`}><Icon name="close" size={16} /></button>
                  )}
                  {m.status === 'archived' && !open && (
                    <>
                      <button className="btn sm" onClick={() => restore(m)}>Volver a sumar</button>
                      <button className="icon-btn" style={{ color: 'var(--bad)' }} onClick={() => setConfirm({ id: m.id, step: 'perm' })} aria-label={`Eliminar a ${m.name} para siempre`}><Icon name="trash" size={16} /></button>
                    </>
                  )}
                </div>
                {open && (
                  <div className="stack" style={{ gap: 10, marginTop: 12, padding: 14, borderRadius: 16, background: perm ? 'var(--bad-bg)' : 'var(--bg)' }}>
                    <strong>{perm ? `¿Eliminar a ${m.name} para siempre?` : `¿Qué hacemos con ${m.name}?`}</strong>
                    <p style={{ fontSize: 14, color: '#4a4d53' }}>
                      {perm
                        ? impact.used
                          ? <>Se borran los {impact.paidCount} gastos que pagó ({clp(impact.paidTotal)}).<br />Sale de {impact.sharedCount} gastos compartidos y su parte se reparte entre los demás.<br />{impact.paymentCount ? <>Se borran {impact.paymentCount} pagos registrados con esa persona.<br /></> : null}Esto no se puede deshacer.</>
                          : 'No tiene gastos registrados. Esto no se puede deshacer.'
                        : 'Si la archivas, se mantienen sus gastos y lo que debe, y la puedes volver a sumar. Si la eliminas, se borra todo su historial.'}
                    </p>
                    {!perm && <button className="btn primary block" onClick={() => archive(m)}>Archivar y mantener su historial</button>}
                    <button className="btn danger-fill block" onClick={() => (perm ? purge(m) : setConfirm({ id: m.id, step: 'perm' }))}>
                      {perm ? 'Sí, eliminar para siempre' : 'Eliminar para siempre'}
                    </button>
                    <button className="btn block" onClick={() => setConfirm(null)}>Cancelar</button>
                  </div>
                )}
              </div>
            );
          })}
          {remoto ? (
            // Con usuarios: solo se suma a quien ya tiene usuario en Miru, por invitación.
            <BuscarEInvitar groupId={data.groupId} notify={notify} />
          ) : (
            <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); addMember(); }}>
              <label className="sr-only" htmlFor="new-member">Nombre de la persona</label>
              <input id="new-member" className="input" style={{ height: 44 }} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nombre de la persona" />
              <button className="btn primary" type="submit" disabled={!newName.trim()}>Agregar</button>
            </form>
          )}
        </section>

        {remoto && <InviteCard groupId={data.groupId} groupName={data.groupName} userId={data.profileId} notify={notify} />}

        <section className="card" style={{ paddingBottom: 16 }} aria-label="Tipos de gasto">
          <div className="card-title">Tipos de gasto</div>
          <div className="card-sub">Toca uno para cambiar su nombre, ícono o color</div>
          {data.categories.map((c) => {
            const n = data.expenses.filter((e) => e.categoryId === c.id).length;
            return (
              <button key={c.id} className="row click" onClick={() => setEditCat(c)}>
                <CatTile cat={c} />
                <span className="row-main"><strong>{c.name}</strong><span>{n} {n === 1 ? 'gasto' : 'gastos'}</span></span>
                <Icon name="right" size={18} />
              </button>
            );
          })}
          <button className="btn block" style={{ marginTop: 8 }} onClick={() => setEditCat('new')}><Icon name="plus" size={18} />Nuevo tipo de gasto</button>
        </section>

        <section className="card danger-zone" style={{ paddingBottom: 16 }} aria-label="Borrar">
          <div className="card-title">Borrar</div>
          <div className="card-sub">Afecta a todas las personas de «{data.groupName}»</div>
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span className="row-main"><strong>{data.sample ? 'Datos de ejemplo' : 'Gastos y pagos'}</strong><span>La cuenta y su gente se mantienen</span></span>
            {!confirmReset ? (
              <button className="btn sm danger" onClick={() => setConfirmReset(true)}>{data.sample ? 'Borrar datos de ejemplo' : 'Borrar todos los gastos'}</button>
            ) : (
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn sm" onClick={() => setConfirmReset(false)}>Cancelar</button>
                <button className="btn sm danger-fill" onClick={() => {
                  update((d) => ({ ...d, expenses: [], payments: [], sample: false, members: d.members.filter((m) => m.id === d.meId) }), 'Listo, la cuenta quedó vacía', true);
                  setConfirmReset(false);
                }}>Sí, borrar</button>
              </span>
            )}
          </div>
          {!data.sample && !remoto && (
            <button className="btn sm" style={{ marginTop: 4 }} onClick={() => update((d) => ({ ...initialData(), session: d.session }), 'Se cargaron los datos de ejemplo', true)}>
              Cargar datos de ejemplo
            </button>
          )}
          {grupos && <DeleteAccount mia={mia} eliminar={grupos.eliminar} />}
        </section>
      </div>

      {editCat && <CategoryEditor cat={editCat === 'new' ? null : editCat} onClose={() => setEditCat(null)} />}
    </>
  );
}

const cuantos = (n: number, cosa: string) => (n === 0 ? `0 ${cosa}s` : n === 1 ? `1 ${cosa}` : `${n} ${cosa}s`);

/**
 * Eliminar la cuenta abierta con todo lo que tiene. Solo quien la creó; para confirmar hay que
 * escribir su nombre, porque borra el historial de todas las personas y no se puede deshacer.
 */
function DeleteAccount({ mia, eliminar }: { mia: boolean; eliminar: (id: string) => Promise<string | void> }) {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const [nombre, setNombre] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const otros = data.members.filter((m) => m.id !== data.meId && m.status === 'active').length;
  const coincide = nombre.trim().toLowerCase() === data.groupName.trim().toLowerCase();

  const borrar = async () => {
    setBusy(true);
    setError('');
    const fallo = await eliminar(data.groupId);
    // Si salió bien, la app vuelve a cargar sin esta cuenta y este panel desaparece.
    if (fallo) { setBusy(false); setError(fallo); }
  };

  return (
    <div style={{ borderTop: '1px solid var(--line-2)', paddingTop: 12, marginTop: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', borderTop: 0, paddingTop: 0 }}>
        <span className="row-main">
          <strong>Eliminar la cuenta</strong>
          <span>{mia ? 'Borra la cuenta completa para todos' : 'Solo quien creó la cuenta puede eliminarla'}</span>
        </span>
        {mia && !open && <button className="btn sm danger" onClick={() => setOpen(true)}><Icon name="trash" size={16} />Eliminar cuenta</button>}
      </div>
      {open && (
        <div className="stack" style={{ gap: 10, marginTop: 10, padding: 14, borderRadius: 16, background: 'var(--bad-bg)' }}>
          <strong>¿Eliminar «{data.groupName}» para siempre?</strong>
          <p style={{ fontSize: 14, color: '#4a4d53' }}>
            Se borran {cuantos(data.expenses.length, 'gasto')}, {cuantos(data.payments.length, 'pago')}, sus tipos de gasto y presupuestos.
            {otros > 0 && <> {otros === 1 ? 'La otra persona deja' : `Las otras ${otros} personas dejan`} de verla.</>} Esto no se puede deshacer.
          </p>
          <label className="field">Para confirmar, escribe el nombre de la cuenta
            <input className="input" style={{ height: 44, background: '#fff' }} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={data.groupName} />
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" disabled={busy} onClick={() => { setOpen(false); setNombre(''); setError(''); }}>Cancelar</button>
            <button className="btn danger-fill block" disabled={!coincide || busy} onClick={() => void borrar()}>{busy ? 'Eliminando…' : 'Sí, eliminar la cuenta'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function CategoryEditor({ cat, onClose }: { cat: Category | null; onClose: () => void }) {
  const { data, update } = useStore();
  const [name, setName] = useState(cat?.name ?? '');
  const [icon, setIcon] = useState<IconKey>(cat?.icon ?? 'viaje');
  const [color, setColor] = useState(cat ? [cat.color, cat.tint] : [SWATCHES[0][0], SWATCHES[0][1]]);
  const [error, setError] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const used = cat ? data.expenses.filter((e) => e.categoryId === cat.id).length : 0;
  const fallback = data.categories.find((c) => c.icon === 'otros' && c.id !== cat?.id) ?? data.categories.find((c) => c.id !== cat?.id);

  const save = () => {
    const n = name.trim();
    if (!n) return setError('Ponle un nombre.');
    if (data.categories.some((c) => c.id !== cat?.id && c.name.toLowerCase() === n.toLowerCase())) return setError('Ya existe un tipo con ese nombre.');
    const next: Category = { id: cat?.id ?? newId(), name: n, short: n.length > 11 ? n.split(' ')[0].slice(0, 11) : n, icon, color: color[0], tint: color[1] };
    update((d) => ({ ...d, categories: cat ? d.categories.map((c) => (c.id === cat.id ? next : c)) : [...d.categories, next] }), cat ? 'Tipo de gasto actualizado' : `${n} quedó disponible`);
    onClose();
  };
  const remove = () => {
    if (!cat || !fallback) return;
    update((d) => ({
      ...d,
      categories: d.categories.filter((c) => c.id !== cat.id),
      expenses: d.expenses.map((e) => (e.categoryId === cat.id ? { ...e, categoryId: fallback.id } : e)),
    }), `${cat.name} se borró`, true);
    onClose();
  };

  return (
    <Sheet title={cat ? 'Editar tipo de gasto' : 'Nuevo tipo de gasto'} label="Tipo de gasto" onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <CatTile cat={{ id: '', name, short: name, icon, color: color[0], tint: color[1] }} size={52} />
        <label className="field" style={{ flex: 1 }}>Nombre
          <input className="input" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Ej: Viajes, Mascota" />
        </label>
      </div>
      <div className="field">Ícono
        <div className="icon-grid">
          {ICON_CHOICES.map(([k, label]) => (
            <button key={k} aria-label={label} aria-pressed={icon === k} onClick={() => setIcon(k)} style={{ borderColor: icon === k ? color[0] : undefined, color: icon === k ? color[0] : '#4a4d53', background: icon === k ? color[1] : undefined }}>
              <Icon name={k} />
            </button>
          ))}
        </div>
      </div>
      <div className="field">Color
        <div className="color-row">
          {SWATCHES.map(([c, t, label]) => (
            <button key={c} aria-label={label} aria-pressed={color[0] === c} onClick={() => setColor([c, t])} style={{ background: c, boxShadow: color[0] === c ? `0 0 0 2px ${c}` : 'none' }}>
              {color[0] === c && <Icon name="check" size={16} stroke={2.6} />}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {askDelete && cat ? (
        <div className="stack" style={{ gap: 10, padding: 14, borderRadius: 16, background: 'var(--bad-bg)' }}>
          <strong>¿Borrar {cat.name}?</strong>
          <p style={{ fontSize: 14 }}>{used ? `Sus ${used} gastos pasan a ${fallback?.name}.` : 'No tiene gastos.'}</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => setAskDelete(false)}>Cancelar</button>
            <button className="btn danger-fill block" onClick={remove}>Sí, borrar</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 10 }}>
          {cat && fallback && <button className="btn danger" onClick={() => setAskDelete(true)}><Icon name="trash" size={16} />Borrar</button>}
          <button className="btn primary big block" onClick={save}>{cat ? 'Guardar cambios' : 'Crear tipo de gasto'}</button>
        </div>
      )}
    </Sheet>
  );
}

const TABLE_NAMES: Record<string, string> = {
  group_members: 'Integrantes', categories: 'Tipos de gasto', expenses: 'Gastos', expense_shares: 'Partes de gastos', payments: 'Pagos', personal_budgets: 'Presupuestos',
};

/** Muestra qué hay en la base local y permite descargarla como SQL para Supabase. */
function DatabaseCard() {
  const { data, notify } = useStore();
  const [counts, setCounts] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    let alive = true;
    // Espera un momento a que termine de guardarse el último cambio.
    const t = window.setTimeout(async () => {
      const [{ getDb }, { tableCounts }] = await Promise.all([import('../../data/db/client'), import('../../data/db/repo')]);
      const c = await tableCounts(await getDb());
      if (alive) setCounts(c);
    }, 300);
    return () => { alive = false; window.clearTimeout(t); };
  }, [data]);

  const download = async () => {
    const [{ getDb }, { exportSql }] = await Promise.all([import('../../data/db/client'), import('../../data/db/exportSql')]);
    const sql = await exportSql(await getDb());
    const url = URL.createObjectURL(new Blob([sql], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `miru-datos-${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Descargaste los datos en SQL');
  };

  return (
    <section className="card" style={{ paddingBottom: 16 }} aria-label="Base de datos">
      <div className="card-title">Base de datos</div>
      <div className="card-sub">Postgres local en este navegador, con las mismas tablas que tendrá Supabase</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, padding: '8px 0 14px' }}>
        {Object.entries(TABLE_NAMES).map(([key, label]) => (
          <div key={key} style={{ background: '#f6f5f1', borderRadius: 12, padding: '10px 12px' }}>
            <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>{label}</div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{counts ? counts[key] : '…'}</div>
            <code style={{ fontSize: 11, color: 'var(--faint)' }}>{key}</code>
          </div>
        ))}
      </div>
      <button className="btn" onClick={download}>Descargar datos en SQL para Supabase</button>
    </section>
  );
}

/** Invitar a otra persona a la cuenta con un enlace. */
function InviteCard({ groupId, groupName, userId, notify }: { groupId: string; groupName: string; userId: string; notify: (text: string) => void }) {
  return (
    <section className="card" style={{ paddingBottom: 16 }} aria-label="Invitar con enlace">
      <div className="card-title">Invitar con enlace</div>
      <div className="card-sub">Quien abra el enlace crea su usuario y entra a «{groupName}». Vale 14 días.</div>
      <div style={{ paddingTop: 8 }}><InvitePanel groupId={groupId} groupName={groupName} userId={userId} notify={notify} /></div>
    </section>
  );
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Solo para administradores: crea el usuario de otra persona. Le llega un correo para elegir su
 * contraseña (nadie más la conoce) y, si se elige una cuenta, recibe en su sesión la invitación a ella.
 */
function AdminCard({ crearCuenta, cuentas, notify }: {
  crearCuenta: (p: { name: string; email: string; groupId?: string }) => Promise<string | void>;
  cuentas: { id: string; name: string }[];
  notify: (text: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [invitarA, setInvitarA] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const enviar = async () => {
    if (!name.trim()) return setError('Escribe el nombre de la persona.');
    if (!EMAIL_OK.test(email.trim())) return setError('Revisa el correo, parece incompleto.');
    setBusy(true);
    setError('');
    const fallo = await crearCuenta({ name: name.trim(), email: email.trim(), groupId: invitarA || undefined });
    setBusy(false);
    if (fallo) return setError(fallo);
    notify(`Listo: le enviamos un correo a ${email.trim()} para que cree su contraseña`);
    setName('');
    setEmail('');
  };

  return (
    <section className="card" style={{ paddingBottom: 16 }} aria-label="Administración">
      <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        Administración
        <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 10, background: 'var(--info-bg)', color: 'var(--info-ink)' }}>Admin</span>
      </div>
      <div className="card-sub">Crea el usuario de otra persona. Le llega un correo para elegir su contraseña.</div>
      <form className="stack" style={{ gap: 10, paddingTop: 8 }} onSubmit={(e) => { e.preventDefault(); void enviar(); }} noValidate>
        <label className="field">Nombre
          <input className="input" style={{ height: 44 }} autoComplete="off" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Como aparecerá en los gastos" />
        </label>
        <label className="field">Correo
          <input className="input" style={{ height: 44 }} type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="nombre@correo.cl" />
        </label>
        <label className="field">Invitarla también a
          <select className="input" style={{ height: 44 }} value={invitarA} onChange={(e) => setInvitarA(e.target.value)}>
            <option value="">Ninguna cuenta</option>
            {cuentas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear usuario y enviar correo'}</button>
      </form>
    </section>
  );
}
