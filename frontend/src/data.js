import { forecast } from '../../ml_models/forecast.mjs';

export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const shift = (day, offset) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
export const daysBetween = (first, last) => Math.round((Date.parse(last) - Date.parse(first)) / 86400000);
export const money = (value, digits = 0) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value / 100);
export const number = (value) => new Intl.NumberFormat('en-IN').format(value);
export const dateLabel = (day, options = { day: 'numeric', month: 'short', year: 'numeric' }) => day ? new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'Asia/Kolkata' }).format(new Date(day)) : '—';
export const expiry = (product, date = today()) => !product.expires ? 'No expiry' : product.expires < date ? 'Expired' : daysBetween(date, product.expires) <= 30 ? 'Near expiry' : 'Safe';
export const stock = (product) => product.quantity === 0 ? 'Out of stock' : product.quantity <= product.minimum ? 'Low stock' : 'In stock';
export const sum = (rows, project) => rows.reduce((total, row) => total + project(row), 0);
export const revenue = (sale) => sum(sale.items, (item) => item.price * item.quantity);
export const profit = (sale) => sum(sale.items, (item) => (item.price - item.cost) * item.quantity);
export const invoice = (sale) => `INV-${sale.day.replaceAll('-', '').slice(2)}-${sale.id.slice(0, 8).toUpperCase()}`;
export const productCategory = (data, product) => data.categories.find((category) => category.id === product.categoryId)?.name ?? 'Uncategorized';
export const activeProducts = (data) => data.products.filter((product) => !product.archived);
export const dateWindow = (days, end = today()) => [shift(end, 1 - days), end];
export const between = (day, window) => day >= window[0] && day <= window[1];

export function forecastRows(data, horizon = 14, end = today()) {
  const salesBySku = new Map();
  for (const sale of data.sales) {
    if (sale.day >= end) continue;
    for (const item of sale.items) {
      if (!salesBySku.has(item.sku)) salesBySku.set(item.sku, new Map());
      const series = salesBySku.get(item.sku);
      series.set(sale.day, (series.get(sale.day) || 0) + item.quantity);
    }
  }
  const groups = new Map();
  for (const product of activeProducts(data)) {
    if (!groups.has(product.sku)) groups.set(product.sku, []);
    groups.get(product.sku).push(product);
  }
  return [...groups].map(([sku, batches]) => {
    const series = salesBySku.get(sku) ?? new Map();
    const first = [...series.keys()].sort()[0];
    const length = first ? Math.min(180, daysBetween(first, end)) : 0;
    const history = Array.from({ length }, (_, offset) => series.get(shift(end, offset - length)) ?? 0);
    const available = sum(batches.filter((product) => !product.expires || product.expires >= shift(end, horizon - 1)), (product) => product.quantity);
    const minimum = Math.max(...batches.map((product) => product.minimum));
    return { ...batches[0], available, result: forecast(history, available, minimum, horizon) };
  }).sort((first, second) => (second.result?.restock ?? -1) - (first.result?.restock ?? -1));
}

export const blankData = { workspace: null, workspaces: [], products: [], categories: [], suppliers: [], sales: [], movements: [], orders: [], alerts: [], members: [] };

export function makeDemo() {
  const end = today();
  const categories = ['Dairy & Eggs', 'Grains & Staples', 'Beverages', 'Packaged Foods', 'Fruits & Vegetables', 'Household'].map((name, id) => ({ id: String(id), name }));
  const suppliers = [
    { id: 's1', name: 'Amul Distribution', email: 'orders@example.com', phone: '+91 22 5550 0101' },
    { id: 's2', name: 'Metro Wholesale', email: 'trade@example.com', phone: '+91 22 5550 0102' },
    { id: 's3', name: 'Fresh Harvest Co.', email: 'supply@example.com', phone: '+91 22 5550 0103' },
  ];
  const products = [
    ['Amul Toned Milk', 'MLK-001', 0, 265, 40, 27, 34, 4, 's1'],
    ['India Gate Basmati Rice', 'RCE-002', 1, 142, 25, 410, 535, 290, 's2'],
    ['Britannia White Bread', 'BRD-003', 3, 12, 24, 31, 45, 3, 's2'],
    ['Tata Tea Premium', 'TEA-004', 2, 185, 30, 114, 149, 190, 's2'],
    ['Fortune Sunflower Oil', 'OIL-005', 1, 311, 50, 108, 139, 130, 's2'],
    ['Amul Fresh Paneer', 'PNR-006', 0, 28, 10, 66, 89, -2, 's1'],
    ['Parle-G Biscuits', 'BSC-007', 3, 410, 60, 7, 10, 165, 's2'],
    ['Coca-Cola Classic', 'BEV-008', 2, 97, 30, 34, 45, 110, 's2'],
    ['Farm Fresh Eggs', 'EGG-009', 0, 19, 30, 54, 72, 8, 's3'],
    ['Tata Iodized Salt', 'SLT-010', 1, 255, 60, 22, 29, null, 's2'],
    ['Premium Red Apples', 'APL-011', 4, 14, 20, 136, 189, 17, 's3'],
    ['Surf Excel Easy Wash', 'HOM-012', 5, 156, 40, 106, 139, null, 's2'],
  ].map(([name, sku, category, quantity, minimum, cost, price, expires, supplierId], index) => ({
    id: sku, name, sku, categoryId: String(category), quantity, minimum, cost: cost * 100, price: price * 100, supplierId,
    expires: expires === null ? null : shift(end, expires), manufactured: shift(end, expires !== null && expires < 20 ? -12 : -35), batch: `B-${String(2401 + index)}`,
    barcode: String(8901000000000 + index * 13), archived: false,
  }));
  const rates = [25, 8, 15, 16, 12, 8, 24, 13, 12, 6, 9, 6];
  const weekShape = [.77, .93, .82, 1.1, 1.43, 1.23, .94];
  const sales = Array.from({ length: 84 }, (_, offset) => {
    const day = shift(end, offset - 83);
    const weekday = new Date(day).getUTCDay();
    return { id: `sale-${String(offset + 1).padStart(3, '0')}`, day, customer: ['Walk-in customer', 'Retail counter', 'City Mart', 'Walk-in customer'][offset % 4], items: products.map((product, index) => ({
      productId: product.id, name: product.name, sku: product.sku, category: categories[Number(product.categoryId)].name, price: product.price, cost: product.cost,
      quantity: Math.max(1, Math.round(rates[index] * weekShape[weekday] * (.72 + offset * .009) + Math.sin(offset * .78 + index * .9) * rates[index] * .20)),
    })) };
  }).reverse();
  return { ...blankData, workspace: { id: 'demo', name: 'Retail Workspace', role: 'demo' }, products, categories, suppliers, sales,
    movements: [{ id: 'm1', productId: products[5].id, kind: 'waste', delta: -6, cost: products[5].cost, createdAt: `${shift(end, -2)}T10:00:00Z`, note: 'Expired units removed' }, { id: 'm2', productId: products[0].id, kind: 'in', delta: 60, cost: products[0].cost, createdAt: `${shift(end, -3)}T10:00:00Z`, note: 'Morning delivery' }],
    orders: [{ id: 'po-0001-demo', supplierId: 's1', productId: products[0].id, quantity: 150, status: 'open', expected: shift(end, 3), createdAt: `${end}T03:30:00Z` }],
  };
}
