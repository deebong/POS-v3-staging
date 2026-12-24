import { backend, getConfig } from "./data/backend.js";
import { state } from "./store.js";
import { tableServiceConfig } from "./data/table-service.js";
import { esc, toast, confirmDialog } from "./ui.js";

let root=null, day="", rows=[], editing=null, busy=false, generation=0, pending=null;
const localDay=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const localTime=d=>localDay(d)+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
const bounds=()=>{
  const a=new Date(day+"T00:00:00"), b=new Date(a); b.setDate(b.getDate()+1);
  return {from:a.toISOString(),to:b.toISOString()};
};
const ready=()=>(window.__MARVELS_SHOWROOM__ || (getConfig().mode!=="local" && navigator.onLine)) && state.meta.features.includes("restaurant-reservations-v1");
function render(){
  if(!root)return;
  if(!ready()){root.innerHTML='<div class="card card-pad"><h3>Reservations unavailable</h3><p>Connect to the updated Apps Script backend and sync while online.</p><a href="#/restaurant">Back to tables</a></div>';return;}
  const cfg=tableServiceConfig(state.settings), disabled=busy?' disabled':'';
  const e=editing;
  const options=cfg.tables.map(t=>'<option value="'+esc(t)+'"'+(e?.table===t?' selected':'')+'>'+esc(t)+'</option>').join('');
  root.innerHTML='<div class="restaurant-board"><section class="card card-pad"><div class="restaurant-head"><div><span class="restaurant-kicker">DINE-IN SERVICE</span><h3>Reservations</h3></div><a class="btn btn-outline btn-sm" href="#/restaurant">Tables</a></div>'+
    '<label class="field">Booking date<input class="input" type="date" id="reservationDay" value="'+esc(day)+'"'+disabled+'></label>'+
    '<div class="restaurant-actions"><button class="btn btn-primary" data-res="new"'+disabled+'>New reservation</button><button class="btn btn-outline" data-res="refresh"'+disabled+'>Refresh</button></div>'+
    (rows.length?rows.map(r=>'<article class="restaurant-history"><b>'+esc(r.guest)+' · '+esc(r.table)+'</b><p>'+esc(new Date(r.startAt).toLocaleString())+' – '+esc(new Date(r.endAt).toLocaleTimeString())+' · '+r.partySize+' guests · '+esc(r.status)+'</p>'+
      (r.status==="booked"?'<div class="restaurant-actions">'+["edit","seat","cancel"].map(a=>'<button class="btn btn-outline btn-sm" data-res="'+a+'" data-id="'+esc(r.id)+'"'+disabled+'>'+({edit:"Edit",seat:"Seat guests",cancel:"Cancel"}[a])+'</button>').join('')+'</div>':'')+'</article>').join(''):'<p class="muted">No reservations for this day.</p>')+
    '</section><section class="card card-pad">'+(e?'<h3>'+(e.id?'Edit reservation':'New reservation')+'</h3><form id="reservationForm">'+
      '<label class="field">Guest name<input class="input" name="guest" maxlength="80" required value="'+esc(e.guest)+'"></label>'+
      '<label class="field">Table<select class="select" name="table" required>'+options+'</select></label>'+
      '<label class="field">Party size<input class="input" name="partySize" type="number" min="1" max="100" required value="'+esc(e.partySize)+'"></label>'+
      '<label class="field">Starts<input class="input" name="start" type="datetime-local" required value="'+esc(e.start)+'"></label>'+
      '<label class="field">Ends<input class="input" name="end" type="datetime-local" required value="'+esc(e.end)+'"></label>'+
      '<p class="muted">Times use this device’s local time zone.</p><div class="restaurant-actions"><button class="btn btn-primary" type="submit"'+disabled+'>Save reservation</button><button class="btn btn-outline" type="button" data-res="close"'+disabled+'>Back</button></div></form>':
      '<div class="empty"><h4>Booking details</h4><p>Create a reservation or select Edit to change a booking.</p></div>')+'</section></div>';
}
async function load(){
  const seq=++generation;
  const result=await backend.restaurantManage({operation:"reservation.list",...bounds()});
  if(seq===generation && root) rows=result.reservations || [];
}
async function run(fn){
  if(busy)return;
  busy=true;
  try{await fn();}catch(err){toast(err.message || "Reservation request failed.","error");}
  finally{busy=false;render();}
}
async function mutate(operation, data){
  const key=JSON.stringify({operation,...data});
  if(pending?.key!==key) pending={key,id:crypto.randomUUID()};
  const result=await backend.restaurantManage({operation:"reservation."+operation,operationId:pending.id,...data});
  pending=null;return result;
}
function capture(){
  const form=root?.querySelector("#reservationForm");
  if(form && editing){const f=new FormData(form);Object.assign(editing,{guest:f.get("guest"),table:f.get("table"),partySize:f.get("partySize"),start:f.get("start"),end:f.get("end")});}
}
async function click(e){
  const b=e.target.closest("[data-res]");if(!b || busy)return;
  const action=b.dataset.res, r=rows.find(x=>x.id===b.dataset.id);
  if(action==="new"){
    const start=new Date(day+"T18:00:00");
    if(start.getTime()<Date.now()){start.setTime(Math.ceil(Date.now()/900000)*900000);}
    editing={guest:"",table:tableServiceConfig(state.settings).tables[0] || "",partySize:2,start:localTime(start),end:localTime(new Date(start.getTime()+90*60000))};
    pending=null;render();
  }else if(action==="edit" && r){
    editing={...r,start:localTime(new Date(r.startAt)),end:localTime(new Date(r.endAt))};pending=null;render();
  }else if(action==="close"){editing=null;pending=null;render();}
  else if(action==="refresh")return run(async()=>{editing=null;pending=null;await load();});
  else if((action==="seat" || action==="cancel") && r)return run(async()=>{
    if(!await confirmDialog({title:action==="seat"?"Seat guests?":"Cancel reservation?",message:r.guest+" · "+r.table,confirmText:action==="seat"?"Seat guests":"Cancel reservation",danger:action==="cancel"}))return;
    await mutate(action,{id:r.id,version:r.version});editing=null;await load();toast(action==="seat"?"Guests marked seated. Open the table to start an order.":"Reservation cancelled.","success");
  });
}
async function submit(e){
  if(e.target.id!=="reservationForm")return;
  e.preventDefault();capture();
  return run(async()=>{
    const start=new Date(editing.start), end=new Date(editing.end);
    if(!isFinite(start.getTime()) || !isFinite(end.getTime()) || end<=start)throw Error("Choose a valid start and end time.");
    await mutate("save",{id:editing.id || (editing.id=crypto.randomUUID()),version:editing.version || 0,table:editing.table,guest:editing.guest,partySize:Number(editing.partySize),startAt:start.toISOString(),endAt:end.toISOString()});
    day=localDay(start);editing=null;await load();toast("Reservation saved.","success");
  });
}
async function change(e){
  if(e.target.id==="reservationDay" && e.target.value && !busy){
    day=e.target.value;editing=null;pending=null;rows=[];return run(load);
  }
}
export async function mount(el){
  root=el;day=localDay(new Date());rows=[];editing=null;pending=null;busy=false;
  root.addEventListener("click",click);root.addEventListener("submit",submit);root.addEventListener("change",change);
  render();if(ready())await run(load);
}
export function unmount(){
  generation++;
  if(root){root.removeEventListener("click",click);root.removeEventListener("submit",submit);root.removeEventListener("change",change);}
  root=null;
}

