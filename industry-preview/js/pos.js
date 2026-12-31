import { bindDigits } from "./digits.js?v=quote32";
import { openQuoteDraft, openQuoteList } from "./quotes.js?v=quote33";
import { openKitchenPrint } from "./kitchen-print.js";
import { splitPlan } from "./data/split-billing.js";
import { createSplitDraft, splitEditorHtml, updateSplitPreview, applySplitField } from "./split-payment-ui.js";
import { tableServiceConfig } from "./data/table-service.js";
import { tableOrdersAvailable, kitchenChanges, sameTableLines, tableRequest, listTableOrders } from "./data/pos-table-orders.js";
// POS / Billing screen
import { deliveryQuote, pluginConfig } from "./data/plugins.js";
import { openDeliveryOrders } from "./delivery-ui.js";
import { round2, businessDayKey } from "./data/logic.js";
import { sellableProductStock } from "./data/stock-batches.mjs";
import { mediaHtml } from "./media.js";
import { qrUrl } from "./qr.js";
import { requestApproval, requiredRoleForDiscount } from "./approval.js";
import { calcTotals, gstSupply } from "./data/logic.js";
import { uid } from "./data/logic.js";
import { openScanner } from "./scanner.js";
import { openInvoiceByNo, showInvoiceModal } from "./sales.js";
import {
  catTint, categoryCounts, checkout, findByCode, isWeighed, productById, refreshData, state, stockStatus,
} from "./store.js";
import {
  $, $$, beep, confirmDialog, debounce, esc, fmtDateTime, hydrateIcons, icon, methodLabel, money, num, openModal, toast, setButtonBusy,
} from "./ui.js";

const LS_CART = "marvels.cart";
const LS_HELD = "marvels.held";
const LEGACY_LS_CART = ["fresh", "mart.cart"].join("");
const LEGACY_LS_HELD = ["fresh", "mart.held"].join("");
function migrateLegacyCartStorage() {
  try {
    if (!localStorage.getItem(LS_CART) && localStorage.getItem(LEGACY_LS_CART)) localStorage.setItem(LS_CART, localStorage.getItem(LEGACY_LS_CART));
    if (!localStorage.getItem(LS_HELD) && localStorage.getItem(LEGACY_LS_HELD)) localStorage.setItem(LS_HELD, localStorage.getItem(LEGACY_LS_HELD));
    localStorage.removeItem(LEGACY_LS_CART);
    localStorage.removeItem(LEGACY_LS_HELD);
  } catch { /* Storage can be unavailable in restricted contexts. */ }
}
migrateLegacyCartStorage();

const S = {
  cart: [], // [{ productId, qty }]
  discount: { type: "none", value: 0 },
  customer: { name: "", phone: "", address: "" },
  search: "",
  category: "all",
  discountOpen: false,
  tableOrder: null,
};
let root = null;
let focusLine = null;

/* ---------- persistence ---------- */
const persist = () =>
  localStorage.setItem(LS_CART, JSON.stringify({ cart: S.cart, discount: S.discount, customer: S.customer, tableOrder: S.tableOrder }));

function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(LS_CART) || "null");
    if (d) {
      S.cart = Array.isArray(d.cart) ? d.cart : [];
      S.discount = d.discount || { type: "none", value: 0 };
      S.customer = d.customer || { name: "", phone: "", address: "" };
      S.tableOrder = d.tableOrder || null;
    }
  } catch {
    /* ignore */
  }
}
const getHeld = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_HELD) || "[]");
  } catch {
    return [];
  }
};
const setHeld = (list) => localStorage.setItem(LS_HELD, JSON.stringify(list));

// Re-links cart lines after a sync (products created on this PC get their final id from the sheet) — by SKU.
function sanitize() {
  S.cart = S.cart
    .map((l) => ({ ...l, p: productById(l.productId) || (l.sku ? findByCode(l.sku) : null) }))
    .filter((l) => l.p && availableStock(l.p) > 0 && l.qty > 0)
    .map((l) => ({ productId: l.p.id, sku: l.p.sku, qty: Math.min(l.qty, availableStock(l.p)) }));
}

function resetOrder() {
  S.tableOrder = null;
  S.cart = [];
  S.discount = { type: "none", value: 0 };
  S.customer = { name: "", phone: "", address: "" };
  S.discountOpen = false;
  persist();
}

/* ---------- derived ---------- */
const cartItems = () => S.cart.map((l) => ({ l, p: productById(l.productId) })).filter((x) => x.p);
function totals() {
  const items = cartItems();
  return calcTotals(items.map(({ l, p }) => ({ price: p.price, qty: l.qty, taxRate: p.taxRate })), S.discount);
}
const stepFor = (p) => (!tableMode() && isWeighed(p.unit) ? 0.25 : 1);
let stockDayKey = "", stockDayCacheKey = "";
const availableStock = (p) => {
  const now = Date.now(), minute = Math.floor(now / 60000), zone = state.settings.invoiceTimezone || "Asia/Kolkata";
  const key = minute + ":" + zone;
  if (stockDayCacheKey !== key) {
    stockDayKey = businessDayKey(now, zone);
    stockDayCacheKey = key;
  }
  return sellableProductStock(p, stockDayKey);
};

const tableConfig = () => tableServiceConfig(state.settings);
const tableMode = () => Boolean(S.tableOrder);
const menuAllows = p => !tableMode() || tableConfig().menuCategories.includes(p.category);
function billingContext() {
  const type=S.discount.type || "none";
  return {discountType:type,discountValue:type==="none"?0:Math.round((Number(S.discount.value)||0)*100)/100,
    customerName:String(S.customer.name||"").trim().slice(0,80),
    customerPhone:String(S.customer.phone||"").trim().slice(0,24),
    customerAddress:String(S.customer.address||"").trim().slice(0,300)};
}
function tableDraftSaved() {
  if (!S.tableOrder || !sameTableLines(S.tableOrder,S.cart)) return false;
  const b=S.tableOrder.billingContext || {};
  const saved={discountType:b.discountType || "none",discountValue:Number(b.discountValue)||0,
    customerName:b.customerName||"",customerPhone:b.customerPhone||"",customerAddress:b.customerAddress||""};
  return JSON.stringify(saved)===JSON.stringify(billingContext());
}
let tableBusy = false;
function renderTableBar() {
  const bar = root && $("#posTableBar", root);
  if (!bar) return;
  const cfg = tableConfig(), order = S.tableOrder;
  bar.hidden = !cfg.enabled && !order;
  if (!cfg.enabled && !order) return;
  const saved = order && tableDraftSaved();
  bar.innerHTML = `<div class="pos-table-title"><small>RESTAURANT SERVICE</small><b>${order ? esc(order.table) : "Counter billing"}</b></div>
    <div class="pos-table-actions"><button class="btn btn-outline btn-sm" data-table-action="choose" ${tableBusy || !cfg.enabled ? "disabled" : ""}>${order ? "Change table" : "Select table"}</button>
    ${order ? `<button class="btn btn-outline btn-sm" data-table-action="save" ${tableBusy || saved ? "disabled" : ""}>Hold order</button>
      <button class="btn btn-outline btn-sm" data-table-action="ticket" title="Send preparation changes to the kitchen (optional)" ${tableBusy || !kitchenChanges(order,S.cart) ? "disabled" : ""}>Send to kitchen</button>
      ${order.tickets?.length ? '<button class="btn btn-outline btn-sm" data-table-action="print">Kitchen tickets</button>' : ""}
      <button class="btn btn-outline btn-sm" data-table-action="leave" ${tableBusy ? "disabled" : ""}>Leave table</button>` : ""}</div>`;
}
function kitchenTickets(order) {
  const modal=openModal({title:"Kitchen tickets",sub:order.table,size:"md",
    body:(order.tickets || []).map((t,i)=>`<div class="restaurant-ticket"><span><b>Ticket ${i+1}</b><small>${esc(fmtDateTime(t.at))}</small></span><button class="btn btn-outline btn-sm" data-ticket-index="${i}">Preview & print</button></div>`).join("")});
  modal.body.addEventListener("click",e=>{
    const b=e.target.closest("[data-ticket-index]"); if(!b) return;
    const t=order.tickets[Number(b.dataset.ticketIndex)]; if(!t) return;
    modal.close(); openKitchenPrint(t,order.table,Number(b.dataset.ticketIndex)+1);
  });
}
async function selectTable(requested = "") {
  if (tableBusy) return;
  if (!tableOrdersAvailable(state.meta)) return toast("Connect and sync the restaurant backend first.", "warn");
  tableBusy = true;
  try {
    const { orders = [] } = await listTableOrders();
    if (!root?.isConnected) return;
    const cfg = tableConfig();
    const availableTables = cfg.enabled ? cfg.tables : cfg.tables.filter(t=>orders.some(o=>o.status==="open" && o.table===t));
    if (requested && !availableTables.includes(requested)) return toast("This table has no open order. Refresh the table list.", "warn");
    const modal = openModal({title:"Select a table", sub:"Open an existing order or start a new one", size:"md",
      body:`<div class="pos-table-picker">${availableTables.map(t=>{
        const o=orders.find(x=>x.status==="open" && x.table===t);
        return `<button class="btn btn-outline" data-table-pick="${esc(t)}"><b>${esc(t)}</b><small>${o ? "Open order" : "Available"}</small></button>`;
      }).join("")}</div>`});
    const choose = async t => {
      if (!availableTables.includes(t)) return;
      if ((S.cart.length || S.tableOrder) && !await confirmDialog({title:"Switch table?",message:"Unsaved changes in the current billing cart will be discarded. Saved table orders remain on the server.",confirmText:"Switch table"})) return;
      const o=orders.find(x=>x.status==="open" && x.table===t);
      resetOrder();
      S.tableOrder=o || {id:crypto.randomUUID(),table:t,version:0,lines:[],sent:{},tickets:[]};
      S.cart=(o?.lines || []).map(l=>({productId:l.productId,qty:l.qty,sku:productById(l.productId)?.sku}));
      const b=o?.billingContext || {};
      S.discount={type:b.discountType||"none",value:Number(b.discountValue)||0};
      S.customer={name:b.customerName||"",phone:b.customerPhone||"",address:b.customerAddress||""};
      S.category="all"; S.search=""; const search=$("#posSearch",root); if(search) search.value="";
      persist(); syncInputs(); renderCats(); changed();
      modal.close(); toast(`${t} opened.`, "success");
    };
    modal.body.addEventListener("click", e=>{
      const b=e.target.closest("[data-table-pick]"); if(b) void choose(b.dataset.tablePick);
    });
    if (requested && cfg.tables.includes(requested)) {
      modal.close();
      await choose(requested);
    }
  } catch(e) { toast(e.message || "Could not load tables.", "error"); }
  finally { tableBusy=false; renderTableBar(); }
}
async function tableAction(action) {
  if (action==="choose") return selectTable();
  const order=S.tableOrder;
  if (!order || tableBusy) return;
  if (action==="print") return kitchenTickets(order);
  if (action==="leave") {
    if (!await confirmDialog({title:"Leave table?",message:"Unsaved cart changes will be discarded. Saved orders remain available.",confirmText:"Leave table"})) return;
    resetOrder(); syncInputs(); renderCats(); changed(); return;
  }
  tableBusy=true; renderTableBar();
  try {
    let target=order;
    if (action==="ticket" && (!order.version || !tableDraftSaved())) {
      const saved=await tableRequest("save",order,{lines:S.cart.map(l=>({productId:l.productId,qty:l.qty})),billingContext:billingContext()});
      if (!saved?.order) throw Error("Table order was not confirmed.");
      target=saved.order; S.tableOrder=target; persist();
    }
    const r=await tableRequest(action,target,action==="save" ? {lines:S.cart.map(l=>({productId:l.productId,qty:l.qty})),billingContext:billingContext()} : {});
    if (!r?.order) throw Error("Table order was not confirmed.");
    S.tableOrder=r.order; persist();
    toast(action==="save" ? "Table order saved." : "Kitchen ticket recorded.", "success");
  } catch(e) { toast(e.message || "Table order could not be updated. Reopen the table before retrying.", "error"); }
  finally { tableBusy=false; renderTableBar(); }
}

function visibleProducts() {
  const q = S.search.trim().toLowerCase();
  if (S.category === "popular") {
    const counts = new Map();
    for (const sale of state.sales.filter(x => x.status === "completed")) for (const it of state.items.get(sale.id) || []) counts.set(it.productId, (counts.get(it.productId) || 0) + Number(it.qty || 0));
    return state.products.filter(p => menuAllows(p) && counts.has(p.id)).sort((a,b) => (counts.get(b.id)||0) - (counts.get(a.id)||0)).slice(0, 24).filter(p => !q || p.name.toLowerCase().includes(q) || (p.nameTa || "").toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode||"").toLowerCase().includes(q));
  }
  return state.products.filter(
    (p) =>
      menuAllows(p) && (S.category === "all" || p.category === S.category) &&
      (!q ||
        p.name.toLowerCase().includes(q) ||
        (p.nameTa || "").toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || "").toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)),
  );
}

/* ---------- cart mutations ---------- */
function changed() {
  persist();
  renderCart();
  // Update cart badges in place so adding an item preserves the grid and scroll position.
  const quantities = new Map(S.cart.map(l => [l.productId, l.qty]));
  root?.querySelectorAll(".pcard").forEach(card => {
    const qty = quantities.get(Number(card.dataset.id));
    let badge = card.querySelector(".in-cart");
    if (!qty) { badge?.remove(); return; }
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "in-cart";
      card.prepend(badge);
    }
    badge.textContent = num(qty);
  });
  renderTableBar();
}

function setQty(pid, qty) {
  const p = productById(pid);
  const line = S.cart.find((l) => l.productId === pid);
  if (!p || !line) return;
  qty = !tableMode() && isWeighed(p.unit) ? Math.round(qty * 1000) / 1000 : Math.round(qty);
  if (tableMode()) qty=Math.min(qty,p.deviceSerial ? 1 : 99);
  if (!(qty > 0)) {
    S.cart = S.cart.filter((l) => l.productId !== pid);
    return changed();
  }
  const available = availableStock(p);
  if (available <= 0) { S.cart = S.cart.filter((l) => l.productId !== pid); return changed(); }
  if (qty > available) {
    qty = available;
    toast(`Only ${num(available)} ${p.unit} of ${p.name} available to sell`, "warn");
  }
  line.qty = qty;
  changed();
}

function addProduct(pid, { focus = false } = {}) {
  const p = productById(pid);
  if (!p) return false;
  if (!menuAllows(p)) { toast("Choose an item from the restaurant menu.", "warn"); return false; }
  if (tableMode() && (S.cart.find(l=>l.productId===pid)?.qty || 0)>=(p.deviceSerial ? 1 : 99)) {
    toast("Table item quantity limit reached.", "warn"); return false;
  }
  const available = availableStock(p);
  if (available <= 0) {
    toast(`${p.name} has no sellable stock`, "error");
    return false;
  }
  const line = S.cart.find((l) => l.productId === pid);
  if (line) {
    if (focus && isWeighed(p.unit)) {
      focusLine = pid;
      renderCart();
      return true;
    }
    setQty(pid, line.qty + 1);
  } else {
    S.cart.push({ productId: pid, sku: p.sku, qty: Math.min(1, available) });
    if (focus && isWeighed(p.unit)) focusLine = pid;
    changed();
  }
  return true;
}

/* ---------- rendering ---------- */
function renderCats() {
  const counts = categoryCounts(state.products.filter(menuAllows));
  const popularCount = (() => { const ids = new Set(); for (const sale of state.sales.filter(x => x.status === "completed")) for (const it of state.items.get(sale.id) || []) ids.add(it.productId); return ids.size; })();
  $("#posCats", root).innerHTML =
    `<button class="chip ${S.category === "all" ? "active" : ""}" data-cat="all">All items <span class="count">${state.products.filter(menuAllows).length}</span></button>` +
    `<button class="chip ${S.category === "popular" ? "active" : ""}" data-cat="popular">Most Popular <span class="count">${popularCount}</span></button>` +
    counts
      .map(
        ([c, n]) =>
          `<button class="chip ${S.category === c ? "active" : ""}" data-cat="${esc(c)}">${esc(c)} <span class="count">${n}</span></button>`,
      )
      .join("");
}

let gridLimit = 72, gridFilterKey = "";
function renderGrid() {
  const filterKey = JSON.stringify([S.category, S.search]);
  if (filterKey !== gridFilterKey) { gridFilterKey = filterKey; gridLimit = 72; }
  const list = visibleProducts();
  // Put the photographed sample items first in the public showroom. Searches
  // and popularity ranking keep their normal order.
  if (window.__MARVELS_SHOWROOM__ && !S.search.trim() && S.category !== "popular") {
    list.sort((a,b) => Number(!!b.imageUrl) - Number(!!a.imageUrl));
  }
  const inCart = new Map(S.cart.map((l) => [l.productId, l.qty]));
  const grid = $("#posGrid", root);
  if (!list.length) {
    grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="big">🔍</div><h4>No products found</h4><p>Try a different search or category.</p></div>`;
    return;
  }
  grid.innerHTML = list.slice(0, gridLimit)
    .map((p) => {
      const available = availableStock(p);
      const st = stockStatus({ ...p, stock: available });
      const stk =
        st === "out" ? (p.stock > 0 ? "No sellable stock" : "Out of stock") : st === "low" ? `Only ${num(available)} left` : `${num(available)} in stock`;
      const q = inCart.get(p.id);
      return `
      <button class="pcard" data-id="${p.id}" ${st === "out" ? "disabled" : ""} title="${esc(p.name)}">
        ${q ? `<span class="in-cart">${num(q)}</span>` : ""}
        <div class="pic" style="--tint:${catTint(p.category)}">${mediaHtml(p)}</div>
        <div class="nm">${esc(p.name)}${p.nameTa ? `<small class="secondary-name" lang="ta">${esc(p.nameTa)}</small>` : ""}</div>
        <div class="product-code" title="Internal SKU">${esc(p.sku)}</div>
        <div class="product-availability">
          <div class="price">${money(p.price)}<small>/${esc(p.unit)}</small></div>
          <div class="stk ${st}" aria-label="Stock availability: ${esc(stk)}">${esc(stk)}</div>
        </div>
      </button>`;
    })
    .join("") + (list.length > gridLimit
      ? `<button class="btn btn-outline" type="button" data-load-more style="grid-column:1/-1">Show more products (${gridLimit} of ${list.length})</button>`
      : "");
}

function renderCart() {
  const items = cartItems();
  const calc = totals();
  const count = items.length;
  $("#cartCount", root).textContent = count;
  $("#fabTotal", root).textContent = count ? `View cart · ${count} · ${money(calc.total)}` : "View cart";
  const heldN = getHeld().length;
  $("#heldCount", root).textContent = heldN ? heldN : "";
  $("#heldCount", root).classList.toggle("hidden", !heldN);

  const box = $("#cartLines", root);
  if (!count) {
    box.innerHTML = `<div class="cart-empty"><div><div class="big">🛒</div><b>Cart is empty</b>Tap a product, scan a QR / barcode<br/>or type a SKU in the search box.</div></div>`;
  } else {
    box.innerHTML = items
      .map(({ l, p }, i) => {
        const lineTotal = calc.lines[i].lineSubtotal;
        return `
        <div class="cline" data-id="${p.id}">
          <div class="thumb" style="background:${catTint(p.category)}">${mediaHtml(p)}</div>
          <div style="min-width:0"><div class="nm" title="${esc(p.name)}">${esc(p.name)}${p.nameTa ? `<small class="secondary-name" lang="ta">${esc(p.nameTa)}</small>` : ""}</div><div class="unit">${money(p.price)} / ${esc(p.unit)}${p.taxRate ? ` · ${num(p.taxRate)}% ${esc(state.settings.taxLabel)}` : ""}</div></div>
          <div class="total">${money(lineTotal)}</div>
          <div class="ctrl">
            <div class="stepper">
              <button data-act="dec" aria-label="Decrease">${icon("minus", "sm")}</button>
              <input data-act="qty" inputmode="decimal" value="${l.qty}" aria-label="Quantity" />
              <button data-act="inc" aria-label="Increase">${icon("plus", "sm")}</button>
            </div>
            <span class="uname">${esc(p.unit)}</span>
            <button class="icon-btn danger rm" data-act="rm" aria-label="Remove">${icon("trash")}</button>
          </div>
        </div>`;
      })
      .join("");
  }

  // summary
  const hasDisc = S.discount.type !== "none" && S.discount.value > 0;
  const discLabel = hasDisc
    ? `Discount (${S.discount.type === "percent" ? num(S.discount.value) + "%" : money(S.discount.value)})`
    : "Discount";
  $("#cartSummary", root).innerHTML = `
    <div class="sum-row"><span>Subtotal</span><b>${money(calc.subtotal)}</b></div>
    <div class="sum-row">
      <span>${discLabel} <button class="link-btn" id="discToggle">${hasDisc ? "Edit" : "+ Add"}</button></span>
      <b class="discount-val">${calc.discount > 0 ? "-" + money(calc.discount) : money(0)}</b>
    </div>
    ${
      S.discountOpen
        ? `<div class="discount-editor">
            <div class="segmented" id="discType">
              <button data-t="percent" class="${S.discount.type !== "amount" ? "active" : ""}">%</button>
              <button data-t="amount" class="${S.discount.type === "amount" ? "active" : ""}">${esc(state.settings.currency)}</button>
            </div>
            <input class="input" id="discValue" inputmode="decimal" placeholder="0" value="${hasDisc ? S.discount.value : ""}" />
            <button class="btn btn-sm btn-primary" id="discApply">Apply</button>
            ${hasDisc ? '<button class="btn btn-sm btn-danger-soft" id="discRemove">Remove</button>' : ""}
          </div>`
        : ""
    }
    <div class="sum-row"><span>${esc(state.settings.taxLabel)}</span><b>${money(calc.tax)}</b></div>
    <div class="sum-total"><span>Total</span><b>${money(calc.total)}</b></div>
    <div class="cart-checkout-actions">
      <button type="button" class="btn btn-outline cart-quote-btn" id="btnQuote" aria-label="Create price quotation" title="Create price quotation" ${!count || S.tableOrder ? "disabled" : ""}>${icon("receipt")}</button>
      <button type="button" class="btn btn-primary btn-lg" id="btnPay" ${count ? "" : "disabled"}>
        ${icon("card")} Charge ${money(calc.total)} <span class="kbd">F9</span>
      </button>
    </div>`;

  if (focusLine) {
    const inp = $(`.cline[data-id="${focusLine}"] input[data-act="qty"]`, root);
    if (inp) {
      inp.focus({ preventScroll: true });
      inp.select();
    }
    focusLine = null;
  }
  if (S.discountOpen) {
    const dv = $("#discValue", root);
    if (dv && document.activeElement !== dv) dv.focus();
  }
}

/* ---------- payment ---------- */
async function openPayment() {
  const items = cartItems();
  if (!items.length) return toast("Add items to the cart first", "warn");
  const calc = totals();
  const tableOrder=S.tableOrder;
  const counterKitchen=!tableOrder && tableConfig().enabled && items.every(({p})=>tableConfig().menuCategories.includes(p.category));
  const counterOrder=counterKitchen ? {id:"counter-"+crypto.randomUUID(),table:"Counter",version:0} : null;
  const tableLines=(tableOrder || counterOrder) ? S.cart.map(l=>({productId:l.productId,qty:l.qty})) : null;
  let splitDraft=null;
  // Render immediately from the current cart. Settlement revalidates prices, stock,
  // revision and split amounts on the server before recording payment.
  const splitLines=(tableOrder || counterOrder) ? items.map(({l,p})=>({productId:l.productId,name:p.name,qty:l.qty,price:p.price,taxRate:p.taxRate})) : [];
  if (tableOrder) {
    if (!tableOrdersAvailable(state.meta)) return toast("Connect and sync the restaurant backend before taking payment.", "warn");
    if (!state.meta.features?.includes("restaurant-auto-kitchen-v1")) return toast("Update the restaurant backend and sync before taking table payment.", "warn");
  }
  let total = calc.total;
  const deliveryEnabled=pluginConfig(state.settings).enabled;
  let fulfil="counter", quote=null;
  const delivery={name:S.customer.name||"",phone:S.customer.phone||"",address:S.customer.address||"",instructions:"",zoneId:""};
  const canSplit=Boolean(tableOrder && state.meta.features?.includes("restaurant-split-v1") && splitLines.length);
  let method = "cash";
  let busy = false;
  let supply = gstSupply(state.settings.gstSupplyDefault);
  const clientRef = uid(); // makes retries safe: the backend never charges the same bill twice

  const modal = openModal({
    title: "Take payment",
    sub: `${items.length} item${items.length > 1 ? "s" : ""}${S.customer.name ? " · " + S.customer.name : ""}${tableOrder ? " · " + tableOrder.table : ""}`,
    size: "md",
    body: "",
    footer: `<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-primary" id="payConfirm" style="min-width:180px">${icon("check")} Complete payment</button>`,
    onClose: () => setTimeout(focusSearch, 50),
  });
  const confirmBtn = modal.$("#payConfirm");
  modal.$("[data-cancel]").onclick = () => modal.close();

  const quick = () => {
    const opts = new Set();
    const notes = state.settings.currency === "₹" ? [10, 50, 100, 200, 500, 2000] : [5, 10, 20, 50, 100];
    for (const step of notes) {
      const v = Math.ceil(total / step) * step;
      if (v > total + 0.001) opts.add(v);
    }
    return [...opts].slice(0, 4);
  };

  let whatsappConsent=false;
  function render() {
    let panel = "";
    if (method === "cash") {
      panel = `
        <div class="field"><label for="payReceived">Amount received</label>
          <div class="input-group"><span class="addon">${esc(state.settings.currency)}</span>
          <input class="input" id="payReceived" inputmode="decimal" value="${total.toFixed(2)}" style="font-size:20px;font-weight:700;height:52px" /></div></div>
        <div class="quick-cash"><button type="button" data-cash="${total}">Exact</button>${quick()
          .map((v) => `<button type="button" data-cash="${v}">${money(v)}</button>`)
          .join("")}</div>
        <div class="change-box" id="changeBox"></div>`;
    } else if (method === "split") {
      panel=splitEditorHtml(total,splitLines,splitDraft);
    } else if (method === "card") {
      panel = `<div class="pay-note">${icon("card", "lg")}<div>Ask the customer to tap, insert or swipe their card on the terminal for <b>${money(total)}</b>, then confirm once approved.</div></div>`;
    } else {
      const s = state.settings;
      let defaultUpi = s.upiId || "";
      try { const ids = JSON.parse(s.upiIds || "[]"); const hit = ids.find(x => x && x.enabled !== false && x.id); if (hit) defaultUpi = hit.id; } catch {}
      const payload = defaultUpi
        ? `upi://pay?pa=${encodeURIComponent(defaultUpi)}&pn=${encodeURIComponent(s.storeName)}&am=${total.toFixed(2)}&cu=INR&tn=POS%20payment`
        : `${s.storeName} | PAY ${s.currency}${total.toFixed(2)}`;
      panel = `<div class="pay-qr"><img alt="Payment QR" src="${qrUrl(payload, { format: "svg" })}" /><div class="muted">Customer scans this QR to pay <b style="color:var(--text)">${money(total)}</b></div></div>`;
    }
    modal.body.innerHTML = `
      <div class="pay-total"><div class="lbl">Amount due</div><div class="amt">${money(total)}</div></div>
      ${tableOrder || (counterKitchen && fulfil==="counter") ? `<div class="pay-note"><b>${esc(tableOrder?.table || "Counter")}</b> · Restaurant order<br><small>Unsent items will be queued for the kitchen when payment is recorded.</small></div>` : ""}
      ${deliveryEnabled && !tableOrder ? `<div class="field"><label for="payFulfil">Fulfilment</label><select class="select" id="payFulfil"><option value="counter" ${fulfil==="counter"?"selected":""}>Counter</option><option value="delivery" ${fulfil==="delivery"?"selected":""}>Door Delivery</option></select></div>` : ""}
      ${fulfil==="delivery" ? `${pluginConfig(state.settings).zones.length?`<div class="field"><label for="payZone">Delivery zone</label><select class="select" id="payZone">${pluginConfig(state.settings).zones.map(z=>`<option value="${esc(z.id)}" ${delivery.zoneId===z.id?"selected":""}>${esc(z.name)} — ${money(z.fee)}</option>`).join("")}</select></div>`:""}<div class="field"><label>Delivery name<input class="input" data-delivery-field="name" maxlength="80" value="${esc(delivery.name)}"></label></div><div class="field"><label>Phone<input class="input" data-delivery-field="phone" type="tel" maxlength="24" value="${esc(delivery.phone)}"></label></div><div class="field"><label>Delivery address<textarea class="input" data-delivery-field="address" maxlength="300">${esc(delivery.address)}</textarea></label></div><div class="field"><label>Instructions (optional)<input class="input" data-delivery-field="instructions" maxlength="200" value="${esc(delivery.instructions)}"></label></div><p class="muted">Delivery fee ${money(quote.fee)} + tax ${money(quote.tax)}</p>` : ""}
      <div class="segmented full" id="payMethods" style="margin-bottom:16px">
        <button data-m="cash" class="${method === "cash" ? "active" : ""}">${icon("cash")} Cash</button>
        <button data-m="card" class="${method === "card" ? "active" : ""}">${icon("card")} Card</button>
        <button data-m="upi" class="${method === "upi" ? "active" : ""}">${icon("qr")} UPI / QR</button>
        ${canSplit ? `<button data-m="split" class="${method === "split" ? "active" : ""}">Split bill</button>` : ""}
      </div>
      ${String(state.settings.taxLabel).toUpperCase()==="GST" ? `<div class="field" style="margin-bottom:12px"><label for="payGstSupply">GST supply type</label><select class="select" id="payGstSupply"><option value="" ${!supply?"selected":""}>Unclassified</option><option value="intra" ${supply==="intra"?"selected":""}>Intra-state (CGST + SGST)</option><option value="inter" ${supply==="inter"?"selected":""}>Inter-state (IGST)</option></select></div>` : ""}
      ${panel}
      ${state.meta.whatsappAvailable && state.meta.mode !== "local" ? `<label class="wa-check"><input type="checkbox" id="payWhatsApp" ${whatsappConsent?"checked":""}> Customer agrees to receive this receipt on WhatsApp</label><p class="muted">Enter the customer phone before payment. In hybrid mode, delivery is queued after sync.</p>` : ""}`;
    const supplyField=modal.$("#payGstSupply");
    if(supplyField) supplyField.onchange=()=>{supply=gstSupply(supplyField.value);};
    if (method === "split") {
      confirmBtn.disabled=!updateSplitPreview(modal.body,total,splitLines,splitDraft,splitPlan);
    }
    if (method === "cash") {
      const inp = modal.$("#payReceived");
      inp.addEventListener("input", updateChange);
      inp.focus();
      inp.select();
      updateChange();
    }
  }

  const received = () => Number(String(modal.$("#payReceived")?.value || "").replace(/,/g, ""));
  function updateChange() {
    const box = modal.$("#changeBox");
    if (!box || busy) return;
    const r = received();
    const diff = Math.round((r - total) * 100) / 100;
    if (!Number.isFinite(r) || diff < 0) {
      box.className = "change-box short";
      box.innerHTML = `<span>${Number.isFinite(r) ? "Short by" : "Enter amount"}</span><b>${Number.isFinite(r) ? money(-diff) : "—"}</b>`;
      confirmBtn.disabled = true;
    } else {
      box.className = "change-box";
      box.innerHTML = `<span>Change due</span><b>${money(diff)}</b>`;
      confirmBtn.disabled = false;
    }
  }

  modal.body.addEventListener("input", e => {
    const field=e.target.dataset.deliveryField; if(field) delivery[field]=e.target.value;
    if(method==="split" && splitDraft) {
      applySplitField(e.target,splitDraft);
      confirmBtn.disabled=!updateSplitPreview(modal.body,total,splitLines,splitDraft,splitPlan);
    }
  });
  modal.body.addEventListener("change", e => {
    if(method==="split" && splitDraft) {
      const el=e.target;
      if(el.dataset.splitMode!==undefined || el.dataset.splitCount!==undefined) {
        const mode=el.dataset.splitMode!==undefined?el.value:splitDraft.mode;
        const count=el.dataset.splitCount!==undefined?Number(el.value):splitDraft.parts.length;
        const prior=splitDraft; splitDraft=createSplitDraft(total,splitLines,mode,count);
        splitDraft.parts.forEach((p,i)=>{if(prior.parts[i])p.method=prior.parts[i].method;});
        render(); return;
      }
      applySplitField(el,splitDraft);
      confirmBtn.disabled=!updateSplitPreview(modal.body,total,splitLines,splitDraft,splitPlan);
    }
    if(e.target.id==="payWhatsApp") {whatsappConsent=e.target.checked;return;}
    if(e.target.id==="payZone") {
      delivery.zoneId=e.target.value;
      try { quote=deliveryQuote(state.settings,calc,delivery.zoneId); total=round2(calc.total+quote.fee+quote.tax); render(); }
      catch(err) { toast(err.message,"warn"); }
      return;
    }
    if(e.target.id!=="payFulfil") return;
    if(e.target.value==="delivery") {
      delivery.zoneId=pluginConfig(state.settings).zones[0]?.id||"";
      try { quote=deliveryQuote(state.settings,calc,delivery.zoneId); }
      catch(err) { toast(err.message,"warn"); e.target.value="counter"; return; }
      fulfil="delivery"; total=round2(calc.total+quote.fee+quote.tax);
    } else { fulfil="counter"; quote=null; total=calc.total; }
    render();
  });
  modal.body.addEventListener("click", (e) => {
    if (busy) return;
    const m = e.target.closest("[data-m]");
    if (m) {
      method = m.dataset.m;
      if(method==="split" && !splitDraft) splitDraft=createSplitDraft(total,splitLines);
      confirmBtn.disabled = false;
      render();
      return;
    }
    const c = e.target.closest("[data-cash]");
    if (c) {
      modal.$("#payReceived").value = Number(c.dataset.cash).toFixed(2);
      updateChange();
    }
  });
  modal.el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !confirmBtn.disabled && !busy && e.target.tagName !== "BUTTON") {
      e.preventDefault();
      confirmBtn.click();
    }
  });

  confirmBtn.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    const restore=setButtonBusy(confirmBtn,"Processing…");
    try {
      if (tableOrder || (counterKitchen && fulfil==="counter")) {
        if (!tableOrdersAvailable(state.meta) || !state.meta.features?.includes("restaurant-auto-kitchen-v1")) throw Error("Connect and update the restaurant backend before recording this kitchen order.");
        const plan=method==="split" ? splitPlan(total,splitLines,splitDraft) : null;
        const splitSpec=plan ? {...splitDraft,expectedCents:plan.parts.map(p=>p.cents)} : undefined;
        const result=await tableRequest(tableOrder?"settleDraft":"settleCounter",tableOrder || counterOrder,{
          lines:tableLines,billingContext:billingContext(),
          expectedTotal:total,discountType:S.discount.type,discountValue:S.discount.value,
          customerName:S.customer.name,customerPhone:S.customer.phone,customerAddress:S.customer.address,
          gstSupply:String(state.settings.taxLabel).toUpperCase()==="GST"?supply:"",
          paymentMethod:method,amountPaid:method==="cash"?received():total,splitSpec,whatsappConsent
        });
        if (!result?.invoiceNo) throw Error("Settlement was not confirmed. Reopen the table before retrying.");
        if(result.kitchenQueued) toast("Kitchen ticket queued.", "success");
        modal.close(); resetOrder(); syncInputs(); renderCats(); changed();
        try {
          await refreshData();
          if (!await openInvoiceByNo(result.invoiceNo,{success:true,onNewSale:focusSearch}))
            toast("Payment recorded. Open the invoice from Invoices.", "success");
        } catch { toast("Payment recorded. Sync to view the invoice.", "warn"); }
        return;
      }
      const res = await checkout({
        items: S.cart.map((l) => ({ productId: l.productId, qty: l.qty })),
        discountType: S.discount.type,
        discountValue: S.discount.value,
        customerName: fulfil==="delivery"?delivery.name:S.customer.name,
        customerPhone: fulfil==="delivery"?delivery.phone:S.customer.phone,
        customerAddress: fulfil==="delivery"?delivery.address:S.customer.address,
        ...(fulfil==="delivery"?{delivery:{...delivery,expectedFee:quote.fee,expectedZoneName:quote.zoneName}}:{}),
        gstSupply: String(state.settings.taxLabel).toUpperCase()==="GST" ? supply : "",
        paymentMethod: method,
        amountPaid: method === "cash" ? received() : total,
        clientRef, whatsappConsent,
      });
      if(res.whatsappWarning) toast(res.whatsappWarning,"warn");
      modal.close();
      resetOrder();
      syncInputs();
      renderCats();
      changed();
      showInvoiceModal(res.sale, res.items, { success: true, onNewSale: focusSearch });
    } catch (err) {
      busy = false;
      restore();
      updateChange();
      toast(err.message, "error");
      if (/stock|available/i.test(err.message)) {
        await refreshData();
        sanitize();
        changed();
        modal.close();
      }
    }
  });

  render();
}

function loadQuoteCart(items,quote) {
  if(S.tableOrder || cartItems().length) {toast("Clear or hold the current order first.","warn");return false;}
  const lines=[];
  for(const item of items) {
    const p=productById(Number(item.id??item.productId));
    if(!p || !p.isActive || !Number.isFinite(Number(item.qty)) || item.qty<=0 || availableStock(p)<item.qty) {
      toast("An item is unavailable. Refresh inventory before billing.","warn");return false;
    }
    lines.push({productId:p.id,sku:p.sku,qty:Number(item.qty)});
  }
  if(!lines.length)return false;
  S.cart=lines; S.discount={type:"none",value:0};
  S.customer={name:quote.response?.name||quote.customerName||"",phone:quote.response?.phone||quote.customerPhone||"",address:quote.customerAddress||""};
  persist();syncInputs();changed();
  toast("Loaded at current prices. Reapply any approved discount before charging.");
  return true;
}
function takeOnlineQuoteRequest() {
  let raw;
  try {raw=sessionStorage.getItem("marvels.quoteRequest");sessionStorage.removeItem("marvels.quoteRequest");} catch {return;}
  if(!raw)return;
  try {
    const q=JSON.parse(raw);
    if(Date.now()-Number(q.at)>300000 || !Array.isArray(q.items))return;
    loadQuoteCart(q.items,{customerName:q.name,customerPhone:q.phone});
  } catch {toast("Could not load the online quote request.","warn");}
}

/* ---------- hold / recall ---------- */
function holdOrder() {
  if (tableMode()) return toast("Use Hold order to park this table order.", "warn");
  const items = cartItems();
  if (!items.length) return toast("Nothing to hold", "warn");
  const calc = totals();
  const held = getHeld();
  held.unshift({
    id: Date.now(),
    at: new Date().toISOString(),
    cart: S.cart,
    discount: S.discount,
    customer: S.customer,
    total: calc.total,
    count: items.length,
  });
  setHeld(held.slice(0, 20));
  resetOrder();
  syncInputs();
  changed();
  toast("Order put on hold");
}

function openHeld() {
  if (tableMode()) return toast("Leave the table before recalling a held counter order.", "warn");
  const modal = openModal({ title: "Held orders", sub: "Recall a parked order to continue billing", size: "md", body: "" });
  const draw = () => {
    const held = getHeld();
    modal.body.innerHTML = held.length
      ? `<div class="list">${held
          .map(
            (h) => `
        <div class="list-row" data-hid="${h.id}">
          <div class="thumb">${icon("pause")}</div>
          <div class="grow"><div class="t">${h.customer && h.customer.name ? esc(h.customer.name) : "Walk-in customer"}</div>
            <div class="s">${h.count} item${h.count > 1 ? "s" : ""} · ${esc(fmtDateTime(h.at))}</div></div>
          <b>${money(h.total)}</b>
          <button class="btn btn-sm btn-soft" data-recall>Recall</button>
          <button class="icon-btn danger" data-del aria-label="Delete">${icon("trash")}</button>
        </div>`,
          )
          .join("")}</div>`
      : `<div class="empty"><div class="big">🗂️</div><h4>No held orders</h4><p>Use the pause button to park the current order.</p></div>`;
  };
  draw();
  modal.body.addEventListener("click", (e) => {
    const row = e.target.closest("[data-hid]");
    if (!row) return;
    const id = Number(row.dataset.hid);
    if (e.target.closest("[data-del]")) {
      setHeld(getHeld().filter((h) => h.id !== id));
      draw();
      renderCart();
    } else if (e.target.closest("[data-recall]")) {
      if (cartItems().length) return toast("Hold or clear the current order first", "warn");
      const h = getHeld().find((x) => x.id === id);
      if (!h) return;
      S.cart = h.cart;
      S.discount = h.discount;
      S.customer = h.customer;
      sanitize();
      setHeld(getHeld().filter((x) => x.id !== id));
      persist();
      syncInputs();
      changed();
      modal.close();
      toast("Order recalled");
    }
  });
}

/* ---------- scanning ---------- */
export function startScan() {
  openScanner({
    title: "Scan items",
    continuous: true,
    onCode: async (code) => {
      if (/^INV-/i.test(code)) {
        const found = await openInvoiceByNo(code);
        return { ok: found, message: found ? "Invoice opened" : `Invoice ${code} not found` };
      }
      const p = findByCode(code);
      if (!p) return { ok: false, message: `No product for "${code}"` };
      if (availableStock(p) <= 0) return { ok: false, message: `${p.name} has no sellable stock` };
      const ok = addProduct(p.id);
      return { ok, message: ok ? `${p.emoji} ${p.name} added` : undefined };
    },
  });
}

/* ---------- helpers ---------- */
function focusSearch() {
  if (!root?.isConnected) return; // asynchronous focus after navigation must not access a detached view
  const el = $("#posSearch", root);
  if (el) {
    el.focus();
    el.select();
  }
}
function syncInputs() {
  const n = $("#custName", root);
  const ph = $("#custPhone", root), addr = $("#custAddress", root);
  if (n) n.value = S.customer.name || "";
  if (ph) ph.value = S.customer.phone || "";
  if (addr) addr.value = S.customer.address || "";
}
function clearSearch() {
  S.search = "";
  const el = $("#posSearch", root);
  if (el) el.value = "";
  renderGrid();
}

function onKey(e) {
  if (document.querySelector(".modal-backdrop")) return;
  if (e.key === "F2") { e.preventDefault(); focusSearch(); }
  else if (e.key === "F4") { e.preventDefault(); startScan(); }
  else if (e.key === "F8") { e.preventDefault(); holdOrder(); }
  else if (e.key === "F9") { e.preventDefault(); openPayment(); }
  else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); focusSearch(); }
}

/* ---------- lifecycle ---------- */
export async function mount(el) {
  root = el;
  el.classList.add("view-pos");
  restore();
  sanitize();
  S.discountOpen = false;

  el.innerHTML = `
  <div class="pos view-enter">
    <section class="pos-catalog">
      <div id="posTableBar" class="pos-table-bar" hidden></div>
      <div class="pos-search">
        <div class="search-box big"><span data-icon="search"></span>
          <input id="posSearch" class="input" autocomplete="off" placeholder="Search products, or scan a barcode / QR…  (F2)" /></div>
        <button class="btn btn-outline" id="posScan" style="height:48px;border-radius:14px"><span data-icon="scan"></span> Scan <span class="kbd">F4</span></button>
      </div>
      ${(pluginConfig(state.settings).enabled || state.sales.some(s=>s.delivery && s.status!=="voided")) ? `<button class="btn btn-outline" id="deliveryOrders" style="margin-bottom:10px">Delivery orders</button>` : ""}
      <div class="chips" id="posCats"></div>
      <div class="product-grid" id="posGrid"></div>
    </section>

    <aside class="pos-cart" id="posCart">
      <div class="cart-head">
        <h3>Current order</h3><span class="count" id="cartCount">0</span>
        <div class="tools">
          <button class="btn btn-sm btn-outline" id="btnQuotes" title="Price quotations">Quotes</button>
          <button class="btn btn-sm btn-outline" id="btnHeld" title="Held orders">${icon("list", "sm")} Held <span class="count hidden" id="heldCount" style="background:var(--amber-50);color:#b26a00;padding:0 7px;border-radius:99px;font-weight:800"></span></button>
          <button class="icon-btn bordered" id="btnHold" title="Put order on hold (F8)">${icon("pause")}</button>
          <button class="icon-btn danger bordered" id="btnClear" title="Clear order">${icon("trash")}</button>
          <button class="icon-btn bordered cart-close" id="cartClose" title="Close">${icon("x")}</button>
        </div>
      </div>
      <div class="cart-customer">
        <input class="input input-sm" id="custName" placeholder="Customer name (optional)" autocomplete="off" />
        <input class="input input-sm" id="custPhone" placeholder="Phone" autocomplete="off" inputmode="numeric" maxlength="15" />
        <input class="input input-sm" id="custAddress" placeholder="Customer address (optional, for GST bills)" autocomplete="street-address" />
      </div>
      <div class="cart-lines" id="cartLines"></div>
      <div class="cart-summary" id="cartSummary"></div>
    </aside>
    <button class="btn btn-primary btn-lg cart-fab" id="cartFab">${icon("cart")} <span id="fabTotal">View cart</span></button>
  </div>`;
  hydrateIcons(el);
  syncInputs();
  renderTableBar();
  $("#posTableBar",el).addEventListener("click",e=>{
    const b=e.target.closest("[data-table-action]"); if(b) void tableAction(b.dataset.tableAction);
  });
  const requestedTable=new URLSearchParams(location.hash.split("?")[1] || "").get("table");
  if(requestedTable) void selectTable(requestedTable);
  renderCats();
  renderGrid();
  renderCart();

  const search = $("#posSearch", el);
  search.addEventListener("input", debounce(() => { S.search = search.value; renderGrid(); }, 80));
  search.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const code = search.value.trim();
    if (!code) return;
    if (/^INV-/i.test(code)) {
      openInvoiceByNo(code).then((found) => {
        if (!found) toast(`Invoice ${code} not found`, "error");
      });
      clearSearch();
      return;
    }
    S.search = code;
    const exact = findByCode(code);
    if (exact) {
      if (addProduct(exact.id)) beep();
      clearSearch();
      return;
    }
    const list = visibleProducts();
    if (list.length === 1) {
      addProduct(list[0].id, { focus: true });
      clearSearch();
    } else if (!list.length) {
      toast(`No product found for "${code}"`, "error");
    }
  });

  $("#posScan", el).onclick = startScan;
  if ($("#deliveryOrders", el)) $("#deliveryOrders", el).onclick = openDeliveryOrders;
  $("#posCats", el).addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    S.category = b.dataset.cat;
    renderCats();
    renderGrid();
  });
  $("#posGrid", el).addEventListener("click", (e) => {
    if (e.target.closest("[data-load-more]")) { gridLimit += 72; renderGrid(); return; }
    const card = e.target.closest(".pcard");
    if (card && !card.disabled) {
      addProduct(Number(card.dataset.id), { focus: true });
    }
  });

  $("#custName", el).addEventListener("input", (e) => { S.customer.name = e.target.value; persist(); renderTableBar(); });
  bindDigits($("#custPhone", el), value=>{ S.customer.phone=value; persist(); renderTableBar(); });
  $("#custPhone", el).addEventListener("input", debounce((e) => {
    S.customer.phone = e.target.value;
    const raw = e.target.value.replace(/\D/g, "");
    if (raw.length >= 7) {
      const normalized = (value) => String(value || "").replace(/\D/g, "");
      const phoneMatches = (value) => {
        const candidate = normalized(value);
        return candidate.length >= 7 && (candidate === raw || candidate.slice(-10) === raw.slice(-10));
      };
      // Prefer the customer directory (which stores the current address), then fall
      // back to previous invoices for legacy customers not yet in the directory.
      const customer = state.customers.find(x => phoneMatches(x.phone));
      const sale = customer ? null : state.sales.find(x => phoneMatches(x.customerPhone) && x.customerName);
      if (customer || sale) {
        S.customer.name = customer?.name || sale.customerName || S.customer.name;
        S.customer.address = customer?.address || sale?.customerAddress || S.customer.address;
        $("#custName", el).value = S.customer.name;
        $("#custAddress", el).value = S.customer.address;
      }
    }
    persist();
    renderTableBar();
  }, 220));
  $("#custAddress", el).addEventListener("input", (e) => { S.customer.address = e.target.value; persist(); renderTableBar(); });

  const lines = $("#cartLines", el);
  lines.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    const row = e.target.closest(".cline");
    if (!btn || !row) return;
    const pid = Number(row.dataset.id);
    const p = productById(pid);
    const line = S.cart.find((l) => l.productId === pid);
    if (!p || !line) return;
    if (btn.dataset.act === "inc") setQty(pid, line.qty + stepFor(p));
    else if (btn.dataset.act === "dec") setQty(pid, line.qty - stepFor(p));
    else if (btn.dataset.act === "rm") {
      S.cart = S.cart.filter((l) => l.productId !== pid);
      changed();
    }
  });
  lines.addEventListener("change", (e) => {
    if (e.target.dataset.act !== "qty") return;
    const row = e.target.closest(".cline");
    const v = Number(String(e.target.value).replace(",", "."));
    setQty(Number(row.dataset.id), Number.isFinite(v) ? v : 0);
  });
  lines.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.dataset.act === "qty") {
      e.preventDefault();
      e.target.blur();
      focusSearch();
    }
  });

  const summary = $("#cartSummary", el);
  summary.addEventListener("click", async (e) => {
    if (e.target.closest("#discToggle")) {
      S.discountOpen = !S.discountOpen;
      renderCart();
    } else if (e.target.closest("#discType button")) {
      const t = e.target.closest("#discType button").dataset.t;
      $$("#discType button", summary).forEach((b) => b.classList.toggle("active", b.dataset.t === t));
    } else if (e.target.closest("#discApply")) {
      const active = $("#discType button.active", summary);
      const type = active ? active.dataset.t : "percent";
      let value = Number($("#discValue", summary).value) || 0;
      if (type === "percent") value = Math.min(value, 100);
      const subtotal = totals().subtotal;
      const minRole = requiredRoleForDiscount(subtotal, type, value);
      if (minRole) {
        try {
          await requestApproval({ action: "Discount", minRole, detail: `${type === "percent" ? value + "%" : money(value)} discount on ${money(subtotal)} subtotal` });
        } catch (err) { return toast(err.message, "warn"); }
      }
      S.discount = value > 0 ? { type, value } : { type: "none", value: 0 };
      S.discountOpen = false;
      changed();
    } else if (e.target.closest("#discRemove")) {
      S.discount = { type: "none", value: 0 };
      S.discountOpen = false;
      changed();
    } else if (e.target.closest("#btnQuote")) {
      openQuoteDraft({items:S.cart.map(l=>({productId:l.productId,sku:l.sku,qty:l.qty})),discount:S.discount,customerName:S.customer.name,customerPhone:S.customer.phone,customerAddress:S.customer.address});
    } else if (e.target.closest("#btnPay")) {
      openPayment();
    }
  });
  summary.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "discValue") $("#discApply", summary).click();
  });

  $("#btnHold", el).onclick = holdOrder;
  takeOnlineQuoteRequest();
  $("#btnQuotes", el).onclick = () => openQuoteList(loadQuoteCart);
  $("#btnHeld", el).onclick = openHeld;
  $("#btnClear", el).onclick = async () => {
    if (!cartItems().length) return;
    if (await confirmDialog({ title: "Clear order?", message: "All items will be removed from the current order.", confirmText: "Clear order", danger: true })) {
      resetOrder();
      syncInputs();
      changed();
      focusSearch();
    }
  };
  const cart = $("#posCart", el);
  const fab=$("#cartFab",el),close=$("#cartClose",el);
  fab.setAttribute("aria-controls","posCart");
  fab.setAttribute("aria-expanded","false");
  fab.onclick=()=>{cart.classList.add("open");fab.setAttribute("aria-expanded","true");close.focus({preventScroll:true});};
  close.onclick=()=>{cart.classList.remove("open");fab.setAttribute("aria-expanded","false");fab.focus({preventScroll:true});};

  document.addEventListener("keydown", onKey);
  if (window.innerWidth > 900) focusSearch();
}

/** Called by the app shell after a background sync changed products (e.g. another counter sold something). */
export function refresh() {
  if (!root) return;
  sanitize();
  persist();
  renderCats();
  renderGrid();
  renderCart();
  renderTableBar();
}

export function unmount() {
  document.removeEventListener("keydown", onKey);
  if (root) root.classList.remove("view-pos");
  root = null;
}



