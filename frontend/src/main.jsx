import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getUser, handleAuthCallback, logout, onAuthChange } from '@netlify/identity';
import { ArrowDownUp, ArrowRight, Bell, Building2, CalendarDays, ChartNoAxesCombined, Check, ChevronDown, ChevronsUpDown, Clock3, LayoutDashboard, LogIn, LogOut, Menu, Moon, Package, Plus, Search, Settings, ShoppingCart, Sparkles, Sun, Truck, X } from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { ActionDialog, AuthDialog, Dialog } from './dialogs';
import { activeProducts, blankData, dateWindow, forecastRows, makeDemo, profit, revenue, sum } from './data';
import { AlertsPage, Export, ForecastPage, Period, ProductsPage, ReportsPage, SalesPage, SettingsPage, StockPage, SuppliersPage, descriptions } from './pages';
import { Dashboard, Empty, ProductName, inventoryAlerts } from './visuals';

const routes = { dashboard: '/', products: '/products', stock: '/stock', expiry: '/expiry', sales: '/sales', suppliers: '/suppliers', forecast: '/forecast', reports: '/reports', settings: '/settings', alerts: '/notifications' };
const currentPage = () => Object.keys(routes).find((key) => routes[key] === location.pathname.replace(/\/$/, '') || (key === 'dashboard' && location.pathname === '/')) ?? 'dashboard';
const menu = [
  { title: 'WORKSPACE', rows: [['dashboard', 'Dashboard', LayoutDashboard], ['products', 'Products', Package], ['stock', 'Stock movements', ArrowDownUp], ['expiry', 'Expiry management', Clock3], ['sales', 'Sales', ShoppingCart], ['suppliers', 'Suppliers', Truck]] },
  { title: 'INTELLIGENCE', rows: [['forecast', 'Demand forecast', Sparkles], ['reports', 'Analytics & reports', ChartNoAxesCombined]] },
];
const managerOnly = ['suppliers', 'forecast', 'reports'];
const demo = makeDemo();
const initials = (name) => name?.trim().split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'RW';
const getPreference = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const setPreference = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

async function api(resource, { workspace, method = 'GET', values } = {}) {
  const suffix = workspace ? `?workspace=${encodeURIComponent(workspace)}` : '';
  const response = await fetch(`/api/inventory/${resource}${suffix}`, { method, credentials: 'same-origin', cache: 'no-store', ...(values ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) } : {}) });
  let body;
  try { body = await response.json(); } catch { throw new Error('The inventory service is not available right now.'); }
  if (!response.ok) throw new Error(body.error || 'The request failed.');
  return body;
}

function GlobalSearch({ data, close, openProduct, navigate }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const products = activeProducts(data).filter((product) => !term || [product.name, product.sku, product.barcode, product.batch].some((field) => field?.toLowerCase().includes(term))).slice(0, 7);
  const pages = Object.entries(descriptions).filter(([key, [label]]) => (!managerOnly.includes(key) || data.workspace?.role !== 'employee') && term && label.toLowerCase().includes(term));
  return <Dialog title="Search SmartStock" description="Find product names, SKUs, barcodes, or workspace pages." close={close}><label className="inline-search command-input"><Search size={18} /><input autoFocus value={query} placeholder="Search your workspace…" onChange={(event) => setQuery(event.target.value)} aria-label="Search your workspace" onKeyDown={(event) => { if (event.key === 'Enter' && products[0]) openProduct(products[0]); }} /></label><div className="search-results">{products.map((product) => <button type="button" key={product.id} onClick={() => openProduct(product)}><ProductName product={product} data={data} /><ArrowRight size={15} /></button>)}{pages.map(([key, [label]]) => <button type="button" key={key} onClick={() => { navigate(key); close(); }}>{label}<ArrowRight size={15} /></button>)}{!products.length && !pages.length && <Empty title="No results" description="Try a product name or SKU." icon={Search} />}</div></Dialog>;
}

function App() {
  const [page, setPage] = useState(currentPage);
  const [dark, setDark] = useState(() => getPreference('smartstock-theme') === 'dark');
  const [auth, setAuth] = useState(null);
  const [data, setData] = useState(demo);
  const [load, setLoad] = useState(false);
  const [dataError, setDataError] = useState('');
  const [modal, setModal] = useState(null);
  const [periodDays, setPeriodDays] = useState(30);
  const [attention, setAttention] = useState('');
  const [toast, setToast] = useState(null);
  const [workMenu, setWorkMenu] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountMenu, setAccountMenu] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const authId = useRef(null);
  const requestSequence = useRef(0);
  const workspaceKey = useRef('');
  const toastTimer = useRef(null);

  const employee = data.workspace?.role === 'employee';
  const sample = data.workspace?.role === 'demo';
  const visiblePage = employee && managerOnly.includes(page) ? 'dashboard' : page;
  const period = dateWindow(periodDays);
  const forecasts = useMemo(() => employee ? [] : forecastRows(data), [data, employee]);
  const alerts = inventoryAlerts(activeProducts(data));
  const navigate = (target) => { if (location.pathname !== routes[target]) history.pushState({}, '', routes[target]); setPage(target); setMobileMenu(false); setAccountMenu(false); window.scrollTo({ top: 0, behavior: 'instant' }); };
  const quickNavigate = (target) => { setAttention(''); navigate(target); };
  const close = () => setModal(null);
  function notify(message, error = false) { clearTimeout(toastTimer.current); setToast({ message, error }); toastTimer.current = setTimeout(() => setToast(null), 5000); }

  async function refresh(workspace = workspaceKey.current, retry = true) {
    const sequence = ++requestSequence.current;
    setLoad(true); setDataError('');
    try {
      const state = await api('state', { workspace });
      if (sequence !== requestSequence.current) return;
      workspaceKey.current = state.workspace?.id ?? '';
      if (workspaceKey.current) setPreference('smartstock-workspace', workspaceKey.current);
      setData({ ...blankData, ...state });
    } catch (error) {
      if (sequence !== requestSequence.current) return;
      if (workspace && retry && /access denied/.test(error.message)) { workspaceKey.current = ''; await refresh('', false); return; }
      setDataError(error.message);
    } finally { if (sequence === requestSequence.current) setLoad(false); }
  }

  function changeSession(user) {
    if ((user?.id ?? null) === authId.current) { setAuth(user ?? null); return Promise.resolve(); }
    authId.current = user?.id ?? null;
    requestSequence.current++;
    setAuth(user ?? null);
    if (user) { setData(blankData); workspaceKey.current = getPreference('smartstock-workspace') ?? ''; return refresh(workspaceKey.current); }
    workspaceKey.current = ''; setLoad(false); setDataError(''); setData(demo);
    return Promise.resolve();
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const callback = await handleAuthCallback();
        if (!active) return;
        if (callback?.type === 'invite') { setModal({ type: 'auth', mode: 'invite', token: callback.token }); return; }
        if (callback?.type === 'recovery') { setModal({ type: 'auth', mode: 'recovery' }); return; }
        await changeSession(callback?.user ?? await getUser());
      } catch { if (active) notify('The account link could not be used. Sign in or request a new link.', true); }
      finally { if (active) setInitializing(false); }
    })();
    const unsubscribe = onAuthChange((event, user) => {
      if (event === 'LOGOUT') changeSession(null);
      if (event === 'USER_UPDATED' || event === 'TOKEN_REFRESH') { if (user?.id === authId.current) setAuth(user); }
    });
    const pop = () => { setPage(currentPage()); setAttention(''); };
    const shortcut = (event) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setModal({ type: 'search' }); } };
    window.addEventListener('popstate', pop); window.addEventListener('keydown', shortcut);
    return () => { active = false; unsubscribe(); window.removeEventListener('popstate', pop); window.removeEventListener('keydown', shortcut); clearTimeout(toastTimer.current); };
  }, []);

  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; setPreference('smartstock-theme', dark ? 'dark' : 'light'); }, [dark]);

  const openProduct = (product) => setModal({ type: 'detail', product });
  function action(type, values = {}) {
    if (!auth) setModal({ type: 'auth', fromDemo: true });
    else if (!data.workspace && type !== 'workspace') setModal({ type: 'workspace' });
    else setModal({ type, ...values });
  }
  const confirm = (title, description, run) => { if (!auth) action('workspace'); else setModal({ type: 'confirm', title, description, run }); };
  async function mutate(resource, method, values, message) {
    const workspace = workspaceKey.current;
    try {
      const result = await api(resource, { workspace, method, values });
      await refresh(workspace);
      const updated = resource === 'sales' ? result : null;
      if (updated) { close(); navigate('sales'); } else close();
      notify(message);
      return result;
    } catch (error) { if (resource === 'notifications') notify(error.message, true); throw error; }
  }
  async function createWorkspace(values) {
    const workspace = await api('workspaces', { method: 'POST', values });
    await refresh(workspace.id); close(); navigate('dashboard'); notify('Your workspace is ready.');
  }
  async function signOut() {
    try { await logout(); await changeSession(null); setAccountMenu(false); close(); navigate('dashboard'); notify('You’re back in the sample workspace.'); }
    catch { notify('Unable to sign out. Try again.', true); }
  }

  const title = visiblePage === 'dashboard' ? 'Dashboard' : descriptions[visiblePage][0];
  const description = visiblePage === 'dashboard' ? 'Here’s what’s happening across your inventory today.' : descriptions[visiblePage][1];
  const primary = { dashboard: ['Add product', 'product'], products: ['Add product', 'product'], stock: ['Adjust stock', 'movement'], sales: ['Record sale', 'sale'], suppliers: ['Add supplier', 'supplier'] }[visiblePage];
  const showPrimary = primary && !(employee && ['dashboard', 'products'].includes(visiblePage));
  const sections = { products: ProductsPage, expiry: ProductsPage, sales: SalesPage, stock: StockPage, suppliers: SuppliersPage, forecast: ForecastPage, reports: ReportsPage, alerts: AlertsPage, settings: SettingsPage };
  const Page = sections[visiblePage];
  const countAlerts = alerts.length;

  return <div className="app-shell">
    {mobileMenu && <button type="button" className="mobile-overlay" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />}
    <aside className={`sidebar ${mobileMenu ? 'mobile-open' : ''}`} aria-label="Sidebar">
      <button type="button" className="brand" onClick={() => quickNavigate('dashboard')}><img src="/smartstock.svg" alt="" width="37" height="37" /><span>SmartStock <b>AI</b><small>INVENTORY INTELLIGENCE</small></span></button>
      <div className="workspace-switch popover-anchor"><button type="button" className="workspace-button" aria-expanded={workMenu} onClick={() => setWorkMenu(!workMenu)}><span className="workspace-icon"><Building2 size={17} /></span><span><strong>{data.workspace?.name ?? 'Your workspace'}</strong><small>{sample ? 'Demo workspace' : data.workspace?.role ? `${data.workspace.role[0].toUpperCase()}${data.workspace.role.slice(1)} access` : 'No workspace selected'}</small></span><ChevronsUpDown size={15} /></button>{workMenu && <><button type="button" aria-label="Close workspace menu" className="dismiss-popover" onClick={() => setWorkMenu(false)} /><div className="popover workspace-popover">{auth ? <>{data.workspaces.map((workspace) => <button type="button" key={workspace.id} onClick={() => { setWorkMenu(false); if (workspace.id !== workspaceKey.current) { setData(blankData); refresh(workspace.id); } }}><Building2 size={16} /> {workspace.name}{workspace.id === workspaceKey.current && <Check size={14} />}</button>)}<button type="button" onClick={() => { setWorkMenu(false); action('workspace'); }}><Plus size={16} /> Create workspace</button></> : <button type="button" onClick={() => { setWorkMenu(false); setModal({ type: 'auth' }); }}><LogIn size={16} /> Sign in to your workspace</button>}</div></>}</div>
      <nav className="side-nav" aria-label="Main navigation">{menu.map(({ title: group, rows }) => <div className="nav-group" key={group}><div className="nav-title">{group}</div>{rows.filter(([key]) => !employee || !managerOnly.includes(key)).map(([key, label, Icon]) => <a href={routes[key]} key={key} aria-current={visiblePage === key ? 'page' : undefined} className={`nav-row ${visiblePage === key ? 'active' : ''}`} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); quickNavigate(key); }}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{key === 'expiry' && alerts.some((row) => row.label.includes('expiry') || row.label === 'Expired') && <i className="nav-indicator" />}{key === 'forecast' && <span className="nav-ai">AI</span>}</a>)}</div>)}</nav>
      <div className="sidebar-bottom"><a href={routes.settings} aria-current={visiblePage === 'settings' ? 'page' : undefined} className={`nav-row ${visiblePage === 'settings' ? 'active' : ''}`} onClick={(event) => { event.preventDefault(); quickNavigate('settings'); }}><Settings size={18} strokeWidth={1.8} /><span>Settings</span></a><div className="account popover-anchor"><button type="button" className="account-button" aria-expanded={accountMenu} onClick={() => setAccountMenu(!accountMenu)}><span className="avatar">{initials(auth?.name ?? auth?.email ?? 'Store Admin')}</span><span><strong>{auth?.name ?? (auth ? auth.email.split('@')[0] : 'Store Admin')}</strong><small>{auth ? auth.email : 'Sample account'}</small></span><ChevronDown size={15} /></button>{accountMenu && <><button type="button" className="dismiss-popover" aria-label="Close account menu" onClick={() => setAccountMenu(false)} /><div className="popover account-popover"><button type="button" onClick={() => quickNavigate('settings')}><Settings size={16} /> Workspace settings</button><button type="button" onClick={() => { setAccountMenu(false); if (auth) signOut(); else setModal({ type: 'auth' }); }}>{auth ? <LogOut size={16} /> : <LogIn size={16} />}{auth ? 'Sign out' : 'Sign in'}</button></div></>}</div></div>
    </aside>
    <div className="main-shell"><header className="topbar"><div className="breadcrumb"><button className="icon-button nav-toggle" type="button" aria-label="Open navigation" onClick={() => setMobileMenu(true)}><Menu size={21} /></button><span>Workspace</span><span className="breadcrumb-divider">/</span><strong>{title}</strong></div><div className="top-tools"><button type="button" className="global-search" onClick={() => setModal({ type: 'search' })} aria-label="Search SmartStock"><Search size={17} /><span>Search anything...</span><kbd>Ctrl K</kbd></button><span className="top-divider" /><button type="button" className="icon-button theme-toggle" title={dark ? 'Use light theme' : 'Use dark theme'} aria-label={dark ? 'Use light theme' : 'Use dark theme'} onClick={() => setDark(!dark)}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button><button type="button" className="icon-button bell-button" aria-label={`Notifications, ${countAlerts} active alerts`} onClick={() => quickNavigate('alerts')}><Bell size={20} />{countAlerts > 0 && <i />}</button></div></header>
      <main className="content" id="main-content">
        <div className="page-heading"><div>{visiblePage === 'dashboard' && <div className="eyebrow"><span /> INVENTORY OVERVIEW</div>}<h1>{title}</h1><p>{description}</p></div><div className="page-actions">{['dashboard', 'sales', 'reports'].includes(visiblePage) && <div className="with-icon"><CalendarDays size={16} /><Period value={periodDays} setValue={setPeriodDays} /></div>}{visiblePage === 'dashboard' && <Export name="dashboard-summary" title="Inventory dashboard summary" headings={['Metric', 'Value']} rows={[['Active batches', activeProducts(data).length], ['Available stock', sum(activeProducts(data).filter((row) => !row.expires || row.expires >= period[1]), (row) => row.quantity)], ['Period revenue (INR)', sum(data.sales.filter((sale) => sale.day >= period[0] && sale.day <= period[1]), revenue) / 100], ...(!employee ? [['Period gross profit (INR)', sum(data.sales.filter((sale) => sale.day >= period[0] && sale.day <= period[1]), profit) / 100]] : [])]} notify={notify} note={sample ? 'Sample data' : undefined} />}{showPrimary && <button type="button" className="button primary" onClick={() => action(primary[1])}><Plus size={18} /> {primary[0]}</button>}</div></div>
        {auth && load && !data.workspace ? <div className="loading-grid" aria-label="Loading workspace" aria-busy="true"><span /><span /><span /><span /><span /></div> : dataError && !data.workspace ? <section className="card"><Empty title="Could not load your workspace" description={dataError} action={<button type="button" className="button primary" onClick={() => refresh()}>Try again</button>} /></section> : auth && !data.workspace ? <section className="card"><Empty title="Create your inventory workspace" description="Add a workspace to manage your products, track stock, and invite your team." icon={Building2} action={<button type="button" className="button primary" onClick={() => action('workspace')}><Plus size={17} /> Create workspace</button>} /></section> : <>
          {dataError && <div className="notice" role="alert">{dataError} <button type="button" className="mini-link" onClick={() => refresh()}>Retry</button></div>}
          {data.salesLimited && ['dashboard', 'sales', 'reports', 'forecast'].includes(visiblePage) && <div className="notice" role="status">Showing the latest 1,500 sales. Older transactions are excluded from these calculations.</div>}
          {visiblePage === 'dashboard' ? <Dashboard data={data} period={period} dark={dark} forecasts={forecasts} navigate={navigate} openProduct={openProduct} setAttention={setAttention} /> : <Page key={visiblePage} area={visiblePage} data={data} attention={attention} setAttention={setAttention} openProduct={openProduct} notify={notify} setModal={setModal} period={period} dark={dark} action={action} mutate={mutate} confirm={confirm} auth={auth} />}
        </>}
        <footer className="main-footer"><span>SmartStock AI <i /> Inventory intelligence</span>{sample && !initializing && <button type="button" className="mini-link" onClick={() => setModal({ type: 'auth' })}>Sign in to your workspace <ArrowRight size={14} /></button>}</footer>
      </main>
    </div>
    {modal?.type === 'auth' ? <AuthDialog key={`auth-${modal.mode ?? 'login'}`} modal={modal} close={close} onSession={async (user) => { await changeSession(user); close(); notify('Signed in.'); }} /> : modal?.type === 'search' ? <GlobalSearch data={data} close={close} openProduct={openProduct} navigate={quickNavigate} /> : modal && <ActionDialog key={modal.type} modal={modal} data={data} auth={auth} close={close} action={action} mutate={mutate} createWorkspace={createWorkspace} confirm={confirm} notify={notify} />}
    {toast && <div className={`toast ${toast.error ? 'toast-error' : ''}`} role="status">{toast.error ? <X size={18} /> : <Check size={18} />}<span>{toast.message}</span><button className="icon-button" type="button" aria-label="Dismiss message" onClick={() => setToast(null)}><X size={16} /></button></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
