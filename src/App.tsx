import { useEffect, useState } from 'react';
import { dayKey } from './core';
import { useStore } from './data/store';
import { Icon } from './ui/Icon';
import { themeById } from './ui/theme';
import { Login } from './ui/screens/Login';
import { Home } from './ui/screens/Home';
import { Expenses } from './ui/screens/Expenses';
import { Balances } from './ui/screens/Balances';
import { Settings } from './ui/screens/Settings';
import { AddExpense } from './ui/sheets/AddExpense';
import { InvitacionesRecibidas } from './ui/Invitaciones';
import { ExpenseDetail } from './ui/sheets/ExpenseDetail';
import { useAccounts } from './ui/accounts';
import { FilterButton, FilterSheet, isDefaultRange, monthRange, type Range } from './ui/Filters';

export type Screen = 'inicio' | 'gastos' | 'saldos' | 'ajustes';

const TABS: { id: Screen; name: string; icon: string }[] = [
  { id: 'inicio', name: 'Inicio', icon: 'home' },
  { id: 'gastos', name: 'Gastos', icon: 'list' },
  { id: 'saldos', name: 'Saldos', icon: 'scale' },
  { id: 'ajustes', name: 'Ajustes', icon: 'gear' },
];
const TITLES: Record<Screen, string> = { inicio: 'Inicio', gastos: 'Gastos', saldos: 'Saldos', ajustes: 'Ajustes' };

const screenFromHash = (): Screen => {
  const h = window.location.hash.replace('#/', '') as Screen;
  return h in TITLES ? h : 'inicio';
};

export interface Nav {
  today: string;
  go: (s: Screen) => void;
  /** Cuenta filtrada en Inicio, Gastos y Saldos ("all" = todas). */
  acc: string;
  setAcc: (id: string) => void;
  /** Fechas de Gastos y del resumen de Saldos (por defecto, el mes actual). */
  range: Range;
  openAdd: () => void;
  openEdit: (groupId: string, id: string) => void;
  openDetail: (groupId: string, id: string) => void;
}

const ACC_KEY = 'miru:filtro-cuenta';

export default function App() {
  const { data, toast, undo, dismissToast, grupos, theme: themeId } = useStore();
  const { accs, byId, multi } = useAccounts();
  const theme = themeById(themeId);
  const [today] = useState(() => dayKey(new Date()));
  const [screen, setScreen] = useState<Screen>(screenFromHash);
  const [sheet, setSheet] = useState<{ kind: 'add' } | { kind: 'edit'; groupId: string; id: string } | { kind: 'detail'; groupId: string; id: string } | null>(null);
  const [accPref, setAccPref] = useState(() => localStorage.getItem(ACC_KEY) ?? 'all');
  const [range, setRange] = useState<Range>(() => monthRange(today));
  const [showFilters, setShowFilters] = useState(false);
  // Si la cuenta guardada ya no está (te saliste del grupo), se vuelve a "todas".
  const acc = accPref !== 'all' && byId.has(accPref) ? accPref : 'all';
  const setAcc = (id: string) => { setAccPref(id); localStorage.setItem(ACC_KEY, id); };

  useEffect(() => {
    const onHash = () => setScreen(screenFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const r = document.documentElement.style;
    r.setProperty('--primary', theme.primary);
    r.setProperty('--bg', theme.bg);
    r.setProperty('--accent', theme.accent);
  }, [theme]);


  if (!data.session) return <><Login />{toast && <ToastView text={toast.text} canUndo={!!toast.undo} onUndo={undo} onClose={dismissToast} />}</>;

  const go = (s: Screen) => {
    window.location.hash = '/' + s;
    setScreen(s);
    window.scrollTo(0, 0);
  };
  const nav: Nav = {
    today, go, acc, setAcc, range,
    openAdd: () => setSheet({ kind: 'add' }),
    openEdit: (groupId, id) => setSheet({ kind: 'edit', groupId, id }),
    openDetail: (groupId, id) => setSheet({ kind: 'detail', groupId, id }),
  };
  const activeCount = data.members.filter((m) => m.status === 'active').length;
  // Inicio, Gastos y Saldos muestran todas las cuentas.
  const allAccounts = screen !== 'ajustes';
  const filtered = acc !== 'all' ? byId.get(acc) : undefined;
  const scopeLabel = filtered
    ? `${filtered.g.groupName} · ${filtered.g.members.filter((m) => m.status === 'active').length} personas`
    : multi ? `Todas tus cuentas · ${accs.length} cuentas` : `${data.groupName} · ${activeCount} personas`;
  const withDates = screen === 'gastos' || screen === 'saldos';
  const filterCount = (acc !== 'all' ? 1 : 0) + (withDates && !isDefaultRange(range, today) ? 1 : 0);
  const canFilter = allAccounts && (multi || withDates);
  const resultsLabel = screen === 'gastos' ? 'Ver movimientos' : screen === 'saldos' ? 'Ver saldos' : filtered ? `Ver ${filtered.g.groupName}` : 'Ver todas las cuentas';

  return (
    <div className="app">
      <nav className="side" aria-label="Secciones">
        <div className="brand">
          <span className="brand-mark"><Icon name="logo" /></span>
          <span><strong>Miru</strong><span>{multi ? `${accs.length} cuentas` : `${data.groupName} · ${activeCount} personas`}</span></span>
        </div>
        {TABS.map((t) => (
          <button key={t.id} className="nav-btn" aria-current={screen === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.icon} />{t.name}
          </button>
        ))}
        <button className="add-big" onClick={nav.openAdd}><Icon name="plus" />Agregar gasto</button>
      </nav>

      <main className="main">
        <div className="page">
          <header className="topbar">
            <div>
              <div className="kicker">{allAccounts ? scopeLabel : (data.session?.name ?? '')}</div>
              <h1>{TITLES[screen]}</h1>
            </div>
            <div className="topbar-actions">
              {canFilter && <FilterButton count={filterCount} onClick={() => setShowFilters(true)} />}
            </div>
          </header>

          {grupos && <InvitacionesRecibidas userId={data.profileId} onAceptada={(id) => grupos.cambiar(id)} />}

          {screen === 'inicio' && <Home nav={nav} />}
          {screen === 'gastos' && <Expenses nav={nav} />}
          {screen === 'saldos' && <Balances nav={nav} />}
          {screen === 'ajustes' && <Settings today={today} />}

          {data.sample && <p className="foot-note">Datos de ejemplo · puedes borrarlos en Ajustes</p>}
        </div>
      </main>

      {/* Celular: dos pestañas, el botón de agregar al centro y dos pestañas más. */}
      <nav className="tabbar" aria-label="Secciones">
        {TABS.slice(0, 2).map((t) => (
          <button key={t.id} className="tab" aria-current={screen === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.icon} size={22} />{t.name}
          </button>
        ))}
        <span className="tab-add-slot">
          <button className="tab-add" onClick={nav.openAdd} aria-label="Agregar gasto"><Icon name="plus" size={28} stroke={2.4} /></button>
        </span>
        {TABS.slice(2).map((t) => (
          <button key={t.id} className="tab" aria-current={screen === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.icon} size={22} />{t.name}
          </button>
        ))}
      </nav>

      {sheet?.kind === 'add' && <AddExpense nav={nav} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'edit' && <AddExpense nav={nav} groupId={sheet.groupId} editId={sheet.id} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'detail' && <ExpenseDetail groupId={sheet.groupId} id={sheet.id} nav={nav} onClose={() => setSheet(null)} />}
      {showFilters && (
        <FilterSheet
          accs={accs} acc={acc} onAcc={setAcc} today={today}
          range={withDates ? range : undefined} onRange={withDates ? setRange : undefined}
          results={resultsLabel} onClose={() => setShowFilters(false)}
        />
      )}
      {toast && <ToastView text={toast.text} canUndo={!!toast.undo} onUndo={undo} onClose={dismissToast} />}
    </div>
  );
}

function ToastView({ text, canUndo, onUndo, onClose }: { text: string; canUndo: boolean; onUndo: () => void; onClose: () => void }) {
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {canUndo ? <button onClick={onUndo}>Deshacer</button> : <button onClick={onClose} aria-label="Cerrar aviso">OK</button>}
    </div>
  );
}
