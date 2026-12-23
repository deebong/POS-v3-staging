const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto");
const bundle=fs.readFileSync(require("node:path").join(__dirname,"../apps-script/Code.gs"),"utf8");
const source=bundle.slice(bundle.indexOf("function quoteTokenValid_("));
const table=[],products=[{id:1,sku:"RICE",name:"Rice",unit:"kg",price:100,taxRate:5,isActive:true},
  {id:2,sku:"OIL",name:"Oil",unit:"L",price:200,taxRate:12,isActive:true}];
let role="cashier",seq=0;
const onlineRows=[["Id","Request"]];
const ctx=vm.createContext({
  authRequireRole_:(_r,min)=>{if(role==="none"||(min==="manager"&&role!=="manager"))throw Error("Forbidden");},
  withLock_:fn=>fn(),ss_:()=>({getSheetByName:()=>true}),
  authSha_:s=>crypto.createHash("sha256").update(s).digest("hex"),
  Utilities:{getUuid:()=>String(++seq)},str_:(s,n)=>typeof s==="string"?s.trim().slice(0,n):"",
  shopCatalog_:()=>({products}),shopText_:(s,n)=>String(s||"").slice(0,n),
  shopOrdersSheet_:()=>({getDataRange:()=>({getValues:()=>onlineRows}),appendRow:r=>onlineRows.push(r)}),
  r2_:n=>Math.round(n*100)/100,
  settingsMap_:()=>({storeName:"QA",currency:"INR"}),
  readTable_:name=>name==="Products"?products:table,
  findRows_:(_name,col,value)=>table.flatMap((q,i)=>q[col]===value?[i+2]:[]),
  readRow_:(_name,row)=>({...table[row-2],_row:row}),
  appendRows_:(_name,rows)=>table.push(...rows),
  writeRow_:(_name,row,obj)=>{table[row-2]={...obj};},
  calcTotals_:(lines,type,value)=>{
    const subtotal=lines.reduce((s,l)=>s+l.price*l.qty,0);
    const discount=type==="percent"?subtotal*value/100:type==="amount"?Math.min(value,subtotal):0;
    const tax=lines.reduce((s,l)=>s+l.price*l.qty*(subtotal?1-discount/subtotal:1)*l.taxRate/100,0);
    return {subtotal,discount,tax,total:subtotal-discount+tax};
  }
});
vm.runInContext(source,ctx);
const token="qt-"+"a".repeat(64),create={operation:"create",token,items:[{id:1,qty:2},{id:2,qty:1}]};
assert.throws(()=>ctx.quoteManage_({...create,items:[{id:9,qty:1}]}),/Invalid/);
assert.throws(()=>ctx.quoteManage_({...create,discountType:"percent",discountValue:10}),/Forbidden/);
const q=ctx.quoteManage_(create);
assert.equal(q.quote.totals.total,434);assert.equal(table.length,1);
assert.equal(ctx.quoteManage_(create).id,q.id);assert.equal(table.length,1);
assert.equal(ctx.quoteRead_({token}).items.length,2);
assert.throws(()=>ctx.quoteRead_({token:"qt-"+"b".repeat(64)}),/unavailable/);
const response={token,requestId:"c".repeat(32),items:[{id:1,qty:1}],name:"Customer"};
assert.throws(()=>ctx.quoteRespond_({...response,items:[{id:99,qty:1}]}),/Invalid/);
ctx.quoteRespond_(response);ctx.quoteRespond_(response);
assert.equal(ctx.quoteRead_({token}).totals.total,105);
assert.throws(()=>ctx.quoteRespond_({...response,requestId:"d".repeat(32)}),/already/);
const list=ctx.quoteManage_({operation:"list"}).quotes;
assert.equal(list[0].responseTotals.total,105);
ctx.quoteManage_({operation:"rotate",id:q.id,token:"qt-"+"e".repeat(64)});
assert.throws(()=>ctx.quoteRead_({token}),/unavailable/);
ctx.quoteManage_({operation:"withdraw",id:q.id});
assert.throws(()=>ctx.quoteRead_({token:"qt-"+"e".repeat(64)}),/withdrawn/);
const lead={requestId:"a".repeat(32),name:"Customer",phone:"9876543210",items:[{id:1,qty:2}]};
const leadId=ctx.shopQuoteRequest_(lead).orderId;
assert.equal(ctx.shopQuoteRequest_(lead).orderId,leadId);
assert.equal(onlineRows.length,2);assert.equal(onlineRows[1][8],"Quote requested");
assert.throws(()=>ctx.shopQuoteRequest_({...lead,requestId:"b".repeat(32),items:[{id:99,qty:1}]}),/unavailable/);
role="none";assert.throws(()=>ctx.quoteManage_({operation:"list"}),/Forbidden/);
console.log("Quote creation, pricing, permissions, response, rotation and withdrawal passed.");

