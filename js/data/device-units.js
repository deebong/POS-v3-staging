// Each serial is an ordinary SKU. No separate warranty or device registry is implied.
export function buildDeviceUnits(input, products = []) {
  const name = String(input.name || "").trim();
  const category = String(input.category || "").trim() || "Computers";
  if (!name || name.length > 75 || category.length > 60) throw new Error("Check the device name and category.");
  const serials = String(input.serials || "").split(/[\n,]/).map(s => s.trim().toUpperCase()).filter(Boolean);
  if (!serials.length || serials.length > 25) throw new Error("Enter 1–25 serial numbers.");
  const used = new Set(products.flatMap(p => [p.sku, p.barcode]).filter(Boolean).map(s => String(s).toUpperCase()));
  for (const serial of serials) {
    if (!/^[A-Z0-9][A-Z0-9._/-]{3,39}$/.test(serial)) throw new Error("Use 4–40 letters, digits, dots, slashes, underscores or hyphens for serials.");
    if (used.has(serial)) throw new Error("Duplicate or existing serial: " + serial);
    used.add(serial);
  }
  const number = (v, label) => {
    if (v === "" || v == null || !Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 100000000 || Math.abs(Number(v)*100-Math.round(Number(v)*100)) > 0.000001)
      throw new Error("Invalid " + label + ".");
    return Number(v);
  };
  const price = number(input.price, "selling price"), cost = number(input.cost, "cost");
  const taxRate = number(input.taxRate, "GST rate"), hsn = String(input.hsn || "").trim();
  if (taxRate > 100 || (hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn))) throw new Error("Check GST rate and HSN.");
  const months = Number(input.warrantyMonths ?? 0);
  if (!Number.isInteger(months) || months < 0 || months > 120) throw new Error("Warranty must be 0–120 months.");
  return serials.map(sku => ({ deviceSerial:sku, warrantyMonths:months, name: name + " · " + sku, sku, category, unit:"pc", price, cost, taxRate, hsn, stock:1, reorderLevel:0, isActive:true }));
}
