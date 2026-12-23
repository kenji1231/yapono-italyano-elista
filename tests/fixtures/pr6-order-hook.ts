import { appendFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, isAbsolute, resolve } from 'node:path';
import type { SavedOrder } from '../../src/lib/orders-store';

export function onOrderCreated(order: SavedOrder): void {
  const dbPath = process.env.ORDERS_DB_PATH || '';
  const log = process.env.PLAYWRIGHT_PR6_NOTIFICATION_LOG || '';
  const sandbox = resolve('.pr1-generated/pr3-qa') + (process.platform === 'win32' ? '\\' : '/');
  if (process.env.PLAYWRIGHT_PR6_MOCK !== '1' || !isAbsolute(dbPath) || !isAbsolute(log) || dbPath !== resolve(dbPath)
    || log !== resolve(log) || !dbPath.startsWith(sandbox) || !log.startsWith(sandbox) || dirname(log) !== dirname(dbPath)) {
    throw new Error('PR6 mock hook requires an isolated QA database and local notification log');
  }
  const database = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const saved = database.prepare('SELECT status, total FROM orders WHERE id = ?').get(Number(order.orderId.slice(3)));
    if (saved?.status !== 'new' || saved.total !== order.total) throw new Error('Mock hook ran before the order was saved');
    appendFileSync(log, JSON.stringify({
      channel: 'telegram-mock', orderId: order.orderId, status: 'new', total: order.total, itemCount: order.items.length,
    }) + '\n', { encoding: 'utf8' });
  } finally { database.close(); }
}
