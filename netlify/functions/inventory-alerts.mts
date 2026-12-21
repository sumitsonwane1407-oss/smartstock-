import type { Config } from '@netlify/functions';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { syncAlerts } from '../../backend/alerts';
import { db } from '../../db';
import { notifications, workspaces } from '../../db/schema';

export default async () => {
  await syncAlerts();
  const { ALERT_SMTP_URL: smtp, ALERT_FROM_EMAIL: from } = process.env;
  if (!smtp || !from) return;
  const connection = db();
  const pending = await connection.select({ id: notifications.id, subject: notifications.subject, body: notifications.body, email: workspaces.alertEmail }).from(notifications).innerJoin(workspaces, eq(workspaces.id, notifications.workspaceId)).where(and(isNull(notifications.emailedAt), isNull(notifications.resolvedAt), isNotNull(workspaces.alertEmail))).orderBy(notifications.createdAt).limit(250);
  const transport = nodemailer.createTransport(smtp);
  const recipients = new Map<string, typeof pending>();
  for (const notice of pending) {
    if (!notice.email) continue;
    const list = recipients.get(notice.email) ?? [];
    list.push(notice);
    recipients.set(notice.email, list);
  }
  for (const [to, notices] of recipients) {
    try {
      await transport.sendMail({ from, to, subject: 'SmartStock AI · Inventory alerts', text: notices.map((notice) => `${notice.subject}\n${notice.body}`).join('\n\n') });
      for (const notice of notices) await connection.update(notifications).set({ emailedAt: new Date().toISOString() }).where(and(eq(notifications.id, notice.id), isNull(notifications.emailedAt)));
    } catch {
      console.error('SmartStock alert delivery failed.');
    }
  }
};

export const config: Config = { schedule: '0 3 * * *' };
