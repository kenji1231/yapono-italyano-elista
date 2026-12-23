import type { SavedOrder } from './orders-store';

export function onOrderCreated(order: SavedOrder): void {
  // Deliberately local and side-effect-free.
  void order;
}
