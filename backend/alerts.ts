import { sql } from 'drizzle-orm';
import { db } from '../db';
import { shift, today } from '../frontend/src/data';

export async function syncAlerts() {
  const connection = db();
  const day = today();
  const near = shift(day, 30);
  await connection.execute(sql`
    INSERT INTO expiry_alerts (product_id, expiry, status)
    SELECT id, expires, CASE WHEN expires < ${day}::date THEN 'Expired' ELSE 'Near expiry' END
    FROM products WHERE NOT archived AND quantity > 0 AND expires <= ${near}::date
    ON CONFLICT (product_id, expiry, status) DO NOTHING
  `);
  await connection.execute(sql`
    UPDATE notifications AS notice SET resolved_at = now()
    FROM products AS product
    LEFT JOIN expiry_alerts AS alert ON alert.product_id = product.id AND alert.expiry = product.expires
      AND alert.status = CASE WHEN product.expires < ${day}::date THEN 'Expired' ELSE 'Near expiry' END
    WHERE notice.product_id = product.id AND notice.resolved_at IS NULL
      AND (product.archived OR CASE WHEN notice.alert_id IS NOT NULL THEN
        product.quantity = 0 OR product.expires IS NULL OR product.expires > ${near}::date OR alert.id IS DISTINCT FROM notice.alert_id
      ELSE product.quantity > product.minimum OR product.expires < ${day}::date END)
  `);
  await connection.execute(sql`
    INSERT INTO notifications (workspace_id, product_id, alert_id, subject, body, dedupe)
    SELECT product.workspace_id, product.id, alert.id, product.name || ' · ' || lower(alert.status),
      'Batch ' || product.batch || ' · Expiry ' || alert.expiry::text, 'expiry:' || alert.id::text
    FROM products AS product JOIN expiry_alerts AS alert ON alert.product_id = product.id AND alert.expiry = product.expires
      AND alert.status = CASE WHEN product.expires < ${day}::date THEN 'Expired' ELSE 'Near expiry' END
    WHERE NOT product.archived AND product.quantity > 0 AND product.expires <= ${near}::date
    ON CONFLICT (workspace_id, dedupe) DO NOTHING
  `);
  await connection.execute(sql`
    INSERT INTO notifications (workspace_id, product_id, subject, body, dedupe)
    SELECT workspace_id, id, name || ' · low stock',
      quantity::text || ' units remaining in batch ' || batch || '; minimum is ' || minimum::text || '.',
      'low:' || id::text || ':' || ${day}::text
    FROM products AS product WHERE NOT archived AND quantity <= minimum AND (expires IS NULL OR expires >= ${day}::date)
    AND NOT EXISTS (SELECT 1 FROM notifications AS notice WHERE notice.product_id = product.id AND notice.alert_id IS NULL AND notice.resolved_at IS NULL)
    ON CONFLICT (workspace_id, dedupe) DO NOTHING
  `);
}
