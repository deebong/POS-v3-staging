import { splitStored } from "./split-billing.js";
import { saleDeviceSnapshot } from "./device-warranty.js";
import { validateTableService, tableServiceNote } from "./table-service.js";
import { deliverySnapshot, advanceDelivery, validatePluginConfig } from "./plugins.js";
import { businessDayKey, invoiceLogoSetting } from "./logic.js";
import { allocateStockBatches, applyBatchAllocations } from "./stock-batches.mjs";
// Local "server": every backend action implemented on a plain in-memory database object.
// Used by "This PC only" mode directly, and by the offline-first (PC + Google Sheets) mode, which
// applies each change locally first and replays not-yet-synced changes on top of the last download.
// The Google Apps Script backend (apps-script/Code.gs) implements the same rules.
import { gstSupply, SETTING_KEYS, calcTotals, invoiceNumber, num, parseProduct, round2, round3 } from "./logic.js";

export const emptyDb = () => ({ products: [], sales: [], saleItems: [], movements: [], customers: [], settings: {} });

const nextId = (rows) => rows.reduce((m, r) => (r.id > m ? r.id : m), 0) + 1;
// Offline-first mode attaches db.$newId to hand out temporary (negative) ids until the sheet assigns real ones.
const newId = (db, table) => (typeof db.$newId === "function" ? db.$newId(table) : nextId(db[table]));
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
const cleanText = (v, max = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export function pubSale(s) {
  const { clientRef, ...rest } = s; // eslint-disable-line no-unused-vars
  return rest;
}

/** Finds a product by id, falling back to SKU (ids of products created offline change after syncing). */
export function findProduct(db, id, sku) {
  const n = Number(id);
  if (n) {
    const p = db.products.find((x) => x.id === n);
    if (p) return p;
  }
  return sku ? db.products.find((x) => same(x.sku, sku)) || null : null;
}

function movement(db, p, change, reason, reference, at) {
  db.movements.push({
    id: newId(db, "movements"),
    createdAt: at,
    productId: p.id,
    sku: p.sku,
    name: p.name,
    change,
    reason,
    reference: reference || "",
  });
}

function assertUnique(db, data, id) {
  for (const p of db.products) {
    if (p.id === id) continue;
    if (same(p.sku, data.sku)) throw new Error("A product with this SKU already exists");
    if (data.barcode && p.barcode && same(p.barcode, data.barcode)) {
      throw new Error("A product with this barcode already exists");
    }
  }
}

export function bootstrap(db, { days = 90 } = {}) {
  const since = Date.now() - days * 86400000;
  const sales = db.sales.filter((s) => new Date(s.createdAt).getTime() >= since).map(pubSale);
  const ids = new Set(sales.map((s) => s.id));
  return {
    settings: db.settings,
    products: db.products,
    customers: db.customers || [],
    sales,
    saleItems: db.saleItems.filter((i) => ids.has(i.saleId)),
    spreadsheetUrl: "",
    spreadsheetName: "",
  };
}


export function saveCustomer(db, { customer = {} }) {
  const name = cleanText(customer.name, 100) || "";
  const phone = cleanText(customer.phone, 30) || "";
  const email = cleanText(customer.email, 160) || "";
  if (!name && !phone && !email) throw new Error("Customer name, phone or email is required.");
  const id = String(customer.id || "");
  let cur = id ? (db.customers || []).find((x) => String(x.id) === id) : null;
  const now = new Date().toISOString();
  const data = {
    id: cur?.id || id || crypto.randomUUID(),
    name, phone, email,
    address: cleanText(customer.address, 500) || "",
    notes: cleanText(customer.notes, 500) || "",
    createdAt: cur?.createdAt || now,
    updatedAt: now,
    active: customer.active !== false,
  };
  db.customers ||= [];
  if (cur) Object.assign(cur, data); else db.customers.push(data);
  return { customer: data };
}

export function saveProduct(db, { product }) {
  const { data, error } = parseProduct(product || {});
  if (!data) throw new Error(error);
  const id = Number(product.id) || 0;
  const now = new Date().toISOString();
  if (id) {
    // Numeric IDs can differ between an offline snapshot and the cloud sheet after
    // imports or schema migrations. Fall back to the stable SKU before failing an edit.
    const cur = db.products.find((p) => p.id === id) ||
      (data.sku ? db.products.find((p) => same(p.sku, data.sku)) : null);
    if (!cur) throw new Error("Product not found. Refresh Inventory and try again; the product ID and SKU could not be matched.");
    assertUnique(db, data, cur.id);
    const { stock, demoSource, ...fields } = data; // eslint-disable-line no-unused-vars
    Object.assign(cur, fields, { updatedAt: now }); // stock only changes via adjustStock
    return { product: cur };
  }
  assertUnique(db, data, 0);
  const p = { id: newId(db, "products"), ...data, demoSource:"", createdAt: now, updatedAt: now };
  db.products.push(p);
  if (p.stock > 0) movement(db, p, p.stock, "initial", "Opening stock", now);
  return { product: p };
}

// Narrow, compare-and-set tax updates: never replace a full product snapshot.
export function updateProductTax(db,{changes}){
 if(!Array.isArray(changes)||!changes.length||changes.length>50)throw new Error("Select 1–50 products");
 const seen=new Set(),planned=[];
 for(const c of changes){
   const sku=String(c.sku||"").trim(),key=sku.toLowerCase();
   if(!sku||seen.has(key))throw new Error("Missing or duplicate SKU");
   seen.add(key);
   const p=db.products.find(x=>same(x.sku,sku));
   if(!p)throw new Error("Product not found: "+sku);
   const hsn=String(c.hsn??""),rate=Number(c.taxRate);
   if(!/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn)||c.taxRate===""||c.taxRate==null||!Number.isFinite(rate)||rate<0||rate>100)throw new Error("Invalid HSN or tax rate: "+sku);
   if(String(p.hsn||"")===hsn&&Number(p.taxRate)===round2(rate))continue;
   if(String(p.hsn||"")!==String(c.expectedHsn??"")||Number(p.taxRate)!==Number(c.expectedRate))throw new Error("Tax classification changed: "+sku+". Refresh and review.");
   planned.push({p,hsn,rate:round2(rate)});
 }
 const now=new Date().toISOString();
 for(const {p,hsn,rate} of planned)Object.assign(p,{hsn,taxRate:rate,updatedAt:now});
 return {products:planned.map(x=>x.p)};
}
export function importProducts(db, { products = [] }) {
  const created = [];
  let skipped = 0;
  const now = new Date().toISOString();
  for (const raw of products) {
    const { data } = parseProduct(raw || {});
    if (!data || db.products.some((p) => same(p.sku, data.sku) || (data.barcode && p.barcode && same(p.barcode, data.barcode)))) {
      skipped++;
      continue;
    }
    const p = { id: newId(db, "products"), ...data, createdAt: now, updatedAt: now };
    db.products.push(p);
    if (p.stock > 0) movement(db, p, p.stock, "initial", "Opening stock", now);
    created.push(p);
  }
  return { products: created, skipped };
}

export function deleteProduct(db, { id }) {
  const i = db.products.findIndex((p) => p.id === Number(id));
  if (i < 0) throw new Error("Product not found");
  db.products.splice(i, 1);
  return { ok: true };
}

/** lenient: used when replaying/syncing — clamps at zero instead of rejecting. */
function tracksExpiry(product) {
  return product.expiryMode === "single" || product.expiryMode === "batch";
}

function receiveStockBatch(db, product, quantity, reason, batch, assignExisting = false) {
  const qty = round3(Number(quantity));
  const id = cleanText(batch.id, 80);
  const expiryDate = String(batch.expiryDate || "");
  const unitCost = Number(batch.unitCost);
  const mrp = Number(batch.mrp);
  if (!id || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitCost) || unitCost < 0 || !Number.isFinite(mrp) || mrp < 0) {
    throw new Error("Enter a valid batch quantity, unit cost, and MRP.");
  }
  const existing = product.stockBatches || [];
  const match = existing.find(row => row.id === id);
  if (match) {
    if (match.expiryDate !== expiryDate || match.receivedQuantity !== qty || match.unitCost !== unitCost || match.mrp !== mrp) {
      throw new Error("This batch receipt ID is already in use.");
    }
    return product;
  }
  if (assignExisting && (tracksExpiry(product) || existing.length || qty !== num(product.stock))) {
    throw new Error("Stock changed since this form opened. Refresh inventory before assigning the batch.");
  }
  if (!assignExisting && !tracksExpiry(product) && num(product.stock) !== 0) {
    throw new Error("Existing stock must be counted into batches before enabling expiry tracking.");
  }
  const expiry = new Date(expiryDate + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || !Number.isFinite(expiry.getTime()) || expiry.toISOString().slice(0, 10) !== expiryDate) {
    throw new Error("Enter a valid expiry date.");
  }
  if (product.expiryMode === "single" && existing.some(row => row.quantity > 0 && row.expiryDate !== expiryDate)) {
    throw new Error("Single expiry mode requires the same expiry date for all stock on hand.");
  }
  const at = new Date().toISOString();
  product.expiryMode = product.expiryMode === "single" ? "single" : "batch";
  product.stockBatches = [...existing, { id, expiryDate, quantity: qty, receivedQuantity: qty, unitCost, mrp, receivedAt: at }];
  if (!assignExisting) {
    product.stock = round3(num(product.stock) + qty);
    movement(db, product, qty, "restock", cleanText(reason, 80), at);
  }
  product.updatedAt = at;
  return product;
}

export function adjustStock(db, { productId, mode, quantity, reason, batch }, { lenient = false, allowBatchReceipt = false } = {}) {
  const p = db.products.find((x) => x.id === Number(productId));
  if (!p) throw new Error("Product not found");
  if (batch) {
    if (!allowBatchReceipt || !["add", "assign-batch"].includes(mode)) throw new Error("Batch receiving is available on this PC only.");
    return { product: receiveStockBatch(db, p, quantity, reason, batch, mode === "assign-batch") };
  }
  if (tracksExpiry(p)) throw new Error("Adjust expiry-tracked stock by batch.");
  const m = mode === "remove" || mode === "set" ? mode : "add";
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty < 0 || (m !== "set" && qty === 0)) throw new Error("Enter a valid quantity");
  const before = num(p.stock);
  let after = m === "add" ? before + qty : m === "remove" ? before - qty : qty;
  if (after < 0) {
    if (!lenient) throw new Error("Stock cannot go below zero");
    after = 0;
  }
  const change = round3(after - before);
  const now = new Date().toISOString();
  p.stock = round3(after);
  p.updatedAt = now;
  if (change !== 0) movement(db, p, change, m === "add" ? "restock" : "adjustment", cleanText(reason, 80), now);
  return { product: p };
}

/**
 * Records an already-priced sale: stores it and takes the items out of stock. Never rejects for stock —
 * a sale that happened at the till (possibly offline) is a fact; stock may go negative and get corrected.
 */
export function applySale(db, sale, items) {
  const s = { ...sale };
  const batchStock = new Map();
  for (const item of items) {
    const p = findProduct(db, item.productId, item.sku);
    if (!p || !tracksExpiry(p)) continue;
    const allocations = item.batchAllocations;
    if (!Array.isArray(allocations) || round3(allocations.reduce((qty, part) => qty + num(part.quantity), 0)) !== round3(num(item.qty))) {
      throw new Error(`Missing batch allocations for ${p.name}`);
    }
    batchStock.set(p, applyBatchAllocations(batchStock.get(p) || p.stockBatches || [], allocations, "sale"));
  }
  const touched = [];
  const its = items.map((raw) => {
    const it = { ...raw };
    const p = findProduct(db, it.productId, it.sku);
    if (p) {
      it.productId = p.id;
      p.stock = round3(num(p.stock) - num(it.qty));
      p.updatedAt = s.createdAt;
      movement(db, p, -num(it.qty), "sale", s.invoiceNo, s.createdAt);
      if (!touched.includes(p)) touched.push(p);
    }
    return it;
  });
  for (const [product, batches] of batchStock) product.stockBatches = batches;
  db.sales.push(s);
  db.saleItems.push(...its);
  return { sale: s, items: its, products: touched };
}

/** opts.invoiceNo: optional (date) => string, used for device-scoped invoice numbers in offline mode. */
export function checkout(db, body, opts = {}) {
  if (!body || !Array.isArray(body.items) || !body.items.length) throw new Error("Cart is empty");
  if (body.items.length > 150) throw new Error("Too many lines in one bill");

  // Idempotency: a retried request with the same clientRef returns the original bill.
  if (body.clientRef) {
    const dup = db.sales.find((s) => s.clientRef === body.clientRef);
    if (dup) {
      return { sale: pubSale(dup), items: db.saleItems.filter((i) => i.saleId === dup.id), products: [], duplicate: true };
    }
  }

  const wanted = new Map();
  for (const it of body.items) {
    const pid = Number(it.productId);
    const qty = Number(it.qty);
    if (!Number.isInteger(pid) || pid === 0 || !Number.isFinite(qty) || qty <= 0) throw new Error("Invalid item in cart");
    wanted.set(pid, round3((wanted.get(pid) || 0) + qty));
  }
  const now = new Date();
  const businessDate = businessDayKey(now, db.settings?.invoiceTimezone);
  const lines = [];
  for (const [pid, qty] of wanted) {
    const p = db.products.find((x) => x.id === pid);
    if (!p || !p.isActive) throw new Error("A product in the cart is no longer available");
    if (p.deviceSerial && qty !== 1) throw new Error("Serialized devices must be sold one unit at a time.");
    if (num(p.stock) < qty) throw new Error(`Not enough stock for ${p.name} (available: ${num(p.stock)} ${p.unit})`);
    const batchAllocations = tracksExpiry(p) ? allocateStockBatches(p.stockBatches || [], qty, businessDate, p.expiryMode) : null;
    lines.push({ p, qty, batchAllocations });
  }

  const dType = body.discountType === "percent" || body.discountType === "amount" ? body.discountType : "none";
  const calc = calcTotals(
    lines.map(({ p, qty }) => ({ price: p.price, qty, taxRate: p.taxRate })),
    { type: dType, value: Number(body.discountValue) || 0 },
  );
  const delivery = deliverySnapshot(db.settings, calc, body.delivery);
  if (delivery) {
    calc.subtotal = round2(calc.subtotal + delivery.fee);
    calc.tax = round2(calc.tax + delivery.tax);
    calc.total = round2(calc.total + delivery.fee + delivery.tax);
  }
  if(body.paymentMethod==="split") throw new Error("Split bills require online restaurant table settlement.");
  const method = ["cash", "card", "upi"].includes(body.paymentMethod) ? body.paymentMethod : "cash";
  let paid = method === "cash" ? Number(body.amountPaid) : calc.total;
  if (!Number.isFinite(paid)) paid = calc.total;
  if (paid + 0.001 < calc.total) throw new Error("Amount received is less than the total due");
  paid = round2(paid);

  const id = newId(db, "sales");
  const invoiceNo = typeof opts.invoiceNo === "function" ? opts.invoiceNo(now) : invoiceNumber(id, now,db.settings?.invoiceTimezone);
  const sale = {
    id,
    invoiceNo,
    ...(delivery ? { delivery } : {}),
    customerName: delivery?.name || cleanText(body.customerName),
    customerPhone: delivery?.phone || cleanText(body.customerPhone, 24),
    customerAddress: delivery?.address || cleanText(body.customerAddress, 300),
    gstSupply: gstSupply(body.gstSupply),
    subtotal: calc.subtotal,
    discount: calc.discount,
    tax: calc.tax,
    total: calc.total,
    paymentMethod: method,
    amountPaid: paid,
    changeDue: method === "cash" ? round2(paid - calc.total) : 0,
    status: "completed",
    note: tableServiceNote(db.settings, body.tableService, body.note),
    createdAt: now.toISOString(),
    voidedAt: null,
    clientRef: cleanText(body.clientRef, 64),
  };
  const items = lines.map(({ p, qty, batchAllocations }, i) => ({
    ...(batchAllocations ? { batchAllocations } : {}),
    id: newId(db, "saleItems"),
    saleId: id,
    productId: p.id,
    name: p.name,
    sku: p.sku,
    emoji: p.emoji,
    unit: p.unit,
    price: p.price,
    cost: p.cost,
    qty,
    taxRate: p.taxRate,
    hsn: p.hsn || "",
    deviceSerial: p.deviceSerial || "", warrantyMonths: p.warrantyMonths || 0,
    lineSubtotal: calc.lines[i].lineSubtotal,
    lineTax: calc.lines[i].lineTax,
  }));
  const res = applySale(db, sale, items);
  return { sale: pubSale(res.sale), items: res.items, products: lines.map((l) => l.p) };
}

// Cumulative quantities per sale line prevent two partial returns from restoring the same units.
export function updateDelivery(db, { invoiceNo, status, assignee }) {
  return advanceDelivery(db.sales.find(s => same(s.invoiceNo, invoiceNo)), status, assignee);
}

export function restoreLocalReturn(db, { invoiceNo, items, returnNo }) {
  const sale = db.sales.find(row => same(row.invoiceNo, invoiceNo));
  if (!sale || sale.status === "voided") throw new Error("Only completed invoices can be returned.");
  if (!returnNo || !Array.isArray(items) || !items.length) throw new Error("Return details are required.");
  if ((sale.localReturnRefs || []).includes(returnNo)) return;

  const products = new Map();
  const returnedByLine = new Map();
  for (const request of items) {
    const item = db.saleItems.find(row => row.saleId === sale.id && row.id === Number(request.originalSaleItemId));
    if (!item) throw new Error("Original sale item not found.");
    const quantity = round3(Number(request.qty));
    let alreadyReturned = returnedByLine.get(item) ?? Number(item.batchReturnedQty || 0);
    if (!Number.isFinite(quantity) || quantity <= 0 || round3(alreadyReturned + quantity) > Number(item.qty)) {
      throw new Error("Return quantity exceeds the remaining quantity.");
    }
    const product = findProduct(db, item.productId, item.sku);
    if (!product) throw new Error("The returned product is no longer in inventory.");
    const stock = products.get(product) || { quantity: 0, batches: product.stockBatches };
    if (tracksExpiry(product)) {
      let needed = quantity;
      const restore = [];
      for (const batch of item.batchAllocations || []) {
        const skipped = Math.min(alreadyReturned, batch.quantity);
        alreadyReturned = round3(alreadyReturned - skipped);
        const restored = Math.min(needed, round3(batch.quantity - skipped));
        if (restored > 0) restore.push({ batchId: batch.batchId, quantity: restored });
        needed = round3(needed - restored);
        if (!needed) break;
      }
      if (needed) throw new Error("The original batch allocation is missing or incomplete.");
      stock.batches = applyBatchAllocations(stock.batches || [], restore, "restore");
    }
    stock.quantity = round3(stock.quantity + quantity);
    products.set(product, stock);
    returnedByLine.set(item, round3((returnedByLine.get(item) ?? Number(item.batchReturnedQty || 0)) + quantity));
  }
  const at = new Date().toISOString();
  for (const [product, stock] of products) {
    if (tracksExpiry(product)) product.stockBatches = stock.batches;
    product.stock = round3(num(product.stock) + stock.quantity);
    product.updatedAt = at;
    movement(db, product, stock.quantity, "return", returnNo, at);
  }
  for (const [item, quantity] of returnedByLine) item.batchReturnedQty = quantity;
  sale.localReturnRefs = [...(sale.localReturnRefs || []), returnNo];
}

export function voidSale(db, { id, invoiceNo }, { lenient = false } = {}) {
  const sale = db.sales.find((s) => (id ? s.id === Number(id) : same(s.invoiceNo, invoiceNo)));
  if (!sale) {
    if (lenient) return null;
    throw new Error("Invoice not found");
  }
  if (sale.status === "voided") {
    if (lenient) return null;
    throw new Error("This invoice is already voided");
  }
  if (sale.localReturnRefs?.length) throw new Error("An invoice with a completed return cannot be voided.");
  const items = db.saleItems.filter((i) => i.saleId === sale.id);
  const batchStock = new Map();
  for (const item of items) {
    const p = findProduct(db, item.productId, item.sku);
    if (!p || !tracksExpiry(p)) continue;
    if (!item.batchAllocations?.length) throw new Error(`Missing batch allocations for ${p.name}`);
    if (item.batchAllocations.some(allocation => allocation.returnedQuantity > 0)) {
      throw new Error("An invoice with a completed return cannot be voided.");
    }
    batchStock.set(p, applyBatchAllocations(batchStock.get(p) || p.stockBatches || [], item.batchAllocations, "restore"));
  }
  const iso = new Date().toISOString();
  const touched = [];
  for (const it of items) {
    const p = findProduct(db, it.productId, it.sku);
    if (!p) continue;
    p.stock = round3(p.stock + it.qty);
    p.updatedAt = iso;
    movement(db, p, it.qty, "void", sale.invoiceNo, iso);
    touched.push(p);
  }
  for (const [product, batches] of batchStock) product.stockBatches = batches;
  sale.status = "voided";
  sale.voidedAt = iso;
  return { sale: pubSale(sale), items, products: touched };
}

/**
 * Adds products (matched by SKU) and historical invoices (matched by invoice number) — used by
 * "Import data file" and "Load demo data". Nothing that already exists is changed, so it is safe to
 * import the same file twice. Imported invoices don't change stock (they're history).
 * payload: { products: [...], sales: [{ ...sale, items: [...] }], renumber?: boolean, settings?: {...} }
 */
export function importBulk(db, payload = {}) {
  for (const sale of (Array.isArray(payload.sales) ? payload.sales : [])) {
    if(sale.paymentMethod==="split" && !splitStored(sale.split,sale.total)) throw new Error("Invalid split payment record.");
    for (const item of (Array.isArray(sale?.items) ? sale.items : [])) saleDeviceSnapshot(item);
  }
  const products = Array.isArray(payload.products) ? payload.products : [];
  const sales = Array.isArray(payload.sales) ? payload.sales : [];
  const now = new Date().toISOString();
  const out = { productsAdded: 0, productsSkipped: 0, salesAdded: 0, salesSkipped: 0 };
  for (const raw of products) {
    const { data } = parseProduct(raw || {});
    if (!data || db.products.some((p) => same(p.sku, data.sku) || (data.barcode && p.barcode && same(p.barcode, data.barcode)))) {
      out.productsSkipped++;
      continue;
    }
    const p = { id: newId(db, "products"), ...data, createdAt: now, updatedAt: now };
    db.products.push(p);
    if (p.stock > 0) movement(db, p, p.stock, "initial", "Opening stock", now);
    out.productsAdded++;
  }
  const invoices = new Set(db.sales.map((s) => String(s.invoiceNo).toLowerCase()));
  let itemId = nextId(db.saleItems);
  for (const s of sales) {
    const items = Array.isArray(s && s.items) ? s.items : [];
    if (!items.length) {
      out.salesSkipped++;
      continue;
    }
    const t = s.createdAt ? new Date(s.createdAt) : new Date();
    const created = Number.isNaN(t.getTime()) ? now : t.toISOString();
    const id = newId(db, "sales");
    const invoiceNo = payload.renumber || !s.invoiceNo ? invoiceNumber(id, new Date(created),db.settings?.invoiceTimezone) : String(s.invoiceNo).slice(0, 40);
    if (invoices.has(invoiceNo.toLowerCase())) {
      out.salesSkipped++;
      continue;
    }
    invoices.add(invoiceNo.toLowerCase());
    const voided = s.status === "voided";
    db.sales.push({
      id,
      invoiceNo,
      customerName: cleanText(s.customerName),
      customerPhone: cleanText(s.customerPhone, 24),
      customerAddress: cleanText(s.customerAddress, 300),
      gstSupply: gstSupply(s.gstSupply),
      subtotal: num(s.subtotal),
      discount: num(s.discount),
      tax: num(s.tax),
      total: num(s.total),
      paymentMethod: s.paymentMethod==="split" ? "split" : ["cash", "card", "upi"].includes(s.paymentMethod) ? s.paymentMethod : "cash",
      ...(s.paymentMethod==="split" ? {split:splitStored(s.split,s.total)} : {}),
      amountPaid: num(s.amountPaid),
      changeDue: num(s.changeDue),
      status: voided ? "voided" : "completed",
      note: cleanText(s.note, 200),
      createdAt: created,
      voidedAt: voided ? s.voidedAt || created : null,
      clientRef: null,
    });
    for (const it of items) {
      const p = findProduct(db, 0, it.sku);
      db.saleItems.push({
        id: itemId++,
        saleId: id,
        productId: p ? p.id : 0,
        name: String(it.name || "").slice(0, 120),
        sku: String(it.sku || "").slice(0, 40),
        emoji: String(it.emoji || "🛒").slice(0, 8),
        unit: String(it.unit || "pc").slice(0, 12),
        price: num(it.price),
        cost: num(it.cost),
        qty: num(it.qty),
        taxRate: num(it.taxRate),
        hsn: /^(?:\d{4}|\d{6}|\d{8})$/.test(String(it.hsn ?? "")) ? String(it.hsn) : "",
        ...saleDeviceSnapshot(it),
        lineSubtotal: num(it.lineSubtotal),
        lineTax: num(it.lineTax),
      });
    }
    out.salesAdded++;
  }
  if (payload.settings && typeof payload.settings === "object") saveSettings(db, { settings: payload.settings });
  return out;
}

export function getSale(db, { invoiceNo, id }) {
  const sale = db.sales.find((s) => (id ? s.id === Number(id) : same(s.invoiceNo, invoiceNo || "")));
  if (!sale) return { sale: null, items: [] };
  return { sale: pubSale(sale), items: db.saleItems.filter((i) => i.saleId === sale.id) };
}

export function saveSettings(db, { settings = {} }) {
  for (const key of ["industryClothingEnabled","industryComputerEnabled"])
    if (key in settings && !["true","false"].includes(settings[key])) throw new Error("Invalid industry tool setting.");
  if (typeof settings.pluginDoorDelivery === "string") {
    let parsed; try { parsed=JSON.parse(settings.pluginDoorDelivery); } catch { throw new Error("Invalid delivery configuration."); }
    validatePluginConfig(parsed);
  }
  if (typeof settings.pluginTableService === "string") {
    let parsed; try { parsed=JSON.parse(settings.pluginTableService); } catch { throw new Error("Invalid table service settings."); }
    validateTableService(parsed);
  }
  for (const k of SETTING_KEYS) {
    if (typeof settings[k] === "string") db.settings[k] = ["invoiceLogoData","receiptLogoData"].includes(k)?invoiceLogoSetting(settings[k]):settings[k].trim().slice(0, ["pluginDoorDelivery","pluginTableService"].includes(k) ? 3000 : 300);
  }
  return { settings: db.settings };
}

/**
 * Re-applies a queued (not yet confirmed) operation on top of a fresh download from the sheet.
 * Must be tolerant: the sheet may have changed in the meantime (other counters, deleted products…).
 */
export function replayOp(db, op) {
  const p = op.payload || {};
  switch (op.type) {
    case "sale":
      if (p.sale && !db.sales.some((s) => s.invoiceNo === p.sale.invoiceNo)) applySale(db, p.sale, p.items || []);
      return;
    case "delivery.status":
      try { updateDelivery(db, p); } catch { /* remote conflict remains in the outbox */ }
      return;
    case "void":
      voidSale(db, { invoiceNo: p.invoiceNo }, { lenient: true });
      return;
    case "product.save": {
      const data = p.product || {};
      if (p.isCreate) {
        if (!db.products.some((x) => same(x.sku, data.sku))) db.products.push({ ...data });
        return;
      }
      const target = findProduct(db, p.id, p.matchSku);
      if (target) {
        const { stock, id, createdAt, ...fields } = data; // eslint-disable-line no-unused-vars
        if (!db.products.some((x) => x !== target && same(x.sku, fields.sku))) Object.assign(target, fields);
      }
      return;
    }
    case "product.tax": { updateProductTax(db,p); return; }
    case "product.delete": {
      const x = findProduct(db, p.id, p.sku);
      if (x) db.products.splice(db.products.indexOf(x), 1);
      return;
    }
    case "stock": {
      const x = findProduct(db, p.id, p.sku);
      if (x) adjustStock(db, { productId: x.id, mode: p.mode, quantity: p.quantity, reason: p.reason, batch: p.batch }, { lenient: true, allowBatchReceipt: p.mode === "assign-batch" });
      return;
    }
    case "import":
      for (const q of p.products || []) if (!db.products.some((x) => same(x.sku, q.sku))) db.products.push({ ...q });
      return;
    case "settings":
      saveSettings(db, { settings: p.settings || {} });
      return;
    case "customer.save":
      saveCustomer(db, { customer: p.customer || {} });
      return;
    default:
  }
}


 // Archive only explicitly tagged starter products. Keep stock and history intact.
 export function archiveDemoProducts(db,{skus=[]}) {
   if(!Array.isArray(skus)||!skus.length||skus.length>200) throw new Error("Select 1–200 starter products.");
   const wanted=new Set(skus.map(x=>String(x).toUpperCase()));
   const products=db.products.filter(p=>wanted.has(String(p.sku).toUpperCase()) && /^catalog-v1:(grocery|oil|cosmetics|clothing|drone|computer|wholesale|refurbished|restaurant)$/.test(p.demoSource||""));
   if(products.length!==wanted.size) throw new Error("Selection contains a non-demo or missing product.");
   const now=new Date().toISOString();
   for(const p of products){p.isActive=false;p.updatedAt=now;}
   return {products};
 }
