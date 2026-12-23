// Quantities use the same three decimal places as POS stock and purchase lines.
function stockUnits(quantity) {
  const value = Number(quantity);
  const units = Math.round(value * 1000);
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(units)) {
    throw new Error("Invalid stock quantity.");
  }
  return units;
}

function requireDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Enter a valid expiry date.");
  }
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Enter a valid expiry date.");
  }
  return value;
}

/**
 * Plan a sale against batches of one product. The result can be stored with
 * the sale and used for stock restoration on returns. This does not mutate stock.
 * The caller supplies the store's business date. Stock is eligible through the
 * printed expiry date. Undated batches can only be sold with tracking disabled.
 */
export function allocateStockBatches(batches, quantity, businessDate, trackingMode = "batch") {
  if (!["off", "single", "batch"].includes(trackingMode)) {
    throw new Error("Invalid expiry tracking mode.");
  }
  const today = requireDate(businessDate);
  let remaining = stockUnits(quantity);
  if (remaining === 0) throw new Error("Sale quantity must be greater than zero.");

  const ids = new Set();
  const eligible = [];
  for (const batch of batches) {
    const id = String(batch.id ?? "");
    if (!id || ids.has(id)) throw new Error("Each stock batch needs a unique ID.");
    ids.add(id);

    const available = stockUnits(batch.quantity);
    if (available === 0) continue;
    const expiry = batch.expiryDate ? requireDate(batch.expiryDate) : "";
    if (trackingMode !== "off" && (!expiry || expiry < today)) continue;
    eligible.push({ id, expiry, available });
  }

  // Sort equal expiries by stable ID so retries against the same stock select the same batches.
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  eligible.sort((a, b) => compare(a.expiry || "9999-12-31", b.expiry || "9999-12-31") || compare(a.id, b.id));

  const allocations = [];
  for (const batch of eligible) {
    const taken = Math.min(batch.available, remaining);
    allocations.push({ batchId: batch.id, quantity: taken / 1000 });
    remaining -= taken;
    if (remaining === 0) return allocations;
  }
  throw new Error("Not enough sellable stock for the requested quantity.");
}

/** Apply recorded sale allocations or restore them after a validated void/return. */
export function applyBatchAllocations(batches, allocations, direction) {
  if (direction !== "sale" && direction !== "restore") {
    throw new Error("Invalid batch stock movement.");
  }
  const remaining = new Map();
  for (const batch of batches) {
    const id = String(batch.id ?? "");
    if (!id || remaining.has(id)) throw new Error("Each stock batch needs a unique ID.");
    remaining.set(id, stockUnits(batch.quantity));
  }

  for (const allocation of allocations) {
    const id = String(allocation.batchId ?? "");
    if (!remaining.has(id)) throw new Error("Stock batch was not found.");
    const units = stockUnits(allocation.quantity);
    if (units === 0) throw new Error("A batch movement requires a positive quantity.");
    const next = remaining.get(id) + (direction === "sale" ? -units : units);
    if (next < 0 || !Number.isSafeInteger(next)) throw new Error("Invalid remaining stock for batch " + id + ".");
    remaining.set(id, next);
  }

  return batches.map(batch => ({ ...batch, quantity: remaining.get(String(batch.id)) / 1000 }));
}

/** Sellable quantity shown at the till, using the same expiry and reconciliation rules as checkout. */
export function sellableProductStock(product, businessDate) {
  const batches = product?.stockBatches;
  if (!Array.isArray(batches) || !batches.length) {
    try { return stockUnits(product?.stock ?? 0) / 1000; } catch { return 0; }
  }
  try {
    const today = requireDate(businessDate);
    const expected = stockUnits(product.stock);
    const ids = new Set();
    let total = 0, sellable = 0;
    for (const batch of batches) {
      const id = String(batch.id ?? "");
      if (!id || ids.has(id)) return 0;
      ids.add(id);
      const units = stockUnits(batch.quantity);
      total += units;
      if (!Number.isSafeInteger(total)) return 0;
      if (!units || !batch.expiryDate) continue;
      let expiry;
      try { expiry = requireDate(batch.expiryDate); } catch { continue; }
      if (expiry >= today) sellable += units;
    }
    return total === expected ? sellable / 1000 : 0;
  } catch { return 0; }
}
