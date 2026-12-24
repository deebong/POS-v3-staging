// Browser-only restaurant transport. Never used by connected stores.
import { checkout } from "./engine.js";
import { calcTotals, round2 } from "./logic.js";
import { tableServiceConfig } from "./table-service.js";

const changes=(lines,sent={})=>{
  const current=Object.fromEntries(lines.map(l=>[l.productId,l]));
  return [...new Set([...Object.keys(current),...Object.keys(sent)])].map(id=>({
    productId:Number(id),name:(current[id]||sent[id]).name,
    qty:(current[id]?.qty||0)-(sent[id]?.qty||0)
  })).filter(l=>l.qty);
};
const view=(o,t)=>({id:t.id,orderId:o.id,table:o.table,at:t.at,changes:t.changes,
  status:t.kitchenStatus||"queued",revision:t.kitchenRevision||0,updatedAt:t.kitchenUpdatedAt||t.at});
export function seedShowroomRestaurant(db) {
  const at=new Date().toISOString(), p=db.products[0], q=db.products[9];
  db.showroomOrders=[{id:crypto.randomUUID(),table:"Table 1",status:"open",version:1,
    lines:[{productId:p.id,qty:2,name:p.name},{productId:q.id,qty:1,name:q.name}],
    sent:{},tickets:[],createdAt:at,updatedAt:at}];
  db.showroomReservations=[];
}
export function showroomRestaurant(db, req={}) {
  const orders=db.showroomOrders ||= [], reservations=db.showroomReservations ||= [];
  const cfg=tableServiceConfig(db.settings), op=req.operation, now=()=>new Date().toISOString();
  const ticketList=()=>orders.flatMap(o=>o.tickets.map(t=>view(o,t)));
  if(op==="list") return {orders:structuredClone(orders)};
  if(op==="kitchen.list") {
    const offset=Math.max(0,Number(req.offset)||0), rows=ticketList();
    return {tickets:rows.slice(offset,offset+100),nextOffset:offset+100<rows.length?offset+100:null};
  }
  if(op==="kitchen.update") {
    const o=orders.find(x=>x.id===req.id), t=o?.tickets.find(x=>x.id===req.ticketId);
    if(!t) throw Error("Ticket not found.");
    if(t.kitchenEvents?.some(e=>e.id===req.operationId)) return {ticket:view(o,t)};
    const v=view(o,t), next={queued:"preparing",preparing:"ready"};
    if(v.revision!==Number(req.revision) || next[v.status]!==req.status) throw Error("Ticket changed. Refresh the board.");
    t.kitchenStatus=req.status;t.kitchenRevision=v.revision+1;t.kitchenUpdatedAt=now();
    (t.kitchenEvents ||= []).push({id:req.operationId,status:req.status});
    return {ticket:view(o,t)};
  }
  if(String(op).startsWith("reservation.")) {
    const action=op.slice(12);
    if(action==="list") return {reservations:reservations.filter(r=>r.startAt<req.to && r.endAt>req.from)};
    let r=reservations.find(x=>x.id===req.id);
    if(r?.lastOp===req.operationId) return {reservation:r};
    if((r?.version||0)!==Number(req.version||0) || (r && r.status!=="booked")) throw Error("Reservation changed. Refresh first.");
    if(action==="save") {
      const start=Date.parse(req.startAt), end=Date.parse(req.endAt);
      if(!cfg.enabled || !cfg.tables.includes(req.table) || !String(req.guest||"").trim() ||
        !Number.isInteger(req.partySize) || req.partySize<1 || req.partySize>100 ||
        !Number.isFinite(start) || !Number.isFinite(end) || end-start<900000 || end-start>28800000)
        throw Error("Check reservation details.");
      if(reservations.some(x=>x.id!==req.id && x.table===req.table && ["booked","seated"].includes(x.status) &&
        Date.parse(x.startAt)<end && Date.parse(x.endAt)>start)) throw Error("This table is already reserved during that time.");
      if(!r){r={id:req.id,version:0};reservations.push(r);}
      Object.assign(r,{table:req.table,guest:String(req.guest).trim().slice(0,80),partySize:req.partySize,
        startAt:req.startAt,endAt:req.endAt,status:"booked"});
    } else if(r && ["seat","cancel"].includes(action)) {
      if(action==="seat" && orders.some(o=>o.table===r.table && o.status==="open")) throw Error("This table has an open order.");
      r.status=action==="seat"?"seated":"cancelled";
    } else throw Error("Reservation not found.");
    r.version++;r.lastOp=req.operationId;return {reservation:r};
  }
  const draft=["quoteDraft","settleDraft","settleCounter"].includes(op), counter=op==="settleCounter";
  const action=op==="quoteDraft"?"quote":draft?"settle":op;
  let o=orders.find(x=>x.id===req.id);
  if(o?.status==="paid" && action==="settle") return {order:o,invoiceNo:o.invoiceNo};
  if(!o) {
    if(!cfg.enabled || (!counter && !cfg.tables.includes(req.table)) ||
      (!counter && orders.some(x=>x.table===req.table && x.status==="open")) ||
      !req.id || Number(req.version||0)!==0) throw Error("Table unavailable. Refresh first.");
    o={id:req.id,table:counter?"Counter":req.table,status:"open",version:0,lines:[],sent:{},tickets:[],createdAt:now()};
  }
  if(o.status!=="open" || o.version!==Number(req.version||0)) throw Error("Order changed. Refresh first.");
  let lines=o.lines;
  if(action==="save" || draft || action==="quote") {
    if(!Array.isArray(req.lines) || req.lines.length>40) throw Error("Invalid order items.");
    const seen=new Set();
    lines=req.lines.map(l=>{
      const p=db.products.find(x=>x.id===Number(l.productId)), qty=Number(l.qty);
      if(!p?.isActive || seen.has(p.id) || !Number.isInteger(qty) || qty<1 || qty>99 ||
        (!counter && !cfg.menuCategories.includes(p.category))) throw Error("Invalid menu item.");
      seen.add(p.id);return {productId:p.id,qty,name:p.name};
    });
  }
  if(action==="quote" || action==="settle") {
    if(!lines.length) throw Error("Add an item first.");
    const priced=lines.map(l=>({...l,price:db.products.find(p=>p.id===l.productId).price,
      taxRate:db.products.find(p=>p.id===l.productId).taxRate||0}));
    const totals=calcTotals(priced,{type:req.discountType,value:req.discountValue});
    if(action==="quote") return {total:totals.total,subtotal:totals.subtotal,tax:totals.tax,splitLines:priced};
    if(round2(Number(req.expectedTotal))!==round2(totals.total)) throw Error("Prices changed. Review the bill.");
    if(req.paymentMethod==="split") throw Error("Split payment is unavailable in this local demo.");
    const result=checkout(db,{...req,items:lines.map(l=>({productId:l.productId,qty:l.qty})),
      ...(counter?{}:{tableService:{table:o.table}}),clientRef:"restaurant:"+o.id});
    o.lines=lines;const delta=changes(lines,o.sent);
    if(delta.length)o.tickets.push({id:crypto.randomUUID(),at:now(),changes:delta,kitchenStatus:"queued",kitchenRevision:0});
    o.status="paid";o.invoiceNo=result.sale.invoiceNo;
    if(!orders.includes(o))orders.push(o);
    o.version++;o.updatedAt=now();
    return {order:o,invoiceNo:o.invoiceNo,kitchenQueued:!!delta.length};
  }
  if(action==="save") {o.lines=lines;if(!orders.includes(o))orders.push(o);}
  else if(action==="ticket") {
    const delta=changes(o.lines,o.sent);if(!delta.length)throw Error("No changes to send.");
    o.tickets.push({id:req.operationId,at:now(),changes:delta,kitchenStatus:"queued",kitchenRevision:0});
    o.sent=Object.fromEntries(o.lines.map(l=>[l.productId,{qty:l.qty,name:l.name}]));
  } else if(action==="cancelWithTicket" || action==="cancel") {
    const delta=changes([],o.sent);
    if(delta.length)o.tickets.push({id:req.operationId,at:now(),changes:delta,kitchenStatus:"queued",kitchenRevision:0});
    o.status="cancelled";o.lines=[];o.sent={};
  } else throw Error("Unknown demo operation.");
  o.version++;o.updatedAt=now();return {order:o};
}
