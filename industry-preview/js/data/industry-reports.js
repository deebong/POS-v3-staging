import { tableServiceLabel } from "./table-service.js";

// Completed sales only. Values are recorded line subtotals before discount and tax.
export function industryRows(kind, sales, itemsBySale, products = [], category = "") {
  const rows=new Map();
  const catalog=new Map(products.map(p=>[String(p.sku || "").toUpperCase(),p]));
  function add(key,label,sale,qty,value) {
    if(!key)return;
    const r=rows.get(key)||{key,label,quantity:0,value:0,invoices:new Set()};
    r.quantity+=Number(qty)||0; r.value+=Number(value)||0; r.invoices.add(sale.id); rows.set(key,r);
  }
  for(const sale of sales){
    if(sale.status!=="completed")continue;
    const items=itemsBySale.get(sale.id)||[];
    if(kind==="tables"){
      const table=tableServiceLabel(sale.note);
      if(table)add(table,table,sale,1,Number(sale.total)||0);
    }else for(const item of items){
      if(kind==="devices" && item.deviceSerial)
        add(item.deviceSerial,item.deviceSerial+" · "+item.name,sale,item.qty,item.lineSubtotal);
      if(kind==="variants" && category){
        const p=catalog.get(String(item.sku||"").toUpperCase());
        if(p?.category===category) add(item.sku,item.name+" · "+item.sku,sale,item.qty,item.lineSubtotal);
      }
    }
  }
  return [...rows.values()].map(r=>({...r,invoices:r.invoices.size,quantity:Math.round(r.quantity*1000)/1000,value:Math.round((r.value+Number.EPSILON)*100)/100}))
    .sort((a,b)=>b.value-a.value||a.key.localeCompare(b.key));
}

export function safeCsvCell(value){
  let s=String(value??"");
  if(typeof value==="string" && /^[\s]*[=+@\-\t\r]/.test(s)) s="'"+s;
  return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}
