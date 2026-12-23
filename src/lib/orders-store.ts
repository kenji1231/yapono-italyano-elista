import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { PricedOrder } from './order-schema';

export const orderStatuses = ['new', 'accepted', 'cooking', 'in_transit', 'completed', 'cancelled'] as const;
export type OrderStatus = typeof orderStatuses[number];
export type OrderPeriod = 'today' | 'yesterday' | 'all';
export type SavedOrder = PricedOrder & { orderId: string; status: OrderStatus };

const numberFor = (id: number) => 'YI-' + String(id).padStart(4, '0');

export function parseOrderNumber(value: string) {
  if (!/^YI-\d{4,15}$/.test(value)) return null;
  const id = Number(value.slice(3));
  return id > 0 && Number.isSafeInteger(id) && numberFor(id) === value ? id : null;
}

type Row = { id: number; status: OrderStatus; payload: string };
const saved = (row: Row): SavedOrder => ({ ...(JSON.parse(row.payload) as PricedOrder), orderId: numberFor(row.id), status: row.status });

export function canMoveOrder(from: OrderStatus, to: OrderStatus, pickup: boolean) {
  if (from === to) return true;
  if (from === 'completed' || from === 'cancelled') return false;
  if (to === 'cancelled') return true;
  return (from === 'new' && to === 'accepted') || (from === 'accepted' && to === 'cooking')
    || (from === 'cooking' && to === (pickup ? 'completed' : 'in_transit'))
    || (from === 'in_transit' && to === 'completed');
}

function range(period: OrderPeriod, now: Date) {
  if (period === 'all') return { sql: '', args: [] as string[] };
  const day = new Date(now.getTime() + 3 * 3600000).toISOString().slice(0, 10);
  const elistaMidnight = Date.parse(day + 'T00:00:00+03:00');
  const from = elistaMidnight - (period === 'yesterday' ? 86400000 : 0);
  return { sql: 'WHERE created_at >= ? AND created_at < ?', args: [new Date(from).toISOString(), new Date(from + 86400000).toISOString()] };
}

export function openOrders(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(resolve(file)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout=3000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('new','accepted','cooking','in_transit','completed','cancelled')),
      total INTEGER NOT NULL CHECK(total >= 0),
      payload TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS order_dates ON orders(created_at);
    CREATE INDEX IF NOT EXISTS order_status_ids ON orders(status, id);
  `);

  return {
    add(order: PricedOrder): SavedOrder {
      const row = db.prepare("INSERT INTO orders (created_at,status,total,payload) VALUES (?,'new',?,?)")
        .run(order.createdAt, order.total, JSON.stringify(order));
      return { ...order, orderId: numberFor(Number(row.lastInsertRowid)), status: 'new' };
    },
    list(period: OrderPeriod, now = new Date()) {
      const { sql, args } = range(period, now);
      const orders = db.prepare('SELECT id,status,payload FROM orders ' + sql + ' ORDER BY id DESC LIMIT 200')
        .all(...args).map((row) => saved(row as Row));
      const summary = db.prepare("SELECT count(*) count, COALESCE(sum(CASE WHEN status = 'completed' THEN total ELSE 0 END), 0) revenue FROM orders " + sql).get(...args);
      const latest = db.prepare("SELECT coalesce(max(id), 0) id FROM orders WHERE status = 'new'").get();
      return { orders, count: Number(summary?.count), revenue: Number(summary?.revenue), latestNew: Number(latest?.id) };
    },
    move(id: number, status: OrderStatus) {
      const row = db.prepare('SELECT id,status,payload FROM orders WHERE id = ?').get(id) as Row | undefined;
      if (!row) return { result: 'missing' } as const;
      const order = saved(row);
      if (!canMoveOrder(order.status, status, order.pickup)) return { result: 'conflict' } as const;
      const update = db.prepare('UPDATE orders SET status=? WHERE id=? AND status=?').run(status, id, order.status);
      if (Number(update.changes) < 1) return { result: 'conflict' } as const;
      return { result: 'ok', order: { ...order, status } } as const;
    },
    close() { db.close(); },
  };
}

let store: ReturnType<typeof openOrders> | undefined;
export const ordersStore = () => store ??= openOrders(process.env.ORDERS_DB_PATH || 'data/private/orders.sqlite');
