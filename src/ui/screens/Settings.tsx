import { useEffect, useState } from 'react';
import { clp, purgeMember, removalImpact, type Category, type IconKey, type Member } from '../../core';
import { initialData, newId } from '../../data/appData';
import { useStore } from '../../data/store';
import { Avatar, CatTile, Sheet } from '../common';
import { Icon } from '../Icon';
import { getDb } from '../../data/db/client';
import { exportSql } from '../../data/db/exportSql';
import { tableCounts } from '../../data/db/repo';
import { InvitePanel } from '../Invite';
import { BuscarEInvitar } from '../Invitaciones';
import { ICON_CHOICES, PEOPLE_COLORS, SWATCHES, THEMES } from '../theme';

export function Settings() {
  const { data, update, mode, signOut, notify, admin } = useStore();
  const me = data.members.find((m) => m.id === data.meId);
  const [newName, setNewName] = useState('');
  const [confirm, setConfirm] = useState<{ id: string; step: 'choose' | 'perm' } | null>(null);
  const [editCat, setEditCat] = useState<Category | 'new' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const addMember = () => {
    const name = newName.trim();
    if (!name) return;
    const color = PEOPLE_COLORS[data.members.length % PEOPLE_COLORS.length];
    update((d) => ({ ...d, members: [...d.members, { id: newId(), name, color, status: 'active' }] }), `${name} se sumó al grupo`, true);
    setNewName('');
  };

  const archive = (m: Member) => {
    update((d) => ({ ...d, members: d.members.map((x) => (x.id === m.id ? { ...x, status: 'archived' } : x)) }), `${m.name} quedó archivado`, true);
    setConfirm(null);
  };
  const restore = (m: Member) =>
    update((d) => ({ ...d, members: d.members.map((x) => (x.id === m.id ? { ...x, status: 'active' } : x)) }), `${m.name} volvió al grupo`);
  const purge = (m: Member) => {
    update((d) => {
      const r = purgeMember(m.id, d.expenses, d.payments);
      return { ...d, ...r, members: d.members.filter((x) => x.id !== m.id) };
    }, `${m.name} fue eliminado para siempre`);
    setConfirm(null);
  };

  const logout = signOut;
  const remoto = mode === 'remote';

  return (
    <div className="stack">
      <section className="card pad" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '14px 18px' }} aria-label="Tu cuenta">
        <Avatar member={me} size="lg" />
        <span className="row-main" style={{ minWidth: 160 }}>
          <strong style={{ fontSize: 16 }}>{data.session?.name}</strong>
          <span>{data.session?.email}</span>
        </span>
        <button className="btn danger" onClick={logout}>Cerrar sesión</button>
      </section>

      <div className="grid-2">
        <section className="card" style={{ paddingBottom: 16 }} aria-label="Integrantes">
          <div className="card-title">Integrantes</div>
          <div className="card-sub">Quienes participan en los gastos del grupo</div>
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
            // Con cuentas: solo se suma a quien ya tiene cuenta en Miru, por invitación.
            <BuscarEInvitar groupId={data.groupId} notify={notify} />
          ) : (
            <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); addMember(); }}>
              <label className="sr-only" htmlFor="new-member">Nombre de la persona</label>
              <input id="new-member" className="input" style={{ height: 44 }} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nombre de la persona" />
              <button className="btn primary" type="submit" disabled={!newName.trim()}>Agregar</button>
            </form>
          )}
        </section>

        {remoto && <InviteCard groupId={data.groupId} userId={data.profileId} notify={notify} />}
        {admin && <AdminCard crearCuenta={admin.crearCuenta} groupName={data.groupName} notify={notify} />}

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

        <section className="card" aria-label="Apariencia">
          <div className="card-title">Apariencia</div>
          <div className="card-sub">Paleta de colores de la app</div>
          <div className="themes">
            {THEMES.map((t) => (
              <button key={t.id} className="theme-btn" style={{ borderColor: data.theme === t.id ? t.primary : undefined }} aria-pressed={data.theme === t.id} aria-label={`Paleta ${t.name}`} onClick={() => update((d) => ({ ...d, theme: t.id }))}>
                <span className="swatch" style={{ background: t.bg }}>
                  <span style={{ width: 22, height: 22, borderRadius: 11, background: t.primary }} />
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: t.accent }} />
                </span>
                {t.name}
              </button>
            ))}
          </div>
        </section>

        <section className="card" style={{ paddingBottom: 16 }} aria-label="Grupo">
          <div className="card-title">Grupo</div>
          <label className="field" style={{ padding: '8px 0' }}>Nombre
            <input className="input" style={{ height: 44 }} value={data.groupName} onChange={(e) => update((d) => ({ ...d, groupName: e.target.value }))} />
          </label>
          <div className="row" style={{ justifyContent: 'space-between' }}><span style={{ color: 'var(--muted)' }}>Moneda</span><strong>Peso chileno (CLP)</strong></div>
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--muted)' }}>Datos</span>
            {!confirmReset ? (
              <button className="btn sm danger" onClick={() => setConfirmReset(true)}>{data.sample ? 'Borrar datos de ejemplo' : 'Borrar todos los gastos'}</button>
            ) : (
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn sm" onClick={() => setConfirmReset(false)}>Cancelar</button>
                <button className="btn sm danger-fill" onClick={() => {
                  update((d) => ({ ...d, expenses: [], payments: [], sample: false, members: d.members.filter((m) => m.id === d.meId) }), 'Listo, el grupo quedó vacío', true);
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
        </section>
      </div>

      {!remoto && <DatabaseCard />}

      {editCat && <CategoryEditor cat={editCat === 'new' ? null : editCat} onClose={() => setEditCat(null)} />}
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
      const c = await tableCounts(await getDb());
      if (alive) setCounts(c);
    }, 300);
    return () => { alive = false; window.clearTimeout(t); };
  }, [data]);

  const download = async () => {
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

/** Invitar a otra persona al grupo, justo debajo de los integrantes. */
function InviteCard({ groupId, userId, notify }: { groupId: string; userId: string; notify: (text: string) => void }) {
  return (
    <section className="card" style={{ paddingBottom: 16 }} aria-label="Invitar">
      <div className="card-title">Invitar al grupo</div>
      <div className="card-sub">Quien abra el enlace crea su cuenta y entra a este grupo. Vale 14 días.</div>
      <div style={{ paddingTop: 8 }}><InvitePanel groupId={groupId} userId={userId} notify={notify} /></div>
    </section>
  );
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Solo para administradores: crea la cuenta de otra persona. La persona recibe un correo para elegir
 * su contraseña (nadie más la conoce) y, si se marca, recibe en su sesión una invitación a este grupo.
 */
function AdminCard({ crearCuenta, groupName, notify }: {
  crearCuenta: (p: { name: string; email: string; invitarAlGrupo: boolean }) => Promise<string | void>;
  groupName: string;
  notify: (text: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sumar, setSumar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const enviar = async () => {
    if (!name.trim()) return setError('Escribe el nombre de la persona.');
    if (!EMAIL_OK.test(email.trim())) return setError('Revisa el correo, parece incompleto.');
    setBusy(true);
    setError('');
    const fallo = await crearCuenta({ name: name.trim(), email: email.trim(), invitarAlGrupo: sumar });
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
      <div className="card-sub">Crea la cuenta de otra persona. Le llega un correo para elegir su contraseña.</div>
      <form className="stack" style={{ gap: 10, paddingTop: 8 }} onSubmit={(e) => { e.preventDefault(); void enviar(); }} noValidate>
        <label className="field">Nombre
          <input className="input" style={{ height: 44 }} autoComplete="off" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Como aparecerá en los gastos" />
        </label>
        <label className="field">Correo
          <input className="input" style={{ height: 44 }} type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="nombre@correo.cl" />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600 }}>
          <input type="checkbox" checked={sumar} onChange={(e) => setSumar(e.target.checked)} style={{ width: 18, height: 18 }} />
          Invitarla también a «{groupName}»
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Creando…' : 'Crear cuenta y enviar correo'}</button>
      </form>
    </section>
  );
}
