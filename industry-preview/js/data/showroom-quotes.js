// Browser-only quotation transport. No sale, payment or stock movement is recorded here.
import { idb } from "./idb.js";
import { calcTotals } from "./logic.js";

const publicQuote = ({ requestKey, ...quote }) => structuredClone(quote);
export async function showroomQuote(operation, payload, db, storage = idb) {
  if (!globalThis.__MARVELS_SHOWROOM__) throw Error("Showroom only.");
  const quotes = await storage.get("showroom.quotes") || [];
  if (operation === "list") return { quotes: quotes.map(publicQuote) };
  if (operation === "create") {
    if (!/^qt-[a-f0-9]{64}$/.test(payload.token || "")) throw Error("Invalid quote request.");
    const prior = quotes.find(q => q.requestKey === payload.token);
    if (prior) return { id: prior.id, quote: publicQuote(prior) };
    if (!Array.isArray(payload.items) || !payload.items.length || payload.items.length > 50) throw Error("Add up to 50 items.");
    const seen = new Set();
    const items = payload.items.map(l => {
      const id = Number(l.id), qty = Number(l.qty), p = db.products.find(x => x.id === id);
      if (!p?.isActive || seen.has(id) || !Number.isFinite(qty) || qty <= 0 || qty > 9999 ||
          Math.abs(Math.round(qty * 1000) - qty * 1000) > 0.000001 || (p.deviceSerial && qty !== 1)) throw Error("Invalid quote item.");
      seen.add(id);
      return { id, sku: p.sku, name: p.name, unit: p.unit, qty, price: p.price, taxRate: p.taxRate, hsn: p.hsn || "" };
    });
    const type = ["percent", "amount"].includes(payload.discountType) ? payload.discountType : "none";
    const value = Number(payload.discountValue) || 0;
    if (!Number.isFinite(value) || value < 0 || (type === "percent" && value > 100)) throw Error("Invalid discount.");
    const now = Date.now();
    const quote = { id: "QT-" + crypto.randomUUID(), requestKey: payload.token, storeName: db.settings.storeName,
      customerName: String(payload.customerName || "").slice(0,80), items,
      totals: calcTotals(items, { type, value }), status: "open", createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 15 * 86400000).toISOString() };
    quotes.unshift(quote);
    await storage.set("showroom.quotes", quotes);
    return { id: quote.id, quote: publicQuote(quote) };
  }
  const q = quotes.find(x => x.id === payload.id);
  if (!q) throw Error("Quote not found.");
  if (operation === "withdraw") {
    q.status = "withdrawn";
    await storage.set("showroom.quotes", quotes);
    return { id: q.id };
  }
  throw Error("Customer links require a connected store.");
}
