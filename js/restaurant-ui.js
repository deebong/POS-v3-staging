// Table management only. All item entry and payment happen in POS / Billing.
import { state } from "./store.js";
import { tableServiceConfig } from "./data/table-service.js";
import { listTableOrders, tableOrdersAvailable } from "./data/pos-table-orders.js";
import { esc, toast } from "./ui.js";
import { openInvoiceByNo } from "./sales.js";
let root=null, seq=0, orders=[];
function render(message="") {
  if (!root) return;
  const cfg=tableServiceConfig(state.settings);
  root.innerHTML=`<div class="table-management view-enter">
    <div class="page-head"><div><h2>Table management</h2><p class="muted">Monitor tables and open orders in the main billing screen.</p></div>
    <button class="btn btn-outline" data-action="refresh">Refresh</button></div>
    ${message ? `<p class="muted">${esc(message)}</p>` : ""}
    ${state.meta.features.includes("restaurant-kitchen-v1") ? '<p><a class="btn btn-outline" href="#/kitchen">Open kitchen board</a></p>' : ""}
    <section class="card card-pad"><h3>Tables</h3><div class="restaurant-tiles">${cfg.tables.map(t=>{
      const order=orders.find(o=>o.status==="open" && o.table===t);
      return `<a class="restaurant-tile ${order?"occupied":""}" href="#/pos?table=${encodeURIComponent(t)}"><b>${esc(t)}</b><span>${order?"Open order":"Available"}</span><small>Open in billing →</small></a>`;
    }).join("")}</div></section>
    ${state.meta.features.includes("restaurant-reservations-v1") ? '<p><a class="btn btn-outline" href="#/reservations">Table reservations</a></p>' : ""}
    <section class="card card-pad"><h3>Recent orders</h3>${orders.filter(o=>o.status!=="open").map(o=>
      `<div class="restaurant-history"><div><b>${esc(o.table)}</b><small>${esc(o.status)} · ${esc(o.invoiceNo || "")}</small></div>
      ${o.invoiceNo?`<button class="btn btn-outline btn-sm" data-invoice="${esc(o.invoiceNo)}">View invoice</button>`:""}</div>`).join("") || '<p class="muted">No recent orders.</p>'}</section></div>`;
}
async function load() {
  const n=++seq;
  if (!tableOrdersAvailable(state.meta)) { orders=[]; render("Connect and sync the updated restaurant backend to view shared tables."); return; }
  try {
    const r=await listTableOrders(); if (n!==seq || !root) return;
    orders=r.orders || []; render();
  } catch(e) { if (n===seq) render(e.message || "Could not load tables."); }
}
function click(e) {
  const b=e.target.closest("button"); if (!b) return;
  if (b.dataset.action==="refresh") void load();
  if (b.dataset.invoice) void openInvoiceByNo(b.dataset.invoice).then(found=>{
    if (!found) toast("Invoice unavailable. Sync and try again.","warn");
  }).catch(err=>toast(err.message,"error"));
}
export function mount(el) { root=el; orders=[]; root.addEventListener("click",click); render(); return load(); }
export function unmount() { ++seq; root?.removeEventListener("click",click); root=null; }
