// Local-only quotations for the isolated showroom. Creating one never checks out or reserves stock.
import { idb } from "./idb.js";
import { calcTotals } from "./logic.js";
export async function showroomQuote(operation,payload,db) {
  const quotes=await idb.get("showroom.quotes") || [];
  if(operation==="list") return {quotes};
  if(operation==="create") {
    const items=(payload.items||[]).map(l=>{
      const p=db.products.find(x=>Number(x.id)===Number(l.productId)) || (l.sku ? db.products.find(x=>x.sku===l.sku) : null), qty=Number(l.qty);
      if(!p?.isActive || !Number.isFinite(qty) || qty<=0 || (p.deviceSerial && qty!==1)) throw Error("Invalid quote item.");
      return {id:p.id,productId:p.id,sku:p.sku,name:p.name,unit:p.unit,hsn:p.hsn||"",qty,price:p.price,taxRate:p.taxRate};
    });
    if(!items.length) throw Error("Add items first.");
    const quote={id:"QT-"+crypto.randomUUID().slice(0,8).toUpperCase(),storeName:db.settings.storeName,
      storeDetails:{address:db.settings.address,phone:db.settings.phone,taxId:db.settings.taxId},
      customerName:String(payload.customerName||"").slice(0,80),customerPhone:String(payload.customerPhone||"").replace(/\D/g,"").slice(0,15),
      customerAddress:String(payload.customerAddress||"").slice(0,300),gstSupply:["intra","inter"].includes(payload.gstSupply)?payload.gstSupply:"",createdAt:new Date().toISOString(),currency:db.settings.currency||"INR",items,
      totals:calcTotals(items,{type:payload.discountType,value:payload.discountValue}),
      status:"draft",expiresAt:new Date(Date.now()+15*86400000).toISOString()};
    quotes.unshift(quote);await idb.set("showroom.quotes",quotes);return {quote};
  }
  const q=quotes.find(x=>x.id===payload.id);
  if(!q) throw Error("Quote not found.");
  if(operation==="withdraw") {q.status="withdrawn";await idb.set("showroom.quotes",quotes);return {quote:q};}
  throw Error("This action requires a connected store.");
}

