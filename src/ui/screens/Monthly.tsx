import { useMemo, useState } from 'react';
import { clp, closedAverage, lastMonths, monthName, monthlySpend, personKey, type Category } from '../../core';
import type { Nav } from '../../App';
import { inScope, payersOf, useAccounts } from '../accounts';
import { CatTile, Face, Sheet } from '../common';
import { Icon } from '../Icon';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Monto corto para las columnas: 45.300 → "45k", 1.250.000 → "1,3M". */
const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(Math.round(n)));
const BAR = 128;

/**
 * Mes a mes: cuánto se gastó en cada uno de los últimos 12 meses (el de más a la derecha es el actual).
 * Por defecto suma tu parte de cada gasto, en todas tus cuentas; se puede sumar la parte de otras personas
 * (con todas, es el gasto total) y elegir una sola cuenta. Al tocar un mes se ve en qué se fue.
 */
export function Monthly({ nav }: { nav: Nav }) {
  const { accs } = useAccounts();
  const [acc, setAcc] = useState('all');
  const [who, setWho] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [filters, setFilters] = useState(false);

  const scope = inScope(accs, acc);
  const people = payersOf(scope);
  const meKeys = new Set(accs.map((a) => { const me = a.g.members.find((m) => m.id === a.g.meId); return me ? personKey(a.g.groupId, me) : ''; }));
  const chosen = (who ?? [...meKeys]).filter((k) => people.some((p) => p.key === k));
  const sel = new Set(chosen.length ? chosen : [...meKeys]);
  const onlyMe = [...sel].every((k) => meKeys.has(k));
  const everyone = people.length > 1 && people.every((p) => sel.has(p.key));

  const months = useMemo(() => lastMonths(nav.today), [nav.today]);
  const rows = useMemo(() => {
    const keyOf = new Map(scope.flatMap((a) => a.g.members.map((m) => [a.g.groupId + '|' + m.id, personKey(a.g.groupId, m)] as const)));
    return monthlySpend(scope.map((a) => ({ groupId: a.g.groupId, expenses: a.g.expenses })), months, (g, m) => sel.has(keyOf.get(g + '|' + m) ?? ''));
  }, [scope, months, [...sel].join()]);

  const current = months[months.length - 1];
  const month = picked && months.includes(picked) ? picked : current;
  const i = months.indexOf(month);
  const row = rows[i];
  const prev = i > 0 ? rows[i - 1] : null;
  const avg = closedAverage(rows);
  const max = Math.max(1, ...rows.map((r) => r.total));
  const isCurrent = month === current;
  const delta = prev && prev.total ? Math.round(((row.total - prev.total) / prev.total) * 100) : null;
  const day = Number(nav.today.slice(8, 10));

  // Los tipos de gasto se juntan por nombre entre cuentas, como en "Tu mes".
  const cats = useMemo(() => {
    const out = new Map<string, { cat?: Category; v: number }>();
    for (const a of scope) {
      for (const [catId, v] of Object.entries(row.byCategory)) {
        const cat = a.g.categories.find((c) => c.id === catId);
        if (!cat) continue;
        const k = cat.name.toLowerCase();
        out.set(k, { cat: out.get(k)?.cat ?? cat, v: (out.get(k)?.v ?? 0) + v });
      }
    }
    const known = [...out.values()].reduce((t, x) => t + x.v, 0);
    const list = [...out.values()];
    if (row.total - known > 0.5) list.push({ cat: undefined, v: row.total - known });
    return list.filter((x) => x.v > 0.5).sort((a, b) => b.v - a.v);
  }, [scope, row]);

  const what = onlyMe ? 'Tu parte' : everyone ? 'Gasto total' : 'Gasto elegido';
  const whoTxt = onlyMe ? 'Solo tú' : everyone ? 'Todos' : sel.size <= 2 ? people.filter((p) => sel.has(p.key)).map((p) => p.name).join(' y ') : `${sel.size} personas`;
  const faces = people.filter((p) => sel.has(p.key)).slice(0, 3);
  const accName = acc === 'all' ? 'Todas las cuentas' : accs.find((a) => a.g.groupId === acc)?.g.groupName ?? 'Cuenta';
  const toggle = (k: string) => {
    const next = new Set(sel);
    if (next.has(k)) next.delete(k); else next.add(k);
    setWho(next.size ? [...next] : null);
  };
  const range = `${cap(monthName(months[0])).slice(0, 3)} ${months[0].slice(0, 4)} – ${cap(monthName(current)).slice(0, 3)} ${current.slice(0, 4)}`;

  return (
    <div className="monthly">
      <div className="monthly-chips">
        <button type="button" className="chip-btn" aria-pressed={!onlyMe} onClick={() => setFilters(true)}>
          <span className="chip-faces">{faces.map((p) => <Face key={p.key} name={p.name} color={p.color} avatar={p.avatar} size="sm" />)}</span>
          {whoTxt}<Icon name="down" size={14} stroke={2.6} />
        </button>
        {accs.length > 1 && (
          <button type="button" className="chip-btn" aria-pressed={acc !== 'all'} onClick={() => setFilters(true)}>
            {accName}<Icon name="down" size={14} stroke={2.6} />
          </button>
        )}
      </div>

      <section className="card pad month-chart" aria-label="Gasto por mes">
        <div className="mc-label">{what} · {cap(monthName(month))}{isCurrent ? ' (en curso)' : ` ${month.slice(0, 4)}`}</div>
        <div className="mc-big">
          <strong>{clp(row.total)}</strong>
          {!isCurrent && delta !== null && (
            <span style={{ color: delta > 0 ? 'var(--bad-ink)' : 'var(--good-ink)' }}>{delta > 0 ? '▲' : delta < 0 ? '▼' : ''} {Math.abs(delta)}% vs {monthName(months[i - 1]).slice(0, 3)}</span>
          )}
        </div>
        <div className="mc-sub">
          {isCurrent
            ? `Vas en el día ${day}${prev ? ` · ${monthName(months[i - 1])} cerró en ${clp(prev.total)}` : ''}`
            : avg > 0 ? (row.total >= avg ? `${clp(row.total - avg)} sobre el promedio` : `${clp(avg - row.total)} bajo el promedio`) : ''}
        </div>

        <div className="mc-plot">
          {avg > 0 && <div className="mc-avg" style={{ bottom: 32 + Math.round((avg / max) * BAR) }} aria-hidden="true" />}
          <div className="mc-cols">
            {rows.map((r, k) => {
              const on = r.month === month;
              const cur = r.month === current;
              return (
                <button key={r.month} type="button" className={`mc-col${on ? ' on' : ''}${cur ? ' cur' : ''}`} aria-pressed={on}
                  aria-label={`${cap(monthName(r.month))} ${r.month.slice(0, 4)}: ${clp(r.total)}`} onClick={() => setPicked(r.month)}>
                  <span className="mc-val">{r.total ? short(r.total) : ''}</span>
                  <span className="mc-bar" style={{ height: Math.max(r.total ? 4 : 2, Math.round((r.total / max) * BAR)) }} />
                  <span className="mc-letter">{monthName(r.month)[0].toUpperCase()}</span>
                  <span className="mc-year">{k > 0 && r.month.endsWith('-01') ? r.month.slice(0, 4) : ''}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mc-foot">
          <span>{range}</span>
          {avg > 0 && <span className="mc-legend"><span aria-hidden="true" />promedio {clp(avg)}</span>}
        </div>
      </section>

      <section className="card pad month-cats" aria-label={`En qué se fue ${monthName(month)}`}>
        <div className="tu-mes-head">
          <h2>En qué se fue · {monthName(month)}</h2>
          <span>{row.count} {row.count === 1 ? 'gasto' : 'gastos'}</span>
        </div>
        {cats.length ? (
          <>
            <div className="mc-stack" aria-hidden="true">
              {cats.map((c, k) => <span key={k} style={{ width: `${(c.v / row.total) * 100}%`, background: c.cat?.color ?? '#9a9890' }} />)}
            </div>
            {cats.map((c, k) => (
              <div className="mc-cat" key={k}>
                <CatTile cat={c.cat} size={32} />
                <span className="mc-cat-name">{c.cat?.name ?? 'Sin categoría'}</span>
                <strong>{clp(c.v)}</strong>
              </div>
            ))}
            <button type="button" className="btn block" onClick={() => nav.showMonth(month, acc)}>Ver los gastos de {monthName(month)}<Icon name="right" size={16} /></button>
          </>
        ) : (
          <div className="empty">{isCurrent ? 'Aún no hay gastos este mes.' : `No hubo gastos en ${monthName(month)}.`}</div>
        )}
      </section>

      {filters && (
        <Sheet title="Qué sumar" label="Qué sumar" onClose={() => setFilters(false)}>
          {people.length > 1 && (
            <div className="fs-section">
              <div className="fs-row">
                <span className="fs-label">¿De quién?</span>
                <button type="button" className="btn link" onClick={() => setWho(everyone ? null : people.map((p) => p.key))}>{everyone ? 'Solo yo' : 'Elegir a todos'}</button>
              </div>
              <div className="face-picks">
                {people.map((p) => (
                  <button key={p.key} type="button" className="face-pick" aria-pressed={sel.has(p.key)} onClick={() => toggle(p.key)} style={{ opacity: sel.has(p.key) ? 1 : 0.5 }}>
                    <Face name={p.name} color={p.color} avatar={p.avatar} size="lg" />{p.name}
                  </button>
                ))}
              </div>
              <span className="hint">Se suma la parte que le toca a cada persona elegida. Con todos ves lo que se gastó en total.</span>
            </div>
          )}
          {accs.length > 1 && (
            <div className="fs-section">
              <span className="fs-label">Cuentas</span>
              <div className="acc-tiles">
                {[{ id: 'all', name: 'Todas', color: '#c9c7c0', tint: '#ffffff' }, ...accs.map((a) => ({ id: a.g.groupId, name: a.g.groupName, color: a.color, tint: a.tint }))].map((t) => (
                  <button key={t.id} type="button" className="acc-tile" aria-pressed={acc === t.id} onClick={() => setAcc(t.id)}
                    style={{ borderColor: acc === t.id ? (t.id === 'all' ? 'var(--primary)' : t.color) : undefined, background: acc === t.id ? t.tint : undefined }}>
                    <span className="filter-dot" style={{ background: t.color }} />
                    <span className="acc-tile-name">{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <button className="btn primary block" onClick={() => setFilters(false)}>Listo</button>
        </Sheet>
      )}
    </div>
  );
}
