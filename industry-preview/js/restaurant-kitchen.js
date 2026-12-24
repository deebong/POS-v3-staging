import { openKitchenPrint } from "./kitchen-print.js";
// Connected kitchen workflow. Orders and tickets remain in the shared restaurant backend.
import { backend, getConfig } from "./data/backend.js";
import { state } from "./store.js";
import { tableOrdersAvailable } from "./data/pos-table-orders.js";
import { esc, icon, toast } from "./ui.js";

const labels={queued:"Queued",preparing:"Preparing",ready:"Ready"};
const next={queued:"preparing",preparing:"ready"};
const actions={queued:"Start preparing",preparing:"Mark ready"};
let root=null, timer=null, sequence=0, offset=0, nextOffset=null, busy=false;
const pending=new Map();
let visibleTickets=[];

function age(at) {
  const ms=Date.now()-new Date(at).getTime();
  if (!Number.isFinite(ms)) return "Time unavailable";
  const minutes=Math.max(0,Math.floor(ms/60000));
  return minutes<1?"Just now":minutes<60?minutes+" min ago":Math.floor(minutes/60)+" hr "+minutes%60+" min ago";
}
function card(t) {
  const changes=(t.changes||[]).map(c=>`<li class="${c.qty<0?"kitchen-removal":""}"><b>${c.qty<0?"−":"+"}${esc(Math.abs(c.qty))}</b><span>${esc(c.name)}</span></li>`).join("");
  return `<article class="kitchen-ticket"><header><div><strong>${esc(t.table)}</strong><small>${esc(age(t.at))}</small></div><span class="kitchen-status ${esc(t.status)}">${esc(labels[t.status]||t.status)}</span></header>
    <ul>${changes}</ul><button class="btn btn-outline" data-preview-ticket="${esc(t.id)}" data-preview-order="${esc(t.orderId)}">${icon("printer")} Preview ticket</button>${next[t.status]?`<button class="btn btn-primary" data-order="${esc(t.orderId)}" data-ticket="${esc(t.id)}" data-revision="${Number(t.revision)}" data-next="${next[t.status]}">${actions[t.status]}</button>`:""}</article>`;
}
function render(tickets) {
  if (!root) return;
  visibleTickets=tickets;
  root.innerHTML=`<div class="kitchen-board view-enter"><div class="page-head"><div><h2>Kitchen board</h2><p class="muted">Track tickets sent from table billing. Changes and cancellations appear as separate tickets.</p></div>
    <button class="btn btn-outline" data-action="refresh">${icon("refresh")} Refresh</button></div>
    <div class="kitchen-columns">${Object.keys(labels).map(status=>{
      const rows=tickets.filter(t=>t.status===status);
      return `<section class="kitchen-column"><h3>${labels[status]} <span>${rows.length}</span></h3>${rows.map(card).join("")||'<p class="muted">No tickets on this page.</p>'}</section>`;
    }).join("")}</div>
    <div class="kitchen-pages"><button class="btn btn-outline" data-action="prev" ${offset===0?"disabled":""}>Previous</button><span>Page ${Math.floor(offset/100)+1}</span><button class="btn btn-outline" data-action="next" ${nextOffset===null?"disabled":""}>Next</button></div>
    <p class="muted kitchen-note">Ready tickets stay on the board for 24 hours. Refreshes automatically while open.</p></div>`;
}
function message(text) {
  if(root) root.innerHTML=`<div class="card card-pad"><h2>Kitchen board</h2><p class="muted">${esc(text)}</p><button class="btn btn-outline" data-action="refresh">Refresh</button></div>`;
}
async function load() {
  if (!root || busy) return;
  if (!tableOrdersAvailable(state.meta) || !state.meta.features.includes("restaurant-kitchen-v1")) {
    message("Connect and sync the updated restaurant backend to use the kitchen board."); return;
  }
  const seq=++sequence; busy=true;
  try {
    const r=await backend.restaurantManage({operation:"kitchen.list",offset});
    if (!root || seq!==sequence) return;
    nextOffset=r.nextOffset??null;
    render(r.tickets||[]);
  } catch(e) {
    if(root && seq===sequence) message(e.message||"Could not load kitchen tickets.");
  } finally { if(seq===sequence) busy=false; }
}
async function advance(b) {
  if (busy) return;
  const {order,ticket,revision,next:status}=b.dataset;
  if (!next[status] && status!=="ready") return;
  const key=[order,ticket,revision,status].join(":");
  if (!pending.has(key)) pending.set(key,crypto.randomUUID());
  busy=true; b.disabled=true;
  try {
    await backend.restaurantManage({operation:"kitchen.update",id:order,ticketId:ticket,
      revision:Number(revision),status,operationId:pending.get(key)});
    pending.delete(key);
  } catch(e) {
    toast(e.message||"Update not confirmed. Refresh before retrying.","warn");
    // Retain the operation ID for a retry after an uncertain network result.
  } finally {
    busy=false;
    if(root) await load();
  }
}
function click(e) {
  const b=e.target.closest("button"); if(!b || b.disabled) return;
  if(b.dataset.previewTicket) {
    const t=visibleTickets.find(t=>t.id===b.dataset.previewTicket && t.orderId===b.dataset.previewOrder);
    if(t) openKitchenPrint(t,t.table);
    return;
  }
  if(b.dataset.ticket) { void advance(b); return; }
  if(busy) return;
  if(b.dataset.action==="prev") offset=Math.max(0,offset-100);
  if(b.dataset.action==="next" && nextOffset!==null) offset=nextOffset;
  if(b.dataset.action) void load();
}
function tick() {
  if(root && !document.hidden && navigator.onLine && !busy) void load();
}
export function mount(el) {
  root=el; offset=0; nextOffset=null; busy=false;
  root.addEventListener("click",click);
  root.innerHTML='<p class="muted">Loading kitchen tickets…</p>';
  timer=setInterval(tick,30000);
  return load();
}
export function unmount() {
  ++sequence; clearInterval(timer); root?.removeEventListener("click",click);
  root=null; busy=false; pending.clear();
}
