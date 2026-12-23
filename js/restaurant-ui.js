// Table management only. All item entry and payment happen in POS / Billing.
import { state } from "./store.js";
import { tableServiceConfig } from "./data/table-service.js";
import { listTableOrders, tableOrdersAvailable } from "./data/pos-table-orders.js";
import { esc, toast, confirmDialog } from "./ui.js";
import { currentStaff } from "./staff.js";
import { tableRequest } from "./data/pos-table-orders.js";
import { openInvoiceByNo } from "./sales.js";
let root=null, seq=0, orders=[];
function render(message="") {
  if (!root) return;
  const cfg=tableServiceConfig(state.settings);
  root.innerHTML=`<div class="table-management view-enter">
    <div class="page-head"><div><h2>Table management</h2><p class="muted">Monitor tables and open orders in the main billing screen.</p></div>
    <div class="restaurant-page-actions"><button class="btn btn-outline" data-action="refresh">Refresh</button>${state.meta.features.includes("restaurant-kitchen-v1") ? '<a class="btn btn-outline" href="#/kitchen">Open kitchen board</a>' : ""}</div></div>
    ${!cfg.enabled ? '<div class="card card-pad"><b>Table Service is paused</b><p class="muted">Existing orders can still be completed. New table orders are disabled.</p></div>' : ""}
    ${message ? `<p class="muted">${esc(message)}</p>` : ""}
    <section class="card card-pad"><h3>Tables</h3><div class="restaurant-tiles">${cfg.tables.filter(t=>cfg.enabled || orders.some(o=>o.status==="open" && o.table===t)).map(t=>{
      const order=orders.find(o=>o.status==="open" && o.table===t);
      return `<article class="restaurant-table-card">
        <a class="restaurant-tile ${order?"occupied":""}" href="#/pos?table=${encodeURIComponent(t)}"><b>${esc(t)}</b><span>${order?"Open order":"Available"}</span><small>Open in billing →</small></a>
        ${order && state.meta.features.includes("restaurant-pause-v1") && ["admin","manager"].includes(currentStaff()?.role) ? `<div class="restaurant-table-actions"><button class="btn btn-outline btn-sm" data-cancel="${esc(order.id)}">Cancel order</button></div>` : ""}</article>`;
    }).join("")}</div></section>
    ${state.meta.features.includes("restaurant-reservations-v1") ? '<div class="restaurant-section-actions"><a class="btn btn-outline" href="#/reservations">Table reservations</a></div>' : ""}
    <section class="card card-pad"><h3>Recent orders</h3>${orders.filter(o=>o.status!=="open").map(o=>
      `<div class="restaurant-history"><div><b>${esc(o.table)}</b><small>${esc(o.status)} · ${esc(o.invoiceNo || "")}</small></div>
      ${o.invoiceNo?`<button class="btn btn-outline btn-sm" data-invoice="${esc(o.invoiceNo)}">View invoice</button>`:""}</div>`).join("") || '<p class="muted">No recent orders.</p>'}</section></div>`;
}
async function cancelOrder(order,button) {
  if (!await confirmDialog({title:"Cancel table order?",message:"This closes the order without payment and sends any required cancellation to the kitchen.",confirmText:"Cancel order"})) return;
  button.disabled=true;
  try {
    await tableRequest("cancelWithTicket",order);
    toast("Table order cancelled.","success");
    await load();
  } catch(e) { toast(e.message || "Could not cancel. Refresh before retrying.","error"); await load(); }
  finally { button.disabled=false; }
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
  if (b.dataset.cancel) {
    const order=orders.find(o=>o.id===b.dataset.cancel && o.status==="open");
    if (order) void cancelOrder(order,b);
  }
  if (b.dataset.invoice) void openInvoiceByNo(b.dataset.invoice).then(found=>{
    if (!found) toast("Invoice unavailable. Sync and try again.","warn");
  }).catch(err=>toast(err.message,"error"));
}
export function mount(el) { root=el; orders=[]; root.addEventListener("click",click); render(); return load(); }
export function unmount() { ++seq; root?.removeEventListener("click",click); root=null; }
