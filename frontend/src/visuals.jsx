import { useEffect, useRef } from 'react';
import { Chart, CategoryScale, LinearScale, LineController, LineElement, PointElement, BarController, BarElement, Tooltip, Filler } from 'chart.js';
import { Apple, Archive, ArrowRight, ArrowUpRight, Bell, Boxes, CalendarDays, CircleAlert, Clock3, Coffee, Droplets, Ellipsis, IndianRupee, Layers3, Package, PackageOpen, Sparkles, Wheat } from 'lucide-react';
import { activeProducts, between, dateLabel, daysBetween, dateWindow, expiry, money, number, productCategory, profit, revenue, shift, stock, sum, today } from './data';

Chart.register(CategoryScale, LinearScale, LineController, LineElement, PointElement, BarController, BarElement, Tooltip, Filler);

export const productLooks = [
  { icon: Droplets, color: 'sky' }, { icon: Wheat, color: 'orange' }, { icon: Coffee, color: 'purple' },
  { icon: Package, color: 'peach' }, { icon: Apple, color: 'green' }, { icon: Archive, color: 'sky' },
];

export function Badge({ children, tone }) { return <span className={`badge ${tone ?? 'neutral'}`}><span />{children}</span>; }
export const badgeTone = (status) => ['In stock', 'Safe', 'received', 'Fast-moving'].includes(status) ? 'green' : ['Near expiry', 'Low stock', 'open', 'Slow-moving'].includes(status) ? 'orange' : ['Expired', 'Out of stock', 'cancelled'].includes(status) ? 'red' : 'neutral';
export function StockBadge({ value }) { return <Badge tone={badgeTone(value)}>{value}</Badge>; }

export function ProductName({ product, data }) {
  const category = productCategory(data, product);
  const slot = ['Dairy & Eggs', 'Grains & Staples', 'Beverages', 'Packaged Foods', 'Fruits & Vegetables', 'Household'].indexOf(category);
  const { icon: Icon, color } = productLooks[slot < 0 ? Math.max(0, data.categories.findIndex(({ name }) => name === category)) % productLooks.length : slot];
  return <div className="product-name"><span className={`tile ${color}`}><Icon size={17} strokeWidth={1.85} /></span><span><strong>{product.name}</strong><small>{product.sku}</small></span></div>;
}

export function Empty({ title = 'Nothing to show yet', description = 'Records appear here as you add them.', icon: Icon = PackageOpen, action }) {
  return <div className="empty"><span className="tile sky"><Icon size={22} /></span><strong>{title}</strong><p>{description}</p>{action}</div>;
}

export function SectionHead({ title, description, action }) {
  return <div className="section-head"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>;
}

export function Table({ headers, rows, empty, label }) {
  return rows.length ? <div className="table-scroll"><table aria-label={label}><thead><tr>{headers.map((header, index) => <th key={`${header}-${index}`} scope="col">{header}</th>)}</tr></thead><tbody>{rows}</tbody></table></div> : (empty ?? <Empty />);
}

const compact = (value) => value >= 10000000 ? `₹${(value / 10000000).toFixed(value % 10000000 ? 1 : 0)}L` : value >= 100000 ? `₹${(value / 100000).toFixed(value % 100000 ? 1 : 0)}k` : money(value);

export function Graph({ labels, series, dark, mode = 'line', currency = true, description }) {
  const canvas = useRef(null);
  const signature = JSON.stringify({ labels, series });
  useEffect(() => {
    const { labels: keys, series: values } = JSON.parse(signature);
    const chart = new Chart(canvas.current, {
      type: mode,
      data: { labels: keys, datasets: values.map(({ label, data, color, dashed }, index) => ({
        label, data, borderColor: color, borderWidth: mode === 'bar' ? 0 : 2.3, borderDash: dashed ? [5, 5] : undefined,
        borderRadius: 5, maxBarThickness: 34, pointRadius: 0, pointHoverRadius: 4, pointHoverBorderWidth: 2,
        pointBackgroundColor: color, pointHoverBorderColor: '#fff', tension: .37, fill: mode === 'line' && index === 0,
        backgroundColor: mode === 'bar' ? color : ({ chart: figure }) => {
          const area = figure.chartArea;
          if (!area) return 'transparent';
          const gradient = figure.ctx.createLinearGradient(0, area.top, 0, area.bottom);
          gradient.addColorStop(0, dark ? '#3974f44f' : '#3974f42d'); gradient.addColorStop(1, dark ? '#3974f405' : '#3974f403');
          return gradient;
        },
      })) },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' }, animation: { duration: 350 },
        layout: { padding: { top: 5, right: 2 } },
        plugins: { tooltip: { padding: 11, displayColors: true, callbacks: { label: ({ dataset, parsed }) => ` ${dataset.label}: ${currency ? money(parsed.y) : number(parsed.y)}` } } },
        scales: {
          x: { border: { display: false }, grid: { display: false }, ticks: { color: dark ? '#a1adc5' : '#64748b', font: { family: 'Inter Variable', size: 11 }, maxTicksLimit: 7, maxRotation: 0, padding: 9 } },
          y: { beginAtZero: mode === 'bar', border: { display: false, dash: [4, 4] }, grid: { color: dark ? '#25334a' : '#e8edf4', drawTicks: false }, ticks: { maxTicksLimit: 5, color: dark ? '#a1adc5' : '#64748b', padding: 9, font: { family: 'Inter Variable', size: 11 }, callback: (value) => currency ? compact(value) : number(value) } },
        },
      },
    });
    return () => chart.destroy();
  }, [signature, dark, mode, currency]);
  return <div className="chart"><canvas ref={canvas} role="img" aria-label={description} /></div>;
}

export function salesSeries(sales, period) {
  const [start, end] = period;
  const length = daysBetween(start, end) + 1;
  const step = Math.ceil(length / 15);
  const byDate = new Map();
  for (const sale of sales) byDate.set(sale.day, (byDate.get(sale.day) ?? 0) + revenue(sale));
  const totals = [], previous = [], labels = [];
  for (let offset = 0; offset < length; offset += step) {
    const day = shift(start, offset);
    labels.push(dateLabel(day, { day: 'numeric', month: 'short' }));
    const interval = Array.from({ length: Math.min(step, length - offset) }, (_, index) => shift(day, index));
    totals.push(sum(interval, (key) => byDate.get(key) ?? 0));
    previous.push(sum(interval, (key) => byDate.get(shift(key, -length)) ?? 0));
  }
  return { labels, totals, previous };
}

function Kpi({ icon: Icon, tone, label, value, detail, detailTone, action }) {
  return <button type="button" className="card kpi" onClick={action}><span className="kpi-top"><span className={`tile ${tone}`}><Icon size={19} strokeWidth={1.85} /></span><ArrowUpRight size={15} className="kpi-arrow" /></span><span className="kpi-label">{label}</span><strong>{value}</strong><span className={`kpi-detail ${detailTone ?? ''}`}>{detail}</span></button>;
}

export function inventoryAlerts(products) {
  const end = today();
  return products.flatMap((product) => {
    const status = expiry(product, end);
    const alerts = [];
    if (product.quantity > 0 && status === 'Expired') alerts.push({ key: `${product.id}-expired`, product, title: product.name, description: `Batch ${product.batch} expired ${Math.abs(daysBetween(end, product.expires))} days ago`, tone: 'red', label: status, icon: CircleAlert, severity: 0 });
    if (product.quantity > 0 && status === 'Near expiry') {
      const remaining = daysBetween(end, product.expires);
      alerts.push({ key: `${product.id}-expiry`, product, title: product.name, description: remaining ? `Expires in ${remaining} ${remaining === 1 ? 'day' : 'days'} · Batch ${product.batch}` : `Expires today · Batch ${product.batch}`, tone: 'orange', label: status, icon: Clock3, severity: 10 + remaining });
    }
    if (status !== 'Expired' && product.quantity <= product.minimum) alerts.push({ key: `${product.id}-low`, product, title: product.name, description: `${number(product.quantity)} units left · Reorder at ${number(product.minimum)}`, tone: 'orange', label: product.quantity ? 'Low stock' : 'Out of stock', icon: Package, severity: product.quantity ? 1 : 0 });
    return alerts;
  }).sort((first, second) => first.severity - second.severity);
}

export function AlertList({ alerts, openProduct }) {
  return alerts.length ? <div className="alert-list">{alerts.map(({ key, product, title, description, tone, label, icon: Icon }) => <button type="button" key={key} onClick={() => openProduct(product)} className="alert-row"><span className={`tile ${tone}`}><Icon size={17} /></span><span className="alert-copy"><strong>{title}</strong><small>{description}</small></span><Badge tone={tone}>{label}</Badge></button>)}</div> : <Empty title="You're all caught up" description="Stock and expiry alerts appear here." icon={Bell} />;
}

export function InventoryTable({ products, data, openProduct, dashboard = false }) {
  return <Table label="Product batches" headers={dashboard ? ['Product', 'Category', 'Stock', 'Status', ''] : ['Product', 'Category', 'Batch', 'Stock', 'Selling price', 'Expiry date', 'Status', '']} empty={<Empty title="No products match" description="Try a different search or add a product batch." />} rows={products.map((product) => <tr key={product.id}>
    <td><button type="button" className="table-product" onClick={() => openProduct(product)}><ProductName product={product} data={data} /></button></td><td>{productCategory(data, product)}</td>{!dashboard && <td className="mono">{product.batch}</td>}<td><strong>{number(product.quantity)}</strong> <span className="subtle">units</span></td>{!dashboard && <><td>{money(product.price, 2)}</td><td>{dateLabel(product.expires)}</td></>}<td><StockBadge value={expiry(product) === 'Expired' ? 'Expired' : stock(product)} /></td><td><button type="button" className="icon-button table-menu" onClick={() => openProduct(product)} aria-label={`View ${product.name}`}><Ellipsis size={18} /></button></td>
  </tr>)} />;
}

function ForecastMark() {
  return <svg className="forecast-mark" width="156" height="112" viewBox="0 0 156 112" fill="none" aria-hidden="true"><path d="M32 106V3m32 103V3m32 103V3m32 103V3M3 27h150M3 55h150M3 83h150" stroke="currentColor" opacity=".12" strokeDasharray="3 4"/><path d="m4 101 35-25 25 7 31-37 25 6 34-41" stroke="currentColor" strokeWidth="2" opacity=".42" strokeDasharray="4 4"/><circle cx="95" cy="46" r="3" fill="currentColor" opacity=".46"/><circle cx="154" cy="11" r="3" fill="currentColor" opacity=".46"/></svg>;
}

export function Dashboard({ data, period, dark, forecasts, navigate, openProduct, setAttention }) {
  const products = activeProducts(data);
  const low = products.filter((product) => product.quantity <= product.minimum && expiry(product) !== 'Expired');
  const soon = products.filter((product) => expiry(product) === 'Near expiry' && product.quantity > 0);
  const expired = products.filter((product) => expiry(product) === 'Expired' && product.quantity > 0);
  const sellable = products.filter((product) => expiry(product) !== 'Expired');
  const employee = data.workspace?.role === 'employee';
  const alerts = inventoryAlerts(products);
  const sales = data.sales.filter((sale) => between(sale.day, period));
  const series = salesSeries(data.sales, period);
  const insight = forecasts.find((entry) => entry.result?.restock > 0) ?? forecasts.find((entry) => entry.result);
  const demo = data.workspace?.role === 'demo';
  return <>
    <div className="kpis">
      <Kpi icon={Package} tone="sky" label="Total products" value={number(new Set(products.map((product) => product.sku)).size)} detail={`${number(products.length)} active batches`} action={() => navigate('products')} />
      <Kpi icon={employee ? Boxes : IndianRupee} tone="green" label={employee ? 'Available stock' : 'Inventory value'} value={employee ? number(sum(sellable, (row) => row.quantity)) : money(sum(sellable, (row) => row.cost * row.quantity))} detail={employee ? 'Sellable units' : 'Sellable stock at cost'} action={() => navigate('products')} />
      <Kpi icon={CircleAlert} tone="orange" label="Low stock" value={number(low.length)} detail={low.length ? 'Needs restocking' : 'Stock levels look good'} detailTone={low.length ? 'warn-text' : undefined} action={() => { setAttention('Low stock'); navigate('products'); }} />
      <Kpi icon={Clock3} tone="purple" label="Near expiry" value={number(soon.length)} detail="Expiring within 30 days" action={() => { setAttention('Near expiry'); navigate('expiry'); }} />
    </div>
    <div className={`dashboard-split ${employee ? 'single' : ''}`}>
      <section className="card sales-chart">
        <SectionHead title={employee ? 'Your sales overview' : 'Sales overview'} description="Revenue trends for the selected period" action={<button type="button" className="mini-link" onClick={() => navigate('sales')}>View report <ArrowUpRight size={13} /></button>} />
        <div className="sales-stat"><strong>{money(sum(sales, revenue))}</strong><div className="chart-legend"><span><i />Current period</span><span><i />Previous period</span></div></div>
        {data.sales.length ? <Graph labels={series.labels} series={[{ label: 'Current period', data: series.totals, color: '#2563eb' }, { label: 'Previous period', data: series.previous, color: '#93a9ce', dashed: true }]} dark={dark} description="Sales revenue trends, current and previous period" /> : <Empty description="Record a sale to begin tracking revenue here." icon={IndianRupee} />}
      </section>
      {!employee && <section className="card forecast-card">
        <ForecastMark />
        <div className="forecast-top"><span className="tile sky"><Sparkles size={19} /></span><span className="ai-chip"><i />{demo ? 'SAMPLE DATA' : 'DEMAND MODEL'}</span></div>
        <h2>AI demand forecast</h2><p>Plan ahead with a 14-day outlook based on sales history.</p>
        <div className="forecast-insight"><span className="insight-label"><Sparkles size={13} /> {insight?.result.restock ? 'RESTOCK OPPORTUNITY' : '14-DAY OUTLOOK'}</span><strong>{insight?.name ?? 'More sales history needed'}</strong><small>{insight ? insight.result.restock ? <>Consider ordering <b>{number(insight.result.restock)} units</b> to cover forecast demand and minimum stock.</> : <>Forecast demand is <b>{number(insight.result.demand)} units</b>. Current stock covers this outlook.</> : 'Forecasts appear after at least 28 observed days and five selling days per SKU.'}</small></div>
        <button className="forecast-link" type="button" onClick={() => navigate('forecast')}>Explore AI forecasts <ArrowRight size={16} /></button>
      </section>}
    </div>
    <div className="dashboard-split dashboard-bottom">
      <section className="card recent-card"><SectionHead title="Recent inventory" description="A quick look at your product batches" action={<button type="button" className="mini-link" onClick={() => navigate('products')}>View all products <ArrowRight size={14} /></button>} /><InventoryTable products={products.slice(0, 5)} data={data} openProduct={openProduct} dashboard /></section>
      <section className="card alerts-card"><SectionHead title="Stock alerts" description="Items that need your attention" action={<span className="alert-count">{alerts.length} active</span>} /><AlertList alerts={alerts.slice(0, 3)} openProduct={openProduct} /><button type="button" className="mini-link all-alerts" onClick={() => navigate('alerts')}>View all alerts <ArrowRight size={14} /></button></section>
    </div>
    <div className="small-stats card"><span><Boxes size={17} /><span><small>Available stock</small><strong>{number(sum(sellable, (row) => row.quantity))} units</strong></span></span><span><CalendarDays size={17} /><span><small>Expired batches</small><strong>{number(expired.length)}</strong></span></span><span><IndianRupee size={17} /><span><small>Sales in period</small><strong>{number(sales.length)}</strong></span></span>{!employee && <span><Layers3 size={17} /><span><small>Estimated gross profit</small><strong>{money(sum(sales, profit))}</strong></span></span>}</div>
  </>;
}
