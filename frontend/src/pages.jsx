import { useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Bell, ChevronDown, ClipboardList, Download, FileDown, FileSpreadsheet, IndianRupee, Package, Plus, Search, Sparkles, Upload, Users } from 'lucide-react';
import { activeProducts, between, dateLabel, expiry, forecastRows, invoice, money, number, productCategory, profit, revenue, shift, stock, sum, today } from './data';
import { exportExcel, exportPDF } from './exports';
import { AlertList, Badge, Empty, Graph, InventoryTable, ProductName, SectionHead, StockBadge, Table, inventoryAlerts, salesSeries } from './visuals';

export function Export({ name, title, headings, rows, notify, note }) {
  const [open, setOpen] = useState(false);
  async function save(format) {
    setOpen(false);
    try {
      if (format === 'excel') await exportExcel(name, headings, rows);
      else await exportPDF(name, title, headings, rows, note);
      notify('Report downloaded.');
    } catch { notify('The report could not be downloaded.', true); }
  }
  return <div className="popover-anchor"><button type="button" className="button secondary" aria-expanded={open} onClick={() => setOpen(!open)}><Download size={16} /> Export <ChevronDown size={13} /></button>{open && <><button type="button" aria-label="Close export menu" className="dismiss-popover" onClick={() => setOpen(false)} /><div className="popover export-popover"><button type="button" onClick={() => save('excel')}><FileSpreadsheet size={16} /> Excel workbook</button><button type="button" onClick={() => save('pdf')}><FileDown size={16} /> PDF document</button></div></>}</div>;
}

export function Period({ value, setValue }) {
  return <label className="button secondary date-select"><select aria-label="Reporting period" value={value} onChange={(event) => setValue(Number(event.target.value))}><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select><ChevronDown size={14} /></label>;
}

export const descriptions = {
  products: ['Products', 'Browse your catalog, track stock, and manage product batches.'],
  expiry: ['Expiry management', 'Prioritize expiring stock and reduce avoidable waste.'],
  sales: ['Sales', 'Track transactions, record sales, and download invoices.'],
  stock: ['Stock movements', 'Track every unit entering and leaving your inventory.'],
  suppliers: ['Suppliers', 'Manage supplier records, purchase orders, and deliveries.'],
  forecast: ['Demand forecasting', 'Use historical sales to anticipate demand and plan replenishment.'],
  reports: ['Analytics & reports', 'Measure revenue, gross profit, and the cost of inventory waste.'],
  alerts: ['Notifications', 'Review low stock, expiry warnings, and saved notifications.'],
  settings: ['Workspace settings', 'Manage workspace preferences and team access.'],
};

const titleCase = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const productExport = (rows, data) => rows.map((row) => [row.name, row.sku, productCategory(data, row), row.batch, row.barcode ?? '', row.quantity, row.price / 100, row.expires ?? '', expiry(row)]);
const productHeadings = ['Product', 'SKU', 'Category', 'Batch', 'Barcode', 'Units', 'Price (INR)', 'Expiry', 'Expiry status'];
const invoiceRows = (sale) => sale.items.map((item) => [item.name, item.sku, item.quantity, money(item.price, 2), money(item.price * item.quantity, 2)]);
export const downloadInvoice = (sale, demo) => exportPDF(invoice(sale), `${demo ? 'Sample invoice' : 'Invoice'} ${invoice(sale)}`, ['Product', 'SKU', 'Quantity', 'Unit price', 'Total'], [...invoiceRows(sale), ['', '', '', 'Grand total', money(revenue(sale), 2)]], `${dateLabel(sale.day)} | ${sale.customer || 'Walk-in customer'}`);

export function ProductsPage({ data, attention, setAttention, openProduct, notify, area }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const expiryPage = area === 'expiry';
  const modes = expiryPage ? ['All batches', 'Near expiry', 'Expired', 'Safe', 'No expiry'] : ['All batches', 'In stock', 'Low stock', 'Out of stock'];
  const filter = modes.includes(attention) ? attention : modes[0];
  const products = activeProducts(data);
  const matching = products.filter((product) => {
    const term = query.trim().toLowerCase();
    return (!category || product.categoryId === category) && (!term || [product.name, product.sku, product.batch, product.barcode].some((field) => field?.toLowerCase().includes(term))) &&
      (filter === modes[0] || (expiryPage ? expiry(product) === filter : filter === 'Low stock' ? product.quantity <= product.minimum && expiry(product) !== 'Expired' : stock(product) === filter && expiry(product) !== 'Expired'));
  });
  return <section className="card list-card">
    <SectionHead title={expiryPage ? 'Batch expiry register' : 'Product catalog'} description={`${matching.length} of ${products.length} active batches`} action={<Export name={expiryPage ? 'expiry-report' : 'inventory-report'} title={expiryPage ? 'Expiry report' : 'Inventory report'} headings={productHeadings} rows={productExport(matching, data)} notify={notify} note={data.workspace?.role === 'demo' ? 'Sample data' : undefined} />} />
    <div className="table-tools"><div className="tabs" aria-label="Status filters">{modes.map((mode) => <button type="button" key={mode} className={filter === mode ? 'selected' : ''} onClick={() => setAttention(mode)}>{mode}</button>)}</div><div className="filter-fields"><label className="inline-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, SKU or barcode…" aria-label="Search batches" /></label><select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{data.categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></div></div>
    {expiryPage ? <Table headers={['Product', 'Batch', 'Manufactured', 'Expiry date', 'Remaining units', 'Expiry status']} label="Batch expiry report" rows={matching.map((product) => <tr key={product.id}><td><button type="button" className="table-product" onClick={() => openProduct(product)}><ProductName product={product} data={data} /></button></td><td>{product.batch}</td><td>{dateLabel(product.manufactured)}</td><td>{dateLabel(product.expires)}</td><td>{number(product.quantity)}</td><td><StockBadge value={expiry(product)} /></td></tr>)} /> : <InventoryTable products={matching} data={data} openProduct={openProduct} />}
  </section>;
}

export function SalesPage({ data, setModal, period, notify, action }) {
  const sales = data.sales.filter((sale) => between(sale.day, period));
  const canManage = data.workspace?.role !== 'employee';
  return <><div className="small-stats card"><Metric label="Period revenue" value={money(sum(sales, revenue))} /><Metric label="Transactions" value={number(sales.length)} /><Metric label="Units sold" value={number(sum(sales, (sale) => sum(sale.items, (item) => item.quantity)))} />{canManage && <Metric label="Estimated gross profit" value={money(sum(sales, profit))} />}</div>
  <section className="card list-card"><SectionHead title="Sales ledger" description="Select a sale to view its invoice." action={<div className="actions">{canManage && <button type="button" className="button secondary" onClick={() => action('import')}><Upload size={16} /> Import CSV</button>}<Export name="sales-report" title="Sales report" headings={['Invoice', 'Date', 'Customer', 'Revenue (INR)']} rows={sales.map((sale) => [invoice(sale), sale.day, sale.customer, revenue(sale) / 100])} notify={notify} note={data.workspace?.role === 'demo' ? 'Sample data' : undefined} /></div>} /><Table label="Sales ledger" headers={['Invoice', 'Date', 'Customer', 'Items', 'Total', '']} rows={sales.map((sale) => <tr key={sale.id}><td><button type="button" className="mini-link" onClick={() => setModal({ type: 'invoice', sale })}>{invoice(sale)}</button></td><td>{dateLabel(sale.day)}</td><td>{sale.customer || 'Walk-in customer'}</td><td>{sum(sale.items, (item) => item.quantity)} units</td><td><strong>{money(revenue(sale), 2)}</strong></td><td><button type="button" className="icon-button" aria-label={`Download ${invoice(sale)}`} onClick={() => downloadInvoice(sale, data.workspace?.role === 'demo').catch(() => notify('Invoice could not be downloaded.', true))}><Download size={16} /></button></td></tr>)} /></section></>;
}

export function Metric({ label, value }) { return <span><IndianRupee size={16} /><span><small>{label}</small><strong>{value}</strong></span></span>; }

export function StockPage({ data }) {
  const [kind, setKind] = useState('');
  const rows = data.movements.filter((row) => !kind || row.kind === kind);
  return <section className="card list-card"><SectionHead title="Movement history" description="Latest 250 recorded stock movements." action={<select aria-label="Movement type" value={kind} onChange={(event) => setKind(event.target.value)}><option value="">All movements</option><option value="in">Stock in</option><option value="out">Stock out</option><option value="sale">Sales</option><option value="waste">Waste</option></select>} /><Table label="Stock movements" headers={['Date', 'Product batch', 'Movement', 'Change', 'Reason']} rows={rows.map((row) => {
    const product = data.products.find((entry) => entry.id === row.productId);
    return <tr key={row.id}><td>{dateLabel(row.createdAt)}</td><td><strong>{product?.name ?? 'Product'}</strong><small className="cell-sub">{product?.batch}</small></td><td><Badge tone={row.kind === 'in' ? 'green' : row.kind === 'waste' ? 'red' : 'neutral'}>{({ in: 'Stock in', out: 'Stock out', sale: 'Sale', waste: 'Waste' })[row.kind]}</Badge></td><td><span className={`delta ${row.delta > 0 ? 'positive' : ''}`}>{row.delta > 0 ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}{row.delta > 0 ? '+' : ''}{number(row.delta)}</span></td><td>{row.note}</td></tr>;
  })} /></section>;
}

export function SuppliersPage({ data, action, mutate, confirm }) {
  return <><section className="card list-card"><SectionHead title="Supplier directory" description={`${data.suppliers.length} supplier records`} /><Table label="Supplier directory" headers={['Supplier', 'Email', 'Phone', '']} rows={data.suppliers.map((supplier) => <tr key={supplier.id}><td><strong>{supplier.name}</strong></td><td>{supplier.email || '—'}</td><td>{supplier.phone || '—'}</td><td><button type="button" className="mini-link" onClick={() => action('supplier', { supplier })}>Edit</button></td></tr>)} /></section>
  <section className="card list-card"><SectionHead title="Purchase orders" description="Receiving an order adds its units to the linked batch." action={<button type="button" className="button secondary" onClick={() => action('order')}><Plus size={16} /> Purchase order</button>} /><Table label="Purchase orders" headers={['Order', 'Supplier', 'Product batch', 'Quantity', 'Expected', 'Status', '']} rows={data.orders.map((order) => {
    const product = data.products.find((entry) => entry.id === order.productId);
    return <tr key={order.id}><td className="mono">PO-{order.id.slice(0, 8).toUpperCase()}</td><td>{data.suppliers.find((item) => item.id === order.supplierId)?.name ?? '—'}</td><td>{product?.name ?? '—'}<small className="cell-sub">{product?.batch}</small></td><td>{number(order.quantity)}</td><td>{dateLabel(order.expected)}</td><td><Badge tone={order.status === 'open' ? 'orange' : order.status === 'received' ? 'green' : 'red'}>{titleCase(order.status)}</Badge></td><td>{order.status === 'open' && <div className="actions"><button type="button" className="mini-link" onClick={() => confirm('Receive purchase order?', 'The ordered units will be added to the selected batch.', () => mutate('orders', 'PATCH', { id: order.id, status: 'received' }, 'Order received.'))}>Receive</button><button type="button" className="mini-link muted" onClick={() => confirm('Cancel purchase order?', 'The order closes without changing stock.', () => mutate('orders', 'PATCH', { id: order.id, status: 'cancelled' }, 'Order cancelled.'))}>Cancel</button></div>}</td></tr>;
  })} /></section></>;
}

export function ForecastPage({ data, dark, action }) {
  const [horizon, setHorizon] = useState(14);
  const [selected, setSelected] = useState('');
  const forecasts = forecastRows(data, horizon);
  const trained = forecasts.filter((row) => row.result);
  const current = trained.find((row) => row.sku === selected) ?? trained[0];
  const demo = data.workspace?.role === 'demo';
  const end = today();
  return <><div className="info-strip"><span className="tile sky"><Sparkles size={19} /></span><div><strong>{demo ? 'Forecast trained on synthetic sample sales' : 'Forecast trained on your recorded sales'}</strong><p>Candidate models are compared on earlier weeks using mean absolute error. Stock coverage excludes batches expiring before the final forecast day.</p></div>{data.workspace?.role !== 'demo' && <button type="button" className="button secondary" onClick={() => action('import')}><Upload size={16} /> Import history</button>}</div>
  <section className="card list-card forecast-large"><SectionHead title={current ? `${current.name} outlook` : 'Projected daily demand'} description={current ? `${current.result.model} · Backtest MAE ${current.result.mae} units/day over ${current.result.evaluatedDays} days` : 'At least 28 observed days and five selling days per SKU are required.'} action={<div className="actions"><select aria-label="Forecast product" value={current?.sku ?? ''} onChange={(event) => setSelected(event.target.value)} disabled={!trained.length}>{!trained.length && <option value="">No trained products</option>}{trained.map((row) => <option key={row.sku} value={row.sku}>{row.name}</option>)}</select><select aria-label="Forecast horizon" value={horizon} onChange={(event) => setHorizon(Number(event.target.value))}><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option></select></div>} />{current ? <Graph labels={current.result.daily.map((_, index) => dateLabel(shift(end, index), { day: 'numeric', month: 'short' }))} series={[{ label: 'Predicted units', data: current.result.daily, color: '#2563eb' }]} dark={dark} currency={false} description={`Forecast daily units for ${current.name}`} /> : <Empty title="Not enough sales history" description="Record more sales or import a dated historical dataset." icon={Sparkles} />}</section>
  <section className="card list-card"><SectionHead title="Replenishment planner" description="Restock estimates account for forecast-eligible stock and the minimum stock target. Sales estimates use current selling prices." /><Table headers={['Product', 'Projected units', 'Projected sales', 'Eligible units', 'Stock cover', 'Restock', 'Movement', 'Backtest MAE']} label="Demand and replenishment" rows={forecasts.map((product) => <tr key={product.sku}><td><button className="table-product" type="button" disabled={!product.result} onClick={() => setSelected(product.sku)}><ProductName product={product} data={data} /></button></td><td>{product.result?.demand ?? '—'}</td><td>{product.result ? money(product.result.demand * product.price) : '—'}</td><td>{product.available}</td><td>{product.result?.daysCover != null ? `${product.result.daysCover} days` : '—'}</td><td><strong>{product.result?.restock ?? '—'}</strong></td><td><StockBadge value={product.result?.movement ?? 'Insufficient history'} /></td><td>{product.result ? `${product.result.mae} units/day` : '—'}</td></tr>)} /></section></>;
}

export function ReportsPage({ data, period, dark, notify }) {
  const ledger = data.sales.filter((sale) => between(sale.day, period));
  const waste = data.movements.filter((row) => row.kind === 'waste' && between(row.createdAt.slice(0, 10), period));
  const byCategory = new Map(), byProduct = new Map();
  for (const sale of ledger) for (const item of sale.items) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.price * item.quantity);
    const record = byProduct.get(item.sku) ?? { name: item.name, sku: item.sku, units: 0, revenue: 0, profit: 0 };
    record.units += item.quantity; record.revenue += item.quantity * item.price; record.profit += item.quantity * (item.price - item.cost); byProduct.set(item.sku, record);
  }
  const revenueRows = [...byProduct.values()].sort((first, second) => second.revenue - first.revenue);
  const cats = [...byCategory].sort((first, second) => second[1] - first[1]).slice(0, 10);
  const labels = salesSeries(data.sales, period);
  const sample = data.workspace?.role === 'demo' ? 'Sample data' : undefined;
  return <><div className="small-stats card"><Metric label="Revenue" value={money(sum(ledger, revenue))} /><Metric label="Gross profit" value={money(sum(ledger, profit))} /><Metric label="Sellable inventory value" value={money(sum(activeProducts(data).filter((row) => expiry(row) !== 'Expired'), (row) => row.quantity * row.cost))} /><Metric label="Recorded wastage cost" value={money(sum(waste, (row) => Math.abs(row.delta) * row.cost))} /></div>
  <div className="report-grid"><section className="card list-card forecast-large"><SectionHead title="Revenue trend" description="Revenue for the selected period." />{ledger.length ? <Graph labels={labels.labels} series={[{ label: 'Revenue', data: labels.totals, color: '#2563eb' }]} dark={dark} description="Revenue trend" /> : <Empty />}</section><section className="card list-card forecast-large"><SectionHead title="Sales by category" description="Top categories by revenue." />{cats.length ? <Graph labels={cats.map(([name]) => name)} series={[{ label: 'Revenue', data: cats.map(([, total]) => total), color: '#5c83f3' }]} mode="bar" dark={dark} description="Sales by category" /> : <Empty />}</section></div>
  <section className="card list-card"><SectionHead title="Product performance" description="Gross profit excludes taxes and operating expenses. Wastage uses the latest 250 recorded stock movements." action={<Export name="product-performance" title="Product performance" headings={['Product', 'SKU', 'Units', 'Revenue (INR)', 'Gross profit (INR)']} rows={revenueRows.map((row) => [row.name, row.sku, row.units, row.revenue / 100, row.profit / 100])} notify={notify} note={sample} />} /><Table label="Product performance" headers={['Product', 'SKU', 'Units', 'Revenue', 'Gross profit']} rows={revenueRows.map((row) => <tr key={row.sku}><td><strong>{row.name}</strong></td><td>{row.sku}</td><td>{number(row.units)}</td><td>{money(row.revenue)}</td><td>{money(row.profit)}</td></tr>)} /></section></>;
}

export function AlertsPage({ data, openProduct, mutate }) {
  const [filter, setFilter] = useState('All alerts');
  const alerts = inventoryAlerts(activeProducts(data));
  const shown = alerts.filter((row) => filter === 'All alerts' || (filter === 'Stock' ? row.label.includes('stock') : !row.label.includes('stock')));
  return <><section className="card list-card"><SectionHead title="Active inventory alerts" description="Calculated from current batch quantities and expiry dates." action={<select aria-label="Alert type" value={filter} onChange={(event) => setFilter(event.target.value)}><option>All alerts</option><option>Stock</option><option>Expiry</option></select>} /><AlertList alerts={shown} openProduct={openProduct} /></section>{data.workspace?.role !== 'demo' && <section className="card list-card"><SectionHead title="Notification history" description="The latest 40 saved notifications." /><Table label="Notification history" headers={['Notification', 'Date', 'Status', '']} empty={<Empty title="No saved notifications" description="New low-stock and expiry alerts are saved periodically." icon={Bell} />} rows={data.alerts.map((notice) => <tr key={notice.id}><td><strong>{notice.subject}</strong><small className="cell-sub">{notice.body}</small></td><td>{dateLabel(notice.createdAt)}</td><td><Badge tone={notice.readId ? 'neutral' : 'sky'}>{notice.readId ? 'Read' : 'New'}</Badge></td><td>{!notice.readId && <button type="button" className="mini-link" onClick={() => mutate('notifications', 'PATCH', { id: notice.id }, 'Notification marked as read.').catch(() => {})}>Mark as read</button>}</td></tr>)} /></section>}</>;
}

export function SettingsPage({ data, auth, action }) {
  const admin = data.workspace?.role === 'admin';
  return <><section className="card list-card"><SectionHead title="Workspace profile" description="Your inventory and team records are isolated to this workspace." action={admin && <button type="button" className="button secondary" onClick={() => action('settings')}>Edit settings</button>} /><div className="settings-detail"><span><small>Workspace</small><strong>{data.workspace?.name ?? '—'}</strong></span><span><small>Access level</small><strong>{titleCase(data.workspace?.role ?? 'demo')}</strong></span><span><small>Account</small><strong>{auth?.email ?? 'Sample workspace'}</strong></span>{admin && <span><small>Stock alert email</small><strong>{data.workspace.alertEmail || 'Not configured'}</strong></span>}</div></section>
  {(admin || data.workspace?.role === 'demo') && <section className="card list-card"><SectionHead title="Team access" description="Assign Admin, Manager, or Employee permissions to verified accounts." action={<button type="button" className="button secondary" onClick={() => action('member')}><Users size={16} /> Add member</button>} /><Table label="Workspace members" headers={['Member', 'Email', 'Role', 'Status', '']} empty={<Empty title="Team access requires a live workspace" description="Sign in and create a workspace to add team members." icon={Users} />} rows={data.members.map((member) => <tr key={member.id}><td><strong>{member.name}</strong></td><td>{member.email}</td><td><Badge tone={member.role === 'admin' ? 'sky' : 'neutral'}>{titleCase(member.role)}</Badge></td><td>{member.disabled ? 'Revoked' : member.identityId ? 'Active' : 'Pending signup'}</td><td>{member.id !== data.workspace.memberId && <button type="button" className="mini-link" onClick={() => action('member', { member })}>{member.disabled ? 'Restore access' : 'Change role'} <ArrowRight size={13} /></button>}</td></tr>)} /></section>}</>;
}
