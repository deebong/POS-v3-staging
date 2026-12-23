import { backend, getConfig } from "./data/backend.js";
import { state, refreshData } from "./store.js";
import { tableServiceConfig } from "./data/table-service.js";
import { esc, money, toast, confirmDialog } from "./ui.js";

const newId = () => crypto.randomUUID();
let root=null, orders=[], draft=null, dirty=false, busy=false, quote=null, pending=null, disposed=false;
let menuQuery="", menuCategory="";
const ready=()=>getConfig().mode!=="local" && state.meta.features.includes("restaurant-orders-v1");
const copy=o=>JSON.parse(JSON.stringify(o));
const changes=()=>{
  if(!draft) return false;
  const sent=draft.sent || {}, current=new Map(draft.lines.map(l=>[String(l.productId),l.qty]));
  return Object.keys(sent).some(k=>current.get(k)!==sent[k].qty) ||
    draft.lines.some(l=>!sent[l.productId] || sent[l.productId].qty!==l.qty);
};
function menuItems(){
  const cfg=tableServiceConfig(state.settings), cats=cfg.menuCategories || [], q=menuQuery.trim().toLowerCase();
  return state.products.filter(p=>p.isActive && cats.includes(p.category) &&
    (!menuCategory || p.category===menuCategory) &&
    (!q || [p.name,p.sku,p.barcode,p.category].some(v=>String(v || "").toLowerCase().includes(q))))
    .sort((a,b)=>a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}
function menuResults(){
  const list=menuItems();
  if(!list.length)return '<p class="muted restaurant-menu-empty">No matching menu items.</p>';
  return list.slice(0,80).map(p=>{
    const qty=draft?.lines.find(l=>l.productId===p.id)?.qty || 0;
    const unavailable=Number(p.stock)<=qty || qty>=(p.deviceSerial?1:99) || busy;
    return '<button class="restaurant-menu-item" data-action="menu-add" data-id="'+p.id+'"'+(unavailable?' disabled':'')+'>'+
      '<span class="restaurant-menu-category">'+esc(p.category)+'</span><strong>'+esc(p.name)+'</strong>'+
      '<span class="restaurant-menu-bottom"><b>'+esc(money(p.price))+'</b><span aria-hidden="true">+</span></span></button>';
  }).join('')+(list.length>80?'<p class="muted">Showing 80 items. Narrow your search.</p>':'');
}
function menuMarkup(cfg){
  const cats=cfg.menuCategories || [];
  if(!state.meta.features.includes("restaurant-menu-v1") || !cats.length)
    return '<div class="restaurant-menu-empty"><b>Set up your menu</b><p class="muted">In Settings → PRO features → Restaurant, select the inventory categories for this menu. Update Code.gs and sync first if needed.</p></div>';
  return '<div class="restaurant-menu"><div class="restaurant-head"><h4>Menu</h4></div>'+
    '<label class="field"><span class="sr-only">Search menu</span><input class="input" id="restaurantMenuSearch" placeholder="Search menu items…" value="'+esc(menuQuery)+'"></label>'+
    '<div class="restaurant-menu-filters" aria-label="Menu categories">'+["",...cats].map((c,i)=>
      '<button class="restaurant-menu-filter '+(menuCategory===c?'active':'')+'" data-action="menu-category" data-index="'+i+'" aria-pressed="'+(menuCategory===c)+'">'+esc(c || "All menu")+'</button>').join('')+'</div>'+
    '<div class="restaurant-menu-grid">'+menuResults()+'</div></div>';
}
function updateMenu(){
  const grid=root?.querySelector(".restaurant-menu-grid");
  if(grid)grid.innerHTML=menuResults();
  root?.querySelectorAll('[data-action="menu-category"]').forEach(b=>{
    const cats=["",...(tableServiceConfig(state.settings).menuCategories || [])];
    const active=cats[Number(b.dataset.index)]===menuCategory;
    b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));
  });
}
function onInput(e){if(e.target.id==="restaurantMenuSearch"){menuQuery=e.target.value;updateMenu();}}
function render(){
  if(!root || disposed) return;
  const cfg=tableServiceConfig(state.settings);
  if(!ready() || !navigator.onLine){
    root.innerHTML='<div class="card card-pad"><h3>Shared restaurant tables</h3><p>Connect to the updated Apps Script backend and sync while online to use shared tables. Counter billing remains available.</p><a class="btn btn-outline" href="#/pos">Open counter billing</a></div>';
    return;
  }
  const open=orders.filter(o=>o.status==="open"), recent=orders.filter(o=>o.status!=="open");
  const available=cfg.tables.filter(t=>!open.some(o=>o.table===t));
  const disabled=busy?' disabled':'';
  const menuScroll=root.querySelector(".restaurant-menu-grid")?.scrollTop || 0;
  root.innerHTML='<div class="restaurant-board"><section class="card card-pad"><div class="restaurant-head"><div><span class="restaurant-kicker">DINE-IN SERVICE</span><h3>Tables</h3></div><button class="btn btn-outline btn-sm" data-action="refresh"'+disabled+'>Refresh</button></div>'+
    '<div class="restaurant-tiles">'+cfg.tables.map(t=>{
      const o=open.find(x=>x.table===t);
      return '<button class="restaurant-tile '+(o?'occupied':'')+'" data-action="table" data-id="'+esc(o?.id || '')+'" data-table="'+esc(t)+'"'+disabled+'><b>'+esc(t)+'</b><span>'+(o?'Open · '+o.lines.reduce((n,l)=>n+l.qty,0)+' items':'Available')+'</span></button>';
    }).join('')+'</div>'+
    (!cfg.tables.length?'<p>Configure tables in Settings first.</p>':'')+
    (recent.length?'<h4>Recent orders</h4>'+recent.map(o=>'<div class="restaurant-history"><div><b>'+esc(o.table)+'</b><small>'+esc(o.status)+(o.invoiceNo?' · '+esc(o.invoiceNo):'')+'</small></div>'+
      (o.invoiceNo?'<button class="btn btn-outline btn-sm" data-action="invoice" data-no="'+esc(o.invoiceNo)+'">View invoice</button>':'')+'</div>').join(''):'')+
    (state.meta.features.includes("restaurant-reservations-v1")?'<p><a class="btn btn-outline" href="#/reservations">Table reservations</a></p>':'')+'</section><section class="card card-pad">'+(!draft?'<div class="empty"><h4>Select a table</h4><p>Open a table to add items or continue an existing order.</p></div>':
    '<div class="restaurant-head"><div><span class="restaurant-kicker">'+(draft.version?'OPEN ORDER · v'+draft.version:'NEW ORDER')+'</span><h3>'+esc(draft.table)+'</h3></div></div>'+
    menuMarkup(cfg)+'<h4>Current order</h4>'+
    '<div class="restaurant-lines">'+draft.lines.map(l=>'<div class="restaurant-line"><span>'+esc(l.name)+'</span><div><button class="btn btn-outline btn-sm" data-action="minus" data-id="'+l.productId+'"'+disabled+'>−</button><b>'+l.qty+'</b><button class="btn btn-outline btn-sm" data-action="plus" data-id="'+l.productId+'"'+disabled+'>+</button></div></div>').join('')+
    (!draft.lines.length?'<p class="muted">No menu items added yet.</p>':'')+'</div>'+
    '<p class="muted">'+(dirty?'Unsaved changes. Save before sending a ticket.':changes()?'Kitchen changes are waiting to be sent.':'Kitchen tickets are up to date.')+'</p>'+
    '<div class="restaurant-actions"><button class="btn btn-primary" data-action="save"'+(!dirty||busy?' disabled':'')+'>Save order</button>'+
    '<button class="btn btn-outline" data-action="ticket"'+(!draft.version||dirty||!changes()||busy?' disabled':'')+'>Send kitchen ticket</button>'+
    '<button class="btn btn-primary" data-action="quote"'+(!draft.version||dirty||changes()||!draft.lines.length||busy?' disabled':'')+'>Settle order</button></div>'+
    (quote?'<form id="restaurantSettle" class="restaurant-settle"><h4>Settle order · '+esc(money(quote.total))+'</h4><label class="field">Payment method<select class="select" name="method"><option value="cash">Cash</option><option value="card">Card</option><option value="upi">UPI / QR</option></select></label><label class="field">Cash received<input class="input" name="received" type="number" min="'+quote.total+'" step="0.01" value="'+quote.total+'" required></label><label class="field">GST supply<select class="select" name="gst"><option value="">Unclassified</option><option value="intra">Intra-state</option><option value="inter">Inter-state</option></select></label><button class="btn btn-primary" type="submit"'+disabled+'>Record payment &amp; close</button> <button class="btn btn-outline" type="button" data-action="close-quote">Back</button></form>':'')+
    (draft.tickets.length?'<h4>Kitchen ticket history</h4>'+draft.tickets.map((t,i)=>'<div class="restaurant-ticket"><span>Ticket '+(i+1)+' · '+esc(new Date(t.at).toLocaleString())+'<small>'+esc(t.actor)+'</small></span><button class="btn btn-outline btn-sm" data-action="print" data-id="'+i+'">Print</button></div>').join(''):'')+
    (draft.version && !draft.lines.length && !Object.keys(draft.sent || {}).length?'<button class="btn btn-outline" data-action="cancel"'+disabled+'>Cancel empty order</button>':'')
    )+'</section></div>';
  const grid=root.querySelector(".restaurant-menu-grid");if(grid)grid.scrollTop=menuScroll;
}
async function request(operation, extra={}){
  const opId=pending?.operation===operation?pending.id:newId();
  pending={operation,id:opId};
  const result=await backend.restaurantManage({operation,id:draft?.id,version:draft?.version || 0,
    table:draft?.table,operationId:opId,...extra});
  pending=null; return result;
}
async function load(){
  const result=await backend.restaurantManage({operation:"list"});
  orders=result.orders || [];
}
async function run(fn){
  if(busy) return;
  busy=true;
  try { await fn(); } catch(e){ toast(e.message || "Restaurant request failed. Refresh before retrying.", "error"); }
  finally { busy=false; render(); }
}
async function discard(){
  return !dirty || await confirmDialog({title:"Discard unsaved changes?",message:"The saved table order will remain unchanged.",confirmText:"Discard",danger:true});
}
function printTicket(t,index){
  const section=document.createElement("section"); section.id="restaurantPrint";
  section.innerHTML='<h1>Kitchen ticket '+(index+1)+'</h1><h2>'+esc(draft.table)+'</h2><p>'+esc(new Date(t.at).toLocaleString())+'</p>'+
    t.changes.map(l=>'<p><b>'+(l.qty>0?'+':'')+l.qty+'</b> '+esc(l.name)+(l.qty<0?' — CANCEL':'')+'</p>').join('');
  document.getElementById("restaurantPrint")?.remove(); document.body.append(section);
  window.addEventListener("afterprint",()=>section.remove(),{once:true}); window.print();
}
async function onClick(e){
  const b=e.target.closest("[data-action]"); if(!b || busy) return;
  const action=b.dataset.action, id=b.dataset.id;
  if(action==="refresh") return run(async()=>{
    if(!await discard()) return;
    await load(); draft=null; dirty=false; quote=null; pending=null;
  });
  if(action==="invoice"){
    try {
      const {openInvoiceByNo}=await import("./sales.js");
      if(!await openInvoiceByNo(b.dataset.no))toast("Invoice could not be loaded. Check the Invoices page or sync.","error");
    } catch(err){toast(err.message || "Invoice could not be loaded.","error");}
    return;
  }
  if(action==="menu-category"){
    const cats=["",...(tableServiceConfig(state.settings).menuCategories || [])];
    menuCategory=cats[Number(b.dataset.index)] || "";updateMenu();return;
  }
  if(action==="table") return run(async()=>{
    if(!await discard()) return;
    const o=orders.find(x=>x.id===id);
    draft=o?copy(o):{id:newId(),table:b.dataset.table,version:0,lines:[],sent:{},tickets:[]};
    dirty=false; quote=null; pending=null; menuQuery=""; menuCategory="";
  });
  if(!draft) return;
  if(["menu-add","plus","minus"].includes(action)){
    let pid=Number(id);
    const p=state.products.find(x=>Number(x.id)===pid); if(!p) return;
    const l=draft.lines.find(x=>x.productId===pid);
    if(action==="minus"){ if(!l)return; l.qty--; if(!l.qty)draft.lines=draft.lines.filter(x=>x!==l); }
    else { if((l?.qty || 0)>=(p.deviceSerial?1:99) || (!l && draft.lines.length>=40)) return toast("Item limit reached.","warn");
      if(l)l.qty++; else draft.lines.push({productId:pid,qty:1,name:p.name}); }
    dirty=true; quote=null; pending=null; render();
    if(action==="menu-add")root?.querySelector('[data-action="menu-add"][data-id="'+pid+'"]')?.focus();
    return;
  }
  if(action==="save") return run(async()=>{
    const r=await request("save",{lines:draft.lines.map(l=>({productId:l.productId,qty:l.qty}))});
    draft=copy(r.order); dirty=false; quote=null;
    orders=orders.filter(o=>o.id!==draft.id).concat(copy(draft)); toast("Order saved.","success");
  });
  if(action==="ticket") return run(async()=>{
    const r=await request("ticket"); draft=copy(r.order); quote=null;
    orders=orders.filter(o=>o.id!==draft.id).concat(copy(draft)); toast("Kitchen ticket recorded.","success");
  });
  if(action==="quote") return run(async()=>{quote=await request("quote");});
  if(action==="close-quote"){quote=null;render();return;}
  if(action==="print") {const t=draft.tickets[Number(id)];if(t)printTicket(t,Number(id));return;}
  if(action==="cancel") return run(async()=>{
    if(!await confirmDialog({title:"Cancel empty order?",message:"This closes the empty table order.",confirmText:"Cancel order",danger:true})) return;
    await request("cancel"); await load(); draft=null; dirty=false; quote=null;
  });
}
async function onSubmit(e){
  if(e.target.id!=="restaurantSettle") return;
  e.preventDefault(); const f=new FormData(e.target), total=quote?.total;
  if(total===undefined) return;
  const method=f.get("method"), received=Number(f.get("received"));
  if(method==="cash" && (!Number.isFinite(received)||received<total)) return toast("Cash received is below the total.","warn");
  await run(async()=>{
    const r=await request("settle",{expectedTotal:total,paymentMethod:method,amountPaid:method==="cash"?received:total,gstSupply:f.get("gst")});
    draft=null;dirty=false;quote=null;
    toast("Order settled · "+r.invoiceNo,"success");
    await load();
    try { await refreshData(); } catch (_) { toast("Invoice saved. Sync POS data before continuing.","warn"); }
  });
}
export async function mount(el){
  root=el; disposed=false; draft=null; dirty=false; quote=null; pending=null; orders=[]; busy=false;
  root.addEventListener("click",onClick); root.addEventListener("submit",onSubmit); root.addEventListener("input",onInput);
  menuQuery="";menuCategory="";
  render(); if(ready() && navigator.onLine) await run(load);
}
export function unmount(){
  if(root){root.removeEventListener("click",onClick);root.removeEventListener("submit",onSubmit);root.removeEventListener("input",onInput);}
  disposed=true; root=null;
}

