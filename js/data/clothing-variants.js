// Clothing variants are ordinary POS products with their own SKU and stock.
export const MAX_VARIANTS = 50;

function labels(value, title) {
  const list = (Array.isArray(value) ? value : String(value || "").split(/[,\n]/))
    .map(x => String(x).trim()).filter(Boolean);
  if (!list.length || list.some(x => [...x].length > 24 || /[\x00-\x1f\x7f]/.test(x)))
    throw new Error("Enter " + title + " of 1–24 characters.");
  if (new Set(list.map(x => x.toLocaleLowerCase())).size !== list.length)
    throw new Error("Duplicate " + title + " are not allowed.");
  return list;
}

function token(label) {
  const ascii = label.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (ascii) return ascii.slice(0, 8);
  let hash = 2166136261;
  for (const c of label) hash = Math.imul(hash ^ c.codePointAt(0), 16777619);
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
}

function number(value, title, integer = false) {
  if (value === "" || value == null) throw new Error("Enter " + title + ".");
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n * 100)) ||
      Math.abs(n * 100 - Math.round(n * 100)) > 0.000001 || (integer && !Number.isSafeInteger(n)))
    throw new Error("Invalid " + title + ".");
  return n;
}

export function buildClothingVariants(input) {
  const name = String(input.name || "").trim(), category = String(input.category || "").trim() || "Clothing";
  const base = String(input.baseSku || "").trim().toUpperCase();
  if (!name || name.length > 120 || category.length > 60) throw new Error("Check the product name and category.");
  if (!/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(base)) throw new Error("Use a base SKU of 1–20 letters, digits or hyphens.");
  const sizes = labels(input.sizes, "sizes"), colors = labels(input.colors, "colours");
  if (sizes.length * colors.length > MAX_VARIANTS) throw new Error("Create at most 50 variants at a time.");
  const price = number(input.price, "price"), cost = number(input.cost || 0, "cost");
  const taxRate = number(input.taxRate || 0, "GST rate"), stock = number(input.stock || 0, "opening stock", true);
  const reorderLevel = number(input.reorderLevel ?? 10, "reorder level", true);
  const hsn = String(input.hsn || "").trim();
  if (taxRate > 100 || (hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn))) throw new Error("Check GST rate and HSN.");
  const rows = [];
  for (const size of sizes) for (const color of colors) {
    const variantName = name + " · " + size + " / " + color;
    if (variantName.length > 120) throw new Error("A variant name exceeds 120 characters.");
    rows.push({ name: variantName, sku: base + "-" + token(size) + "-" + token(color),
      category, unit: "pc", price, cost, taxRate, hsn, stock, reorderLevel, isActive: true });
  }
  validateVariantRows(rows);
  return rows;
}

export function validateVariantRows(rows, products = []) {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_VARIANTS) throw new Error("Invalid variant count.");
  const used = new Set(products.map(p => String(p.sku || "").toUpperCase()));
  for (const row of rows) {
    const sku = String(row.sku || "").toUpperCase();
    if (!sku || sku.length > 40 || used.has(sku)) throw new Error("Duplicate or existing SKU: " + sku);
    used.add(sku);
    number(row.price, "price");
    number(row.stock, "opening stock", true);
  }
  return rows;
}
