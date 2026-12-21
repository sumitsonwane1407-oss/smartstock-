import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

export const role = pgEnum('workspace_role', ['admin', 'manager', 'employee']);
export const orderStatus = pgEnum('order_status', ['open', 'received', 'cancelled']);
const id = () => uuid().defaultRandom().primaryKey();
const created = () => timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull();

export const workspaces = pgTable('workspaces', {
  id: id(), name: text().notNull(), createdAt: created(), alertEmail: text('alert_email'),
});

export const users = pgTable('users', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  identityId: uuid('identity_id'), email: text().notNull(), name: text().notNull(), role: role().notNull(), disabled: boolean().notNull().default(false), createdAt: created(),
}, (table) => [unique().on(table.workspaceId, table.email), unique().on(table.workspaceId, table.identityId), index().on(table.identityId), index().on(table.email)]);

export const categories = pgTable('categories', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id), name: text().notNull(),
}, (table) => [unique().on(table.workspaceId, table.name)]);

export const suppliers = pgTable('suppliers', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  name: text().notNull(), email: text().notNull().default(''), phone: text().notNull().default(''), createdAt: created(),
}, (table) => [unique().on(table.workspaceId, table.name)]);

export const products = pgTable('products', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  categoryId: uuid('category_id').notNull().references(() => categories.id), supplierId: uuid('supplier_id').references(() => suppliers.id),
  name: text().notNull(), sku: text().notNull(), barcode: text(), batch: text().notNull(),
  cost: integer().notNull(), price: integer().notNull(), quantity: integer().notNull().default(0), minimum: integer().notNull(),
  manufactured: date(), expires: date(), archived: boolean().notNull().default(false), createdAt: created(),
}, (table) => [unique().on(table.workspaceId, table.sku, table.batch), index().on(table.workspaceId, table.expires), check('product_nonnegative', sql`${table.cost} >= 0 and ${table.price} >= 0 and ${table.quantity} >= 0 and ${table.minimum} >= 0`), check('batch_dates_in_order', sql`${table.expires} >= ${table.manufactured}`)]);

export const sales = pgTable('sales', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
  userId: uuid('user_id').notNull().references(() => users.id), customer: text().notNull().default(''),
  day: date().notNull(), externalRef: text('external_ref'), createdAt: created(),
}, (table) => [index().on(table.workspaceId, table.day), unique().on(table.workspaceId, table.externalRef)]);

export const saleItems = pgTable('sale_items', {
  id: id(), saleId: uuid('sale_id').notNull().references(() => sales.id), productId: uuid('product_id').notNull().references(() => products.id),
  name: text().notNull(), sku: text().notNull(), category: text().notNull(), quantity: integer().notNull(), price: integer().notNull(), cost: integer().notNull(),
}, (table) => [index().on(table.saleId), check('sale_item_values', sql`${table.quantity} > 0 and ${table.price} >= 0 and ${table.cost} >= 0`)]);

export const stockTransactions = pgTable('stock_transactions', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id), productId: uuid('product_id').notNull().references(() => products.id),
  userId: uuid('user_id').notNull().references(() => users.id), kind: text().notNull(), delta: integer().notNull(), cost: integer().notNull(), note: text().notNull().default(''), createdAt: created(),
}, (table) => [index().on(table.workspaceId, table.createdAt), check('stock_delta_nonzero', sql`${table.delta} <> 0`)]);

export const purchaseOrders = pgTable('purchase_orders', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id), supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
  productId: uuid('product_id').notNull().references(() => products.id), quantity: integer().notNull(), status: orderStatus().notNull().default('open'),
  expected: date(), createdAt: created(),
}, (table) => [index().on(table.workspaceId), check('purchase_order_quantity', sql`${table.quantity} > 0`)]);

export const expiryAlerts = pgTable('expiry_alerts', {
  id: id(), productId: uuid('product_id').notNull().references(() => products.id), expiry: date().notNull(), status: text().notNull(), createdAt: created(),
}, (table) => [unique().on(table.productId, table.expiry, table.status)]);

export const notifications = pgTable('notifications', {
  id: id(), workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id), alertId: uuid('alert_id').references(() => expiryAlerts.id),
  productId: uuid('product_id').references(() => products.id), resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'string' }),
  subject: text().notNull(), body: text().notNull(), dedupe: text().notNull(), emailedAt: timestamp('emailed_at', { withTimezone: true, mode: 'string' }), createdAt: created(),
}, (table) => [unique().on(table.workspaceId, table.dedupe), index().on(table.workspaceId, table.createdAt), index().on(table.productId, table.resolvedAt)]);

export const notificationReads = pgTable('notification_reads', {
  userId: uuid('user_id').notNull().references(() => users.id), notificationId: uuid('notification_id').notNull().references(() => notifications.id),
}, (table) => [unique().on(table.userId, table.notificationId)]);
