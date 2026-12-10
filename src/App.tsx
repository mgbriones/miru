import { useEffect, useState } from 'react';
import { BrandMark } from './ui/BrandMark';
import { dayKey } from './core';
import { useStore } from './data/store';
import { Icon } from './ui/Icon';
import { themeById } from './ui/theme';
import { Login } from './ui/screens/Login';
import { Home } from './ui/screens/Home';
import { Expenses } from './ui/screens/Expenses';
import { Balances } from './ui/screens/Balances';
import { Settings } from './ui/screens/Settings';
import { Monthly } from './ui/screens/Monthly';
import { AddExpense } from './ui/sheets/AddExpense';
import { InvitacionesRecibidas } from './ui/Invitaciones';
import { ExpenseDetail } from './ui/sheets/ExpenseDetail';
import { countMovements, inScope, payersOf, useAccounts } from './ui/accounts';
import { ALL_TIME, FilterButton, FilterSheet, isDefaultRange, monthRange, type Range } from './ui/Filters';

export type Screen = 'inicio' | 'gastos' | 'saldos' | 'ajustes' | 'mes';

const TABS: { id: Screen; name: string; icon: string }[] = [
  { id: 'inicio', name: 'Inicio', icon: 'home' },
  { id: 'gastos', name: 'Gastos', icon: 'list' },
  { id: 'saldos', name: 'Saldos', icon: 'scale' },
  { id: 'ajustes', name: 'Ajustes', icon: 'gear' },
];
const TITLES: Record<Screen, string> = { inicio: 'Inicio', gastos: 'Gastos', saldos: 'Saldos', ajustes: 'Ajustes', mes: 'Mes a mes' };
/** Mes a mes se abre desde Saldos: esa pestaña queda marcada. */
const tabOf = (s: Screen): Screen => (s === 'mes' ? 'saldos' : s);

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
  /** Fechas de Gastos y del resumen de Saldos (por defecto, todo el historial). */
  range: Range;
  /** Gastos: quién pagó ("all" = cualquiera); es la clave de payersOf. */
  payer: string;
  openAdd: () => void;
  openEdit: (groupId: string, id: string) => void;
  openDetail: (groupId: string, id: string) => void;
  /** Abre Gastos con ese mes (AAAA-MM) y esa cuenta. */
  showMonth: (month: string, acc: string) => void;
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
  const [range, setRange] = useState<Range>(ALL_TIME);
  const [showFilters, setShowFilters] = useState(false);
  const [payerPref, setPayer] = useState('all');
  // Si la cuenta guardada ya no está (te saliste del grupo), se vuelve a "todas".
  const acc = accPref !== 'all' && byId.has(accPref) ? accPref : 'all';
  const setAcc = (id: string) => { setAccPref(id); localStorage.setItem(ACC_KEY, id); };
  // Quién pagó: solo personas de las cuentas que se están viendo; si la elegida ya no está, vuelve a "todos".
  const payers = payersOf(inScope(accs, acc));
  const payer = payerPref !== 'all' && payers.some((p) => p.key === payerPref) ? payerPref : 'all';

  // Marca de tiempo cuando la app se ve con datos: sirve para medir cuánto demora en abrir.
  useEffect(() => { if (data.session) performance.mark('miru:lista'); }, [data.session]);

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


  if (!data.session) return <><Login />{toast && <ToastView text={toast.text} canUndo={!!(toast.undo || toast.undoFn)} onUndo={undo} onClose={dismissToast} />}</>;

  const go = (s: Screen) => {
    window.location.hash = '/' + s;
    setScreen(s);
    window.scrollTo(0, 0);
  };
  const nav: Nav = {
    today, go, acc, setAcc, range, payer,
    openAdd: () => setSheet({ kind: 'add' }),
    openEdit: (groupId, id) => setSheet({ kind: 'edit', groupId, id }),
    openDetail: (groupId, id) => setSheet({ kind: 'detail', groupId, id }),
    showMonth: (month, accId) => { setRange(monthRange(month + '-01')); setAcc(accId); setPayer('all'); go('gastos'); },
  };
  const activeCount = data.members.filter((m) => m.status === 'active').length;
  // Inicio, Gastos y Saldos muestran todas las cuentas.
  const allAccounts = screen !== 'ajustes' && screen !== 'mes';
  // Fechas solo en Gastos: Saldos muestra lo pendiente de todo el historial y el mes en curso.
  const withDates = screen === 'gastos';
  const filterCount = (acc !== 'all' ? 1 : 0) + (withDates && !isDefaultRange(range) ? 1 : 0) + (screen === 'gastos' && payer !== 'all' ? 1 : 0);
  const canFilter = allAccounts && (multi || withDates);

  return (
    <div className="app">
      <nav className="side" aria-label="Secciones">
        <div className="brand">
          <BrandMark />
          <span><strong>Miru</strong><span>{multi ? `${accs.length} cuentas` : `${data.groupName} · ${activeCount} personas`}</span></span>
        </div>
        {TABS.map((t) => (
          <button key={t.id} className="nav-btn" aria-current={tabOf(screen) === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.icon} />{t.name}
          </button>
        ))}
        <button className="add-big" onClick={nav.openAdd}><Icon name="plus" />Agregar gasto</button>
      </nav>

      <main className="main">
        <div className="page">
          <header className="topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              {screen === 'mes' && <button className="icon-btn back-btn" onClick={() => go('saldos')} aria-label="Volver a Saldos"><Icon name="left" size={22} stroke={2.6} /></button>}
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
          {screen === 'ajustes' && <Settings />}
          {screen === 'mes' && <Monthly nav={nav} />}

          {data.sample && <p className="foot-note">Datos de ejemplo · puedes borrarlos en Ajustes</p>}
        </div>
      </main>

      {/* Celular: dos pestañas, el botón de agregar al centro y dos pestañas más. */}
      <nav className="tabbar" aria-label="Secciones">
        {TABS.slice(0, 2).map((t) => (
          <button key={t.id} className="tab" aria-current={tabOf(screen) === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <Icon name={t.icon} size={22} />{t.name}
          </button>
        ))}
        <span className="tab-add-slot">
          <button className="tab-add" onClick={nav.openAdd} aria-label="Agregar gasto"><Icon name="plus" size={28} stroke={2.4} /></button>
        </span>
        {TABS.slice(2).map((t) => (
          <button key={t.id} className="tab" aria-current={tabOf(screen) === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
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
          payers={screen === 'gastos' ? payers : undefined} payer={payer} onPayer={setPayer}
          results={withDates ? countMovements(inScope(accs, acc), range, screen === 'gastos' ? payer : 'all') : undefined}
          onClose={() => setShowFilters(false)}
        />
      )}
      {toast && <ToastView text={toast.text} canUndo={!!(toast.undo || toast.undoFn)} onUndo={undo} onClose={dismissToast} />}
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
