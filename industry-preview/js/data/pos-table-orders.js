// Shared table-order transport. Orders are authoritative on the connected server.
import { backend, getConfig } from "./backend.js";
export function tableOrdersAvailable(meta) {
  return (window.__MARVELS_SHOWROOM__ || (getConfig().mode !== "local" && navigator.onLine)) &&
    meta.features?.includes("adaptive-table-v1");
}
export function kitchenChanges(order, cart = []) {
  const sent = order?.sent || {};
  const current = new Map(cart.map(l => [String(l.productId), Number(l.qty)]));
  return Object.keys(sent).some(id => (current.get(id) || 0) !== Number(sent[id].qty)) ||
    [...current].some(([id, qty]) => qty !== Number(sent[id]?.qty || 0));
}
export function sameTableLines(order, cart = []) {
  const a = new Map((order?.lines || []).map(l => [String(l.productId), Number(l.qty)]));
  const b = new Map(cart.map(l => [String(l.productId), Number(l.qty)]));
  return a.size === b.size && [...a].every(([id, qty]) => b.get(id) === qty);
}
export function tableRequest(operation, order, extra = {}) {
  return backend.restaurantManage({ operation, id: order.id, table: order.table,
    version: order.version || 0, operationId: crypto.randomUUID(), ...extra });
}
export function listTableOrders() { return backend.restaurantManage({ operation: "list" }); }

