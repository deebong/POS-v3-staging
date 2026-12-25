// Shared, dependency-free business logic (used by the demo engine and the UI).
// The Google Apps Script backend (apps-script/Code.gs) mirrors these rules.

export const DEFAULT_SETTINGS = {
  industryClothingEnabled: "true",
  industryComputerEnabled: "true",
  pluginDoorDelivery: "{}",
  pluginTableService: '{"enabled":false,"tables":[]}',
  storeName: "Marvels POS",
  address: "12, MG Road, Bengaluru, Karnataka 560001",
  phone: "",
  phoneNumbers: JSON.stringify([]),
  language: "en",
  logoUrl: "",
  brandLogoMode: "default", // default | custom
  brandTagline: "Grocery POS",
  faviconUrl: "",
  receiptLogoUrl: "",
  invoiceLogoData: "",
  receiptLogoData: "",
  upiQrUrl: "",
  taxId: "GSTIN 29ABCDE1234F1Z5",
  currency: "₹",
  taxLabel: "GST",
  gstSupplyDefault: "",
  upiId: "",
  upiIds: JSON.stringify([]), // [{ id, label, enabled }], first enabled item is default
  receiptCustomerName: "true",
  receiptCustomerPhone: "true",
  receiptFooter: "Thank you for shopping with us! Please visit again.",
  themeColor: "#0f9d58", // brand colour: buttons, icons, highlights
  themeMode: "light", // light | dark | system
  sidebarTheme: "light", // light | brand | dark
  productImageMode: "emoji", // emoji | photo
  invoiceTimezone: "Asia/Kolkata",
  gstInvoiceTheme: "classic", // classic | modern | minimal | emerald
  productLabelCode: "qr", // qr | barcode
  labelNamePct: "100", // 75–125%, applies to all print sizes
  labelSkuPct: "100",
  labelPricePct: "100",
};
export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

export const num = (v) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round3 = (n) => Math.round((n + Number.EPSILON) * 1000) / 1000;
export const isWeighed = (unit) => unit === "kg" || unit === "l";

/** Only https:// links and small base64 images are accepted as product photos. */
export function safeImageUrl(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (/^direct-image:[a-f0-9]{32}$/.test(s)) return s;
  if (s.length <= 50000 && /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(s)) return s;
  if (s.length <= 2000 && /^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return "";
}

/** "1.10.0" >= "1.2.0" style comparison; empty/unknown versions count as 0. */
export function versionAtLeast(v, min) {
  const a = String(v || "0").split(".").map(Number);
  const b = String(min).split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return true;
}

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Billing maths. Prices are tax-exclusive; the discount applies to the subtotal and
 * tax is then calculated on each line's discounted amount.
 * lines: [{ price, qty, taxRate }]   discount: { type: 'none'|'percent'|'amount', value }
 */
export function calcTotals(lines, discount = { type: "none", value: 0 }) {
  const priced = lines.map((l) => ({ ...l, lineSubtotal: round2(l.price * l.qty) }));
  const subtotal = round2(priced.reduce((s, l) => s + l.lineSubtotal, 0));
  const v = Number(discount.value) || 0;
  let disc = 0;
  if (discount.type === "percent") disc = round2((subtotal * Math.min(Math.max(v, 0), 100)) / 100);
  else if (discount.type === "amount") disc = Math.min(round2(Math.max(v, 0)), subtotal);
  const ratio = subtotal > 0 ? disc / subtotal : 0;
  const out = priced.map((l) => ({ ...l, lineTax: round2(l.lineSubtotal * (1 - ratio) * (l.taxRate / 100)) }));
  const tax = round2(out.reduce((s, l) => s + l.lineTax, 0));
  return { lines: out, subtotal, discount: disc, tax, total: round2(subtotal - disc + tax) };
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
export function invoiceNumber(id, date = new Date(), zone="Asia/Kolkata") {
  return `INV-${businessDayKey(date,zone).replace(/-/g,"")}-${pad(id, 5)}`;
}

/** A zero product typography value inherits the store label setting. */
export const labelOverride = value => [75,80,90,100,110,120,125].includes(Number(value)) ? Number(value) : 0;

/** Validates + normalises product input. Returns { data } or { error }. */
function warrantyMonths(v) {
  const n = Number(v || 0);
  if (!Number.isInteger(n) || n < 0 || n > 120) throw new Error("Warranty must be 0–120 months.");
  return n;
}

export function parseProduct(b) {
  const str = (v, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const numOr = (v, fallback) => {
    if (v === "" || v === null || v === undefined) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  };
  const name = str(b.name);
  if (!name) return { error: "Product name is required" };
  const price = numOr(b.price, 0);
  const cost = numOr(b.cost, 0);
  const taxRate = numOr(b.taxRate, 0);
  const stock = numOr(b.stock, 0);
  const reorderLevel = numOr(b.reorderLevel, 10);
  if ([price, cost, taxRate, stock, reorderLevel].some(Number.isNaN)) {
    return { error: "Price, cost, tax, stock and reorder level must be valid numbers" };
  }
  if (price < 0 || cost < 0 || stock < 0 || reorderLevel < 0) return { error: "Numbers cannot be negative" };
  if (taxRate < 0 || taxRate > 100) return { error: "Tax rate must be between 0 and 100" };
  const hsn = String(b.hsn ?? "").trim();
  if (hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn)) return { error: "HSN must contain 4, 6 or 8 digits" };
  let sku = str(b.sku, 40).toUpperCase();
  if (b.deviceSerial && String(b.deviceSerial).trim().toUpperCase() !== sku) throw new Error("Device serial must match its SKU.");
  if (!sku) sku = "P-" + Date.now().toString(36).toUpperCase();
  return {
    data: {
      sku,
      demoSource: /^catalog-v1:(grocery|oil|cosmetics|clothing|drone|computer|wholesale|refurbished|restaurant)$/.test(String(b.demoSource||"")) ? b.demoSource : "",
      barcode: str(b.barcode, 40) || null,
      name,
      nameTa: str(b.nameTa),
      category: str(b.category, 60) || "General",
      emoji: str(b.emoji, 8) || "🛒",
      unit: str(b.unit, 12).toLowerCase() || "pc",
      price: round2(price),
      cost: round2(cost),
      taxRate: round2(taxRate),
      hsn,
      stock: round3(stock),
      reorderLevel: round3(reorderLevel),
      isActive: b.isActive === undefined ? true : Boolean(b.isActive),
      imageUrl: safeImageUrl(b.imageUrl),
      labelNamePct: labelOverride(b.labelNamePct),
      labelSkuPct: labelOverride(b.labelSkuPct),
      labelPricePct: labelOverride(b.labelPricePct),
      deviceSerial: typeof b.deviceSerial === "string" && b.deviceSerial.trim() ? String(b.deviceSerial).trim().toUpperCase().slice(0,40) : "",
      warrantyMonths: warrantyMonths(b.warrantyMonths),
    },
  };
}

 // GST classification is explicit and captured at sale time; do not infer from current settings.
export const gstSupply = v => v === "intra" || v === "inter" ? v : "";
export function gstSplit(tax, supply) {
  const paise = Math.round(num(tax) * 100);
  const central = Math.floor(paise / 2);
  return supply === "intra" ? {cgst:central/100,sgst:(paise-central)/100,igst:0,unclassified:0}
    : supply === "inter" ? {cgst:0,sgst:0,igst:paise/100,unclassified:0}
    : {cgst:0,sgst:0,igst:0,unclassified:paise/100};
}
export function gstLineAmounts(sale, item) {
  const goodsSubtotal = num(sale.subtotal) - num(sale.delivery?.fee);
  const ratio = item.deliveryCharge ? 0 : goodsSubtotal > 0 ? num(sale.discount)/goodsSubtotal : 0;
  const taxable = round2(num(item.lineSubtotal)*(1-ratio));
  const tax = item.lineTax == null || item.lineTax === "" ? round2(num(item.lineSubtotal)*(1-ratio)*num(item.taxRate)/100) : round2(num(item.lineTax));
  return {taxable,tax,...gstSplit(tax,gstSupply(sale.gstSupply))};
}
export function hsnSummary(entries) {
  const groups = new Map();
  for (const {sale,item} of entries) {
    const hsn = String(item.hsn || ""), rate = num(item.taxRate), supply = gstSupply(sale.gstSupply);
    const key = JSON.stringify([hsn,rate,supply]);
    const row = groups.get(key) || {hsn,rate,supply,taxable:0,tax:0,cgst:0,sgst:0,igst:0,unclassified:0};
    const amounts = gstLineAmounts(sale,item);
    for (const k of ["taxable","tax","cgst","sgst","igst","unclassified"]) row[k]=round2(row[k]+amounts[k]);
    groups.set(key,row);
  }
  return [...groups.values()].sort((a,b)=>a.hsn.localeCompare(b.hsn)||a.rate-b.rate||a.supply.localeCompare(b.supply));
}

// Derive displayed tax components from captured line taxes, never today's product data.
export function invoiceTaxRows(sale, items, label = "Tax") {
  const supply=gstSupply(sale.gstSupply), total=round2(num(sale.tax));
  if(!supply) return [[label,total]];
  const parts=items.reduce((a,item)=>{const x=gstLineAmounts(sale,item);for(const k of ["cgst","sgst","igst"])a[k]=round2(a[k]+x[k]);return a;},{cgst:0,sgst:0,igst:0});
  if(round2(parts.cgst+parts.sgst+parts.igst)!==total) return [[label,total]];
  return supply==="intra"?[["CGST",parts.cgst],["SGST",parts.sgst]]:[["IGST",parts.igst]];
}


// Invoice display only. UTC storage and accounting-day boundaries are unchanged.
export function invoiceDateTime(value, timezone="Asia/Kolkata") {
  const d=new Date(value);
  if(!Number.isFinite(d.getTime()))return "—";
  let zone=timezone||"Asia/Kolkata";
  let fmt;
  const opts={day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:true,timeZoneName:"short"};
  try{fmt=new Intl.DateTimeFormat("en-GB",{...opts,timeZone:zone});}
  catch{zone="Asia/Kolkata";fmt=new Intl.DateTimeFormat("en-GB",{...opts,timeZone:zone});}
  const parts=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));
  return parts.day+" "+parts.month+" "+parts.year+", "+parts.hour+":"+parts.minute+" "+String(parts.dayPeriod||"").toUpperCase()+" ("+parts.timeZoneName+")";
}


// Calendar keys independent of the counter device's timezone. Date-only arithmetic
// is done in UTC to avoid DST and offset shifts.
export function businessDayKey(value, zone="Asia/Kolkata"){
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return "";
  const options={year:"numeric",month:"2-digit",day:"2-digit"};
  let fmt;
  try{fmt=new Intl.DateTimeFormat("en-CA",{...options,timeZone:zone||"Asia/Kolkata"});}
  catch{fmt=new Intl.DateTimeFormat("en-CA",{...options,timeZone:"Asia/Kolkata"});}
  const p=Object.fromEntries(fmt.formatToParts(date).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
}
export function shiftBusinessDay(key, days){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(key))return "";
  const d=new Date(key+"T12:00:00Z");if(!Number.isFinite(d.getTime()))return "";
  d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}

export function invoiceLogoSetting(value){
 const s=String(value||"").trim();
 return s.length<=45000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)?s:"";
}

// Strip a redundant display prefix only. Keep the stored registration untouched.
export function registrationNumber(value) {
  return String(value ?? "").trim().replace(/^(?:GSTIN(?:\s*[:#-]\s*|\s+))+/i, "");
}
