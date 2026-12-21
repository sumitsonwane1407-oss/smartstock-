import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db';
import { categories, notifications, notificationReads, products, purchaseOrders, saleItems, sales, stockTransactions, suppliers, users, workspaces } from '../../db/schema';
import { shift, today } from '../../frontend/src/data';

type Connection = ReturnType<typeof db>;
type Membership = typeof users.$inferSelect;
type Payload = Record<string, any>;
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
function problem(message: string, status = 400): never { throw new HttpError(status, message); }
const exists = <Value,>(value: Value | undefined, message: string) => value ?? problem(message, 404);
function id(value: unknown) { if (typeof value !== 'string' || !uuidPattern.test(value)) problem('Invalid record reference.'); return value; }
function text(value: unknown, label: string, max = 120, required = true) {
  if ((value == null || value === '') && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) problem(`${label} is invalid or missing.`);
  return value.trim();
}
function whole(value: unknown, label: string, min = 0, max = 1000000) {
  if (!Number.isSafeInteger(value) || Number(value) < min || Number(value) > max) problem(`${label} must be a whole number between ${min} and ${max}.`);
  return Number(value);
}
function email(value: unknown, required = false) {
  const input = text(value, 'Email', 254, required).toLowerCase();
  if (input && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) problem('Enter a valid email address.');
  return input;
}
function day(value: unknown, required = false) {
  if (!required && (value == null || value === '')) return null;
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) problem('Enter a valid date.');
  return value;
}
function permit(member: Membership, roles: Membership['role'][]) { if (!roles.includes(member.role)) problem('Your role does not allow this action.', 403); }
const management: Membership['role'][] = ['admin', 'manager'];
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function getMemberships(connection: Connection, user: { id: string; email: string; name?: string }) {
  const address = email(user.email, true);
  await connection.update(users).set({ identityId: user.id, name: user.name || address.split('@')[0] }).where(and(isNull(users.identityId), eq(users.disabled, false), eq(users.email, address), sql`not exists (select 1 from users as bound where bound.workspace_id = ${users.workspaceId} and bound.identity_id = ${user.id})`));
  return connection.select().from(users).where(and(eq(users.identityId, user.id), eq(users.disabled, false))).orderBy(asc(users.createdAt));
}

async function state(connection: Connection, memberships: Membership[], requested: string | null) {
  const current = requested ? memberships.find((member) => member.workspaceId === id(requested)) : memberships[0];
  if (requested && !current) problem('Workspace access denied.', 403);
  const available = memberships.length ? await connection.select({ id: workspaces.id, name: workspaces.name }).from(workspaces).where(inArray(workspaces.id, memberships.map((member) => member.workspaceId))) : [];
  if (!current) return { workspaces: available, workspace: null };
  const workspaceId = current.workspaceId;
  const manager = current.role !== 'employee';
  const [menuProducts, menuCategories, menuSuppliers, ledger, movements, orders, members, alerts] = await Promise.all([
    connection.select().from(products).where(eq(products.workspaceId, workspaceId)).orderBy(asc(products.createdAt), asc(products.name)),
    connection.select().from(categories).where(eq(categories.workspaceId, workspaceId)).orderBy(asc(categories.name)),
    manager ? connection.select().from(suppliers).where(eq(suppliers.workspaceId, workspaceId)).orderBy(asc(suppliers.name)) : [],
    connection.select().from(sales).where(and(eq(sales.workspaceId, workspaceId), gte(sales.day, shift(today(), -364)), manager ? undefined : eq(sales.userId, current.id))).orderBy(desc(sales.day), desc(sales.createdAt)).limit(1501),
    connection.select().from(stockTransactions).where(and(eq(stockTransactions.workspaceId, workspaceId), manager ? undefined : eq(stockTransactions.userId, current.id))).orderBy(desc(stockTransactions.createdAt)).limit(250),
    manager ? connection.select().from(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId)).orderBy(desc(purchaseOrders.createdAt)) : [],
    current.role === 'admin' ? connection.select({ id: users.id, name: users.name, email: users.email, role: users.role, identityId: users.identityId, disabled: users.disabled }).from(users).where(eq(users.workspaceId, workspaceId)).orderBy(asc(users.createdAt)) : [],
    connection.select({ id: notifications.id, subject: notifications.subject, body: notifications.body, createdAt: notifications.createdAt, readId: notificationReads.userId }).from(notifications).leftJoin(notificationReads, and(eq(notificationReads.notificationId, notifications.id), eq(notificationReads.userId, current.id))).where(eq(notifications.workspaceId, workspaceId)).orderBy(desc(notifications.createdAt)).limit(40),
  ]);
  const items = ledger.length ? await connection.select().from(saleItems).where(inArray(saleItems.saleId, ledger.map((sale) => sale.id))) : [];
  const bySale = new Map<string, typeof items>();
  for (const item of items) { if (!bySale.has(item.saleId)) bySale.set(item.saleId, []); bySale.get(item.saleId)!.push(manager ? item : { ...item, cost: 0 }); }
  const workspace = available.find(({ id: key }) => key === workspaceId);
  const settings = current.role === 'admin' ? { ...(await connection.select({ alertEmail: workspaces.alertEmail }).from(workspaces).where(eq(workspaces.id, workspaceId)))[0], emailAvailable: Boolean(process.env.ALERT_SMTP_URL && process.env.ALERT_FROM_EMAIL) } : undefined;
  return { workspace: { ...workspace, role: current.role, memberId: current.id, ...settings }, workspaces: available, products: manager ? menuProducts : menuProducts.map((product) => ({ ...product, cost: 0 })), categories: menuCategories, suppliers: menuSuppliers, sales: ledger.slice(0, 1500).map((sale) => ({ ...sale, items: bySale.get(sale.id) ?? [] })), salesLimited: ledger.length > 1500, movements: manager ? movements : movements.map((movement) => ({ ...movement, cost: 0 })), orders, members, alerts };
}

async function change(connection: Connection, member: Membership, resource: string, method: string, data: Payload) {
  const workspaceId = member.workspaceId;
  const productWhere = (productId: string) => and(eq(products.workspaceId, workspaceId), eq(products.id, productId), eq(products.archived, false));
  const scopeSupplier = async (key: string) => exists((await connection.select().from(suppliers).where(and(eq(suppliers.workspaceId, workspaceId), eq(suppliers.id, key))))[0], 'Supplier not found.');
  if (resource === 'products' && ['POST', 'PATCH', 'DELETE'].includes(method)) {
    permit(member, management);
    if (method === 'DELETE') {
      const [archived] = await connection.update(products).set({ archived: true }).where(and(productWhere(id(data.id)), eq(products.quantity, 0))).returning();
      if (!archived) problem('Set batch stock to zero before archiving it.', 409);
      return archived;
    }
    const name = text(data.name, 'Product name');
    const sku = text(data.sku, 'SKU', 48).toUpperCase();
    const batch = text(data.batch, 'Batch', 48).toUpperCase();
    const barcode = text(data.barcode, 'Barcode', 64, false) || null;
    const manufactured = day(data.manufactured);
    const expires = day(data.expires);
    if (manufactured && expires && manufactured > expires) problem('Expiry cannot precede manufacture.');
    const cost = whole(data.cost, 'Cost', 0, 100000000);
    const price = whole(data.price, 'Price', 0, 100000000);
    const minimum = whole(data.minimum, 'Minimum stock');
    const categoryName = text(data.category, 'Category', 64);
    const supplierId = data.supplierId ? id(data.supplierId) : null;
    if (supplierId) await scopeSupplier(supplierId);
    return connection.transaction(async (tx) => {
      const [category] = await tx.insert(categories).values({ workspaceId, name: categoryName }).onConflictDoUpdate({ target: [categories.workspaceId, categories.name], set: { name: categoryName } }).returning();
      const values = { workspaceId, name, sku, batch, barcode, manufactured, expires, cost, price, minimum, categoryId: category.id, supplierId };
      if (method === 'PATCH') return exists((await tx.update(products).set(values).where(productWhere(id(data.id))).returning())[0], 'Product not found.');
      const quantity = whole(data.quantity, 'Opening stock');
      const [product] = await tx.insert(products).values({ ...values, quantity }).returning();
      if (quantity) await tx.insert(stockTransactions).values({ workspaceId, productId: product.id, userId: member.id, kind: 'in', delta: quantity, cost, note: 'Opening stock' });
      return product;
    });
  }
  if (resource === 'stock' && method === 'POST') {
    const productId = id(data.productId);
    const kind = text(data.kind, 'Movement');
    if (!['in', 'out', 'waste'].includes(kind)) problem('Invalid movement type.');
    if (kind === 'waste') permit(member, management);
    const quantity = whole(data.quantity, 'Quantity', 1);
    const delta = kind === 'in' ? quantity : -quantity;
    const note = text(data.note, 'Reason', 240, true);
    return connection.transaction(async (tx) => {
      const [product] = await tx.update(products).set({ quantity: sql`${products.quantity} + ${delta}` }).where(and(productWhere(productId), gte(sql`${products.quantity} + ${delta}`, 0), kind === 'in' ? sql`${products.quantity} + ${delta} <= 1000000` : undefined)).returning();
      if (!product) problem('The batch is unavailable or the resulting stock would be outside allowed limits.', 409);
      await tx.insert(stockTransactions).values({ workspaceId, productId, userId: member.id, kind, delta, cost: product.cost, note });
      return product;
    });
  }
  if (resource === 'sales' && method === 'POST') {
    const customer = text(data.customer, 'Customer', 120, false);
    if (!Array.isArray(data.items) || !data.items.length || data.items.length > 25) problem('Add between 1 and 25 sale lines.');
    const lines = new Map<string, number>();
    for (const line of data.items) { const key = id(line?.productId); lines.set(key, (lines.get(key) ?? 0) + whole(line?.quantity, 'Quantity', 1)); }
    const date = today();
    return connection.transaction(async (tx) => {
      const [sale] = await tx.insert(sales).values({ workspaceId, userId: member.id, customer, day: date }).returning();
      for (const [productId, quantity] of [...lines].sort(([first], [second]) => first.localeCompare(second))) {
        const [product] = await tx.update(products).set({ quantity: sql`${products.quantity} - ${quantity}` }).where(and(productWhere(productId), gte(products.quantity, quantity), or(isNull(products.expires), gte(products.expires, date)))).returning();
        if (!product) problem('A batch is expired, unavailable, or has insufficient stock.', 409);
        const [category] = await tx.select().from(categories).where(eq(categories.id, product.categoryId));
        await tx.insert(saleItems).values({ saleId: sale.id, productId, name: product.name, sku: product.sku, category: category.name, quantity, price: product.price, cost: product.cost });
        await tx.insert(stockTransactions).values({ workspaceId, productId, userId: member.id, kind: 'sale', delta: -quantity, cost: product.cost, note: `Sale ${sale.id.slice(0, 8)}` });
      }
      return sale;
    });
  }
  if (resource === 'suppliers' && ['POST', 'PATCH'].includes(method)) {
    permit(member, management);
    const values = { workspaceId, name: text(data.name, 'Supplier'), email: email(data.email), phone: text(data.phone, 'Phone', 40, false) };
    if (method === 'PATCH') { const supplier = await scopeSupplier(id(data.id)); return (await connection.update(suppliers).set(values).where(eq(suppliers.id, supplier.id)).returning())[0]; }
    return (await connection.insert(suppliers).values(values).returning())[0];
  }
  if (resource === 'orders' && ['POST', 'PATCH'].includes(method)) {
    permit(member, management);
    if (method === 'POST') {
      const supplier = await scopeSupplier(id(data.supplierId));
      const productId = id(data.productId);
      exists((await connection.select().from(products).where(productWhere(productId)))[0], 'Batch not found.');
      return (await connection.insert(purchaseOrders).values({ workspaceId, supplierId: supplier.id, productId, quantity: whole(data.quantity, 'Quantity', 1), expected: day(data.expected) }).returning())[0];
    }
    const status = data.status;
    if (status !== 'received' && status !== 'cancelled') problem('Invalid order status.');
    return connection.transaction(async (tx) => {
      const [order] = await tx.update(purchaseOrders).set({ status }).where(and(eq(purchaseOrders.id, id(data.id)), eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.status, 'open'))).returning();
      if (!order) problem('Only open orders can be updated.', 409);
      if (status === 'received') {
        const [product] = await tx.update(products).set({ quantity: sql`${products.quantity} + ${order.quantity}` }).where(and(productWhere(order.productId), or(isNull(products.expires), gte(products.expires, today())), sql`${products.quantity} + ${order.quantity} <= 1000000`)).returning();
        if (!product) problem('This batch is archived, expired, or would exceed the stock limit. Cancel the order and use an active batch.', 409);
        await tx.insert(stockTransactions).values({ workspaceId, productId: product.id, userId: member.id, kind: 'in', delta: order.quantity, cost: product.cost, note: `Purchase order ${order.id.slice(0, 8)}` });
      }
      return order;
    });
  }
  if (resource === 'members' && ['POST', 'PATCH', 'DELETE'].includes(method)) {
    permit(member, ['admin']);
    if (method === 'DELETE') {
      const key = id(data.id);
      if (key === member.id) problem('You cannot remove your own access.', 403);
      return exists((await connection.update(users).set({ disabled: true }).where(and(eq(users.id, key), eq(users.workspaceId, workspaceId))).returning())[0], 'Member not found.');
    }
    const role = data.role;
    if (!['admin', 'manager', 'employee'].includes(role)) problem('Select a valid role.');
    if (method === 'POST') {
      const address = email(data.email, true);
      return (await connection.insert(users).values({ workspaceId, email: address, name: address.split('@')[0], role }).returning())[0];
    }
    const key = id(data.id);
    if (key === member.id) problem('You cannot change your own role.', 403);
    return exists((await connection.update(users).set({ role, disabled: false }).where(and(eq(users.id, key), eq(users.workspaceId, workspaceId))).returning())[0], 'Member not found.');
  }
  if (resource === 'notifications' && method === 'PATCH') {
    const notice = exists((await connection.select().from(notifications).where(and(eq(notifications.id, id(data.id)), eq(notifications.workspaceId, workspaceId))))[0], 'Notification not found.');
    await connection.insert(notificationReads).values({ userId: member.id, notificationId: notice.id }).onConflictDoNothing();
    return { read: true };
  }
  if (resource === 'settings' && method === 'PATCH') {
    permit(member, ['admin']);
    const recipient = data.alertEmail === true ? email(data.verifiedEmail, true) : null;
    if (recipient && !(process.env.ALERT_SMTP_URL && process.env.ALERT_FROM_EMAIL)) problem('Email delivery is not configured for this project.', 409);
    const [workspace] = await connection.update(workspaces).set({ name: text(data.name, 'Workspace name'), alertEmail: recipient || null }).where(eq(workspaces.id, workspaceId)).returning();
    return workspace;
  }
  if (resource === 'import' && method === 'POST') {
    permit(member, management);
    if (!Array.isArray(data.rows) || !data.rows.length || data.rows.length > 150) problem('Import between 1 and 150 rows at a time.');
    return connection.transaction(async (tx) => {
      const catalog = await tx.select({ product: products, category: categories.name }).from(products).innerJoin(categories, eq(products.categoryId, categories.id)).where(eq(products.workspaceId, workspaceId));
      const batches = new Map(catalog.map(({ product, category }) => [`${product.sku}\0${product.batch}`, { product, category }]));
      const imported = new Map<string, { id: string; day: string }>();
      for (const [index, row] of data.rows.entries()) {
        const key = text(row?.reference, 'Reference', 64);
        const date = day(row?.date, true)!;
        if (date >= today() || date < shift(today(), -364)) problem(`Row ${index + 2}: use a past date within the last 364 days.`);
        const sku = text(row?.sku, 'SKU', 48).toUpperCase();
        const batch = text(row?.batch, 'Batch', 48).toUpperCase();
        const quantity = whole(/^\d+$/.test(row?.quantity) ? Number(row.quantity) : NaN, 'Quantity', 1);
        const matched = batches.get(`${sku}\0${batch}`) ?? problem(`Row ${index + 2}: SKU or batch not found.`);
        const price = whole(/^\d+(\.\d{1,2})?$/.test(row?.unit_price) ? Math.round(Number(row.unit_price) * 100) : NaN, 'Unit price in paise', 0, 100000000);
        const cost = whole(/^\d+(\.\d{1,2})?$/.test(row?.unit_cost) ? Math.round(Number(row.unit_cost) * 100) : NaN, 'Unit cost in paise', 0, 100000000);
        let sale = imported.get(key);
        if (sale && sale.day !== date) problem(`Row ${index + 2}: the same reference cannot have different dates.`);
        if (!sale) {
          [sale] = await tx.insert(sales).values({ workspaceId, userId: member.id, externalRef: key, day: date, customer: text(row?.customer, 'Customer', 120, false) }).onConflictDoNothing().returning();
          if (!sale) problem(`Reference ${key} was already imported. The file was not applied.`, 409);
          imported.set(key, sale);
        }
        await tx.insert(saleItems).values({ saleId: sale.id, productId: matched.product.id, name: matched.product.name, sku, category: matched.category, quantity, price, cost });
      }
      return { imported: imported.size };
    });
  }
  return problem('Resource or method not found.', 404);
}

export default async (request: Request, context: Context) => {
  try {
    const user = await getUser();
    if (!user?.email || !user.confirmedAt || !uuidPattern.test(user.id)) problem('Sign in with a verified email address.', 401);
    const url = new URL(request.url);
    const resource = context.params.resource;
    const connection = db();
    const memberships = await getMemberships(connection, { id: user.id, email: user.email, name: user.name ?? undefined });
    const workspaceId = url.searchParams.get('workspace');
    if (request.method === 'GET' && resource === 'state') return reply(await state(connection, memberships, workspaceId));
    if (!['POST', 'PATCH', 'DELETE'].includes(request.method)) problem('Method not allowed.', 405);
    if (request.headers.get('origin') !== url.origin || !request.headers.get('content-type')?.startsWith('application/json')) problem('Requests must come from SmartStock AI.', 403);
    const raw = await request.text();
    if (raw.length > 150000) problem('Request is too large.', 413);
    let data: Payload;
    try { data = JSON.parse(raw); if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(); } catch { return problem('Invalid JSON request.'); }
    if (resource === 'workspaces' && request.method === 'POST') {
      if (memberships.length >= 15) problem('You have reached the workspace limit.', 409);
      const name = text(data.name, 'Workspace name', 70);
      const workspace = await connection.transaction(async (tx) => {
        const [created] = await tx.insert(workspaces).values({ name }).returning();
        await tx.insert(users).values({ workspaceId: created.id, email: email(user.email, true), identityId: user.id, name: user.name || name, role: 'admin' });
        return created;
      });
      return reply(workspace, 201);
    }
    const member = memberships.find((entry) => entry.workspaceId === workspaceId);
    if (!member) problem('Workspace access denied.', 403);
    const result = await change(connection, member, resource, request.method, { ...data, verifiedEmail: user.email });
    return reply(result, request.method === 'POST' ? 201 : 200);
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: error.message }, error.status);
    const cause = error as { code?: string; cause?: { code?: string } };
    if (cause?.code === '23505' || cause?.cause?.code === '23505') return reply({ error: 'A record with those details already exists.' }, 409);
    console.error('SmartStock inventory request failed.');
    return reply({ error: 'The inventory service could not complete this request. Please try again.' }, 500);
  }
};

export const config: Config = { path: '/api/inventory/:resource' };
