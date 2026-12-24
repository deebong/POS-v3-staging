// Built-in, reviewed extensions only. No executable code is loaded from store settings.
export const PLUGINS = Object.freeze({
  doorDelivery: Object.freeze({ id: "doorDelivery", key: "pluginDoorDelivery", name: "Door Delivery" }),
  tableService: Object.freeze({ id: "tableService", key: "pluginTableService", name: "Table Service" }),
});
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const moneyValue = n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000000 && round(n) === n;
export const DELIVERY_STATES = Object.freeze(["pending", "preparing", "out", "delivered"]);
export const DELIVERY_LABELS = Object.freeze({ pending: "Pending", preparing: "Preparing", out: "Out for delivery", delivered: "Delivered" });
export function deliveryZones(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 20) throw new Error("Use up to 20 delivery zones.");
  const ids = new Set();
  return raw.map(zone => {
    if (!zone || typeof zone !== "object" || Array.isArray(zone)) throw new Error("Invalid delivery zone.");
    const id = String(zone.id || "").trim(), name = String(zone.name || "").trim();
    if (!/^[a-z0-9-]{1,32}$/.test(id) || !name || name.length > 60 || ids.has(id) || !moneyValue(zone.fee)) throw new Error("Check each delivery zone name and fee.");
    ids.add(id);
    return { id, name, fee: zone.fee };
  });
}

export function validatePluginConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid delivery configuration.");
  for (const key of ["fee","minimum"]) if (raw[key] != null && !moneyValue(raw[key])) throw new Error("Invalid delivery amount.");
  if (raw.taxRate != null && (typeof raw.taxRate !== "number" || !Number.isFinite(raw.taxRate) || raw.taxRate < 0 || raw.taxRate > 100)) throw new Error("Invalid delivery tax rate.");
  if (raw.hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(String(raw.hsn))) throw new Error("Invalid HSN/SAC.");
  deliveryZones(raw.zones);
  return raw;
}
export function pluginConfig(settings = {}) {
  let raw = {};
  try { raw = JSON.parse(settings[PLUGINS.doorDelivery.key] || "{}"); } catch {}
  try { validatePluginConfig(raw); } catch { raw = {}; }
  const fee = moneyValue(raw.fee) ? raw.fee : 0;
  const minimum = moneyValue(raw.minimum) ? raw.minimum : 0;
  const taxRate = typeof raw.taxRate === "number" && raw.taxRate >= 0 && raw.taxRate <= 100 && Number.isFinite(raw.taxRate) ? raw.taxRate : 0;
  const hsn = /^(?:\d{4}|\d{6}|\d{8})$/.test(String(raw.hsn || "")) ? String(raw.hsn) : "";
  return { enabled: raw.enabled === true, fee, minimum, taxRate, hsn, zones: deliveryZones(raw.zones) };
}
export function deliveryQuote(settings, goods, zoneId = "") {
  const cfg = pluginConfig(settings);
  if (!cfg.enabled) throw new Error("Door Delivery is disabled.");
  if (round(goods.subtotal - goods.discount) < cfg.minimum) throw new Error("Order is below the delivery minimum.");
  const zone = cfg.zones.length ? cfg.zones.find(x => x.id === zoneId) : null;
  if (cfg.zones.length && !zone) throw new Error("Choose a delivery zone.");
  if (!cfg.zones.length && zoneId) throw new Error("Delivery zone is no longer available.");
  const fee = zone ? zone.fee : cfg.fee;
  const tax = round(fee * cfg.taxRate / 100);
  return { fee, taxRate: cfg.taxRate, tax, hsn: cfg.hsn, zoneId: zone?.id || "", zoneName: zone?.name || "" };
}
export function deliverySnapshot(settings, goods, input) {
  if (!input) return null;
  const quote = deliveryQuote(settings, goods, input.zoneId || "");
  if (input.expectedFee != null && Number(input.expectedFee) !== quote.fee) throw new Error("Delivery fee changed. Refresh the checkout.");
  if (input.expectedZoneName != null && String(input.expectedZoneName) !== quote.zoneName) throw new Error("Delivery zone changed. Refresh the checkout.");
  const clean = (v, n) => String(v || "").trim().slice(0, n);
  const address = clean(input.address, 300), phone = clean(input.phone, 24), name = clean(input.name, 80);
  if (!address || !name || !/^\+?[\d\s()-]{7,24}$/.test(phone)) throw new Error("Enter a delivery name, phone and address.");
  return { ...quote, address, phone, name, instructions: clean(input.instructions, 200), assignee: "", status: "pending" };
}
export function advanceDelivery(sale, status, assignee = "") {
  if (!sale || sale.status === "voided" || !sale.delivery) throw new Error("Delivery order not found or voided.");
  const current = DELIVERY_STATES.indexOf(sale.delivery.status), next = DELIVERY_STATES.indexOf(status);
  if (next < 0 || current < 0 || (next !== current && next !== current + 1)) throw new Error("Delivery status changed. Refresh the order.");
  sale.delivery = { ...sale.delivery, status, assignee: String(assignee || sale.delivery.assignee || "").trim().slice(0, 80) };
  return { sale };
}
// A delivery charge is a non-stock invoice line, generated only for display.
export function invoiceLines(sale, items) {
  const d = sale?.delivery;
  if (!d || !d.fee) return items;
  return [...items, { name: "Delivery charge", sku: "", unit: "service", qty: 1, price: d.fee, taxRate: d.taxRate,
    hsn: d.hsn || "", lineSubtotal: d.fee, lineTax: d.tax, deliveryCharge: true }];
}

