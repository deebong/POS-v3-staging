var PROCUREMENT_VERSION = '1.0.0';
var PROCUREMENT_SCHEMA = {
  Suppliers: [['id','n'],['name','s'],['phone','s'],['email','s'],['address','s'],['gstin','s'],['notes','s'],['active','b'],['createdAt','d'],['updatedAt','d']],
  Purchases: [['id','n'],['purchaseNo','s'],['supplierId','n'],['supplierName','s'],['invoiceNo','s'],['createdAt','d'],['receivedAt','d'],['status','s'],['subtotal','n'],['tax','n'],['total','n'],['notes','s']],
  PurchaseItems: [['id','n'],['purchaseId','n'],['productId','n'],['sku','s'],['name','s'],['unit','s'],['qty','n'],['unitCost','n'],['taxRate','n'],['lineSubtotal','n'],['lineTax','n']],
  ProcurementSyncLog: [['opId','s'],['appliedAt','d'],['ok','b'],['message','s']]
};

function procurementSetupSheet_(name) {
  var ss = ss_();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var cols = PROCUREMENT_SCHEMA[name];
  if (sh.getLastRow() === 0) {
    sh.getRange(1,1,1,cols.length).setValues([cols.map(function(c){return c[0];})]).setFontWeight('bold').setBackground('#2563eb').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  } else {
    var have = sh.getRange(1,1,1,cols.length).getValues()[0];
    for (var i=0;i<cols.length;i++) if (!have[i]) sh.getRange(1,i+1).setValue(cols[i][0]).setFontWeight('bold').setBackground('#2563eb').setFontColor('#ffffff');
  }
  return sh;
}
function procurementRead_(name) {
  var sh = procurementSetupSheet_(name), cols = PROCUREMENT_SCHEMA[name], last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2,1,last-1,cols.length).getValues(), out=[];
  vals.forEach(function(row,i){ var o={_row:i+2}; cols.forEach(function(c,j){ var v=row[j]; if(c[1]==='n') v=Number(v)||0; else if(c[1]==='b') v=v===true||String(v).toLowerCase()==='true'; else if(c[1]==='d') v=v?new Date(v).toISOString():null; else v=v==null?'':String(v); o[c[0]]=v; }); if(name==='ProcurementSyncLog'||o.id>0) out.push(o); });
  return out;
}
function procurementAppend_(name, objs) { if(!objs.length)return; var sh=procurementSetupSheet_(name), cols=PROCUREMENT_SCHEMA[name]; sh.getRange(sh.getLastRow()+1,1,objs.length,cols.length).setValues(objs.map(function(o){return cols.map(function(c){var v=o[c[0]]; if(c[1]==='n')return Number(v)||0; if(c[1]==='b')return !!v; if(c[1]==='d')return v?new Date(v):''; return v==null?'':String(v);});})); }
function procurementWrite_(name,row,obj){var sh=procurementSetupSheet_(name),cols=PROCUREMENT_SCHEMA[name]; sh.getRange(row,1,1,cols.length).setValues([cols.map(function(c){var v=obj[c[0]]; if(c[1]==='n')return Number(v)||0; if(c[1]==='b')return !!v; if(c[1]==='d')return v?new Date(v):''; return v==null?'':String(v);})]);}
function procurementLastId_(name){return procurementRead_(name).reduce(function(m,r){return Math.max(m,Number(r.id)||0);},0);}
function procurementStr_(v,n){return String(v==null?'':v).trim().slice(0,n||200);}
function procurementNum_(v){var n=Number(v);return isFinite(n)?n:0;}
function procurementFind_(rows,id){return rows.find(function(r){return Number(r.id)===Number(id);})||null;}

function procurementBootstrap_(){
  return {version:PROCUREMENT_VERSION,suppliers:procurementRead_('Suppliers'),purchases:procurementRead_('Purchases'),purchaseItems:procurementRead_('PurchaseItems')};
}

function procurementSync_(req){
  var ops=Array.isArray(req.ops)?req.ops.slice(0,50):[], log=procurementRead_('ProcurementSyncLog'), seen={};
  log.forEach(function(x){seen[x.opId]=x;});
  var results=[];
  ops.forEach(function(op){
    var id=procurementStr_(op&&op.opId,64);
    if(!id){results.push({opId:'',ok:false,error:'Missing opId'});return;}
    if(seen[id]){var prior={};if(seen[id].ok&&seen[id].message){try{prior=JSON.parse(seen[id].message)||{};}catch(e){}}results.push({...prior,opId:id,ok:seen[id].ok,duplicate:true,error:seen[id].ok?undefined:seen[id].message||undefined});return;}
    var res;
    try{res=procurementApply_(op)||{};res.ok=true;}catch(e){res={ok:false,error:String(e&&e.message||e)};}
    res.opId=id; var message=res.ok?JSON.stringify(res):(res.error||''); procurementAppend_('ProcurementSyncLog',[{opId:id,appliedAt:new Date().toISOString(),ok:res.ok,message:message}]); seen[id]={ok:res.ok,message:message}; results.push(res);
  });
  SpreadsheetApp.flush();
  return {results:results, ...procurementBootstrap_()};
}

function procurementProductId_(q){var sku=procurementStr_(q.sku,40);if(sku){var match=findRows_('Products','sku',sku);if(match.length)return Number(readRow_('Products',match[0]).id)||0;}return Number(q.productId)||0;}

function procurementApply_(op){
  var p=op.payload||{}, now=new Date().toISOString();
  if(op.type==='supplier.save'){
    var rows=procurementRead_('Suppliers'), data={id:Number(p.supplier.id)||0,name:procurementStr_(p.supplier.name,120),phone:procurementStr_(p.supplier.phone,40),email:procurementStr_(p.supplier.email,120),address:procurementStr_(p.supplier.address,300),gstin:procurementStr_(p.supplier.gstin,40),notes:procurementStr_(p.supplier.notes,300),active:p.supplier.active!==false,createdAt:p.supplier.createdAt||now,updatedAt:now};
    var target=procurementFind_(rows,data.id);
    if(target){data.id=target.id;data.createdAt=target.createdAt;procurementWrite_('Suppliers',target._row,data);} else {data.id=procurementLastId_('Suppliers')+1;procurementAppend_('Suppliers',[data]);}
    return {id:data.id};
  }
  if(op.type==='supplier.delete'){
    var rows2=procurementRead_('Suppliers'),t=procurementFind_(rows2,p.id); if(t) procurementWrite_('Suppliers',t._row,{...t,active:false,updatedAt:now}); return {};
  }
  if(op.type==='purchase.batch.receive') return receiveBatchPurchase_(p, now);
  if(op.type==='purchase.save'){
    var pr=procurementRead_('Purchases'), x=p.purchase||{}, pid=Number(x.id)||0, targetP=procurementFind_(pr,pid);
    if(targetP) throw new Error('Purchase records cannot be edited after receipt');
    var nextPurchaseId=procurementLastId_('Purchases')+1;
    var purchase={id:nextPurchaseId,purchaseNo:procurementStr_(x.purchaseNo,40)||('PUR-'+Utilities.formatDate(new Date(),tz_(),'yyyyMMdd')+'-'+String(nextPurchaseId).padStart(5,'0')),supplierId:Number(x.supplierId)||0,supplierName:procurementStr_(x.supplierName,120),invoiceNo:procurementStr_(x.invoiceNo,60),createdAt:x.createdAt||now,receivedAt:x.receivedAt||now,status:'received',subtotal:procurementNum_(x.subtotal),tax:procurementNum_(x.tax),total:procurementNum_(x.total),notes:procurementStr_(x.notes,300)};
    procurementAppend_('Purchases',[purchase]);
    var next=procurementLastId_('PurchaseItems'), rows=[]; (p.items||[]).forEach(function(q){rows.push({id:++next,purchaseId:purchase.id,productId:procurementProductId_(q),sku:procurementStr_(q.sku,40),name:procurementStr_(q.name,120),unit:procurementStr_(q.unit,12),qty:procurementNum_(q.qty),unitCost:procurementNum_(q.unitCost),taxRate:procurementNum_(q.taxRate),lineSubtotal:procurementNum_(q.lineSubtotal),lineTax:procurementNum_(q.lineTax)});}); procurementAppend_('PurchaseItems',rows);
    return {purchaseId:purchase.id,purchaseNo:purchase.purchaseNo};
  }
  throw new Error('Unknown procurement operation: '+op.type);
}


function receiveBatchPurchase_(payload, now) {
  var purchase = payload.purchase || {}, items = payload.items, ref = procurementStr_(purchase.purchaseNo, 40);
  if (!ref || !Array.isArray(items) || !items.length || items.length > MAX_CART_LINES) {
    throw new Error('A purchase reference and at least one batch line are required.');
  }
  var past = procurementRead_('Purchases').find(function(row){ return row.purchaseNo === ref; });
  if (past) return { purchaseId: past.id, purchaseNo: ref, duplicate: true };
  var supplier = procurementFind_(procurementRead_('Suppliers'), Number(purchase.supplierId));
  if (!supplier || !supplier.active) throw new Error('The selected supplier is no longer active.');
  var products = readTable_('Products'), ledger = readTable_('StockBatches'), totals = new Map(), touched = new Map();
  ledger.forEach(function(batch){
    totals.set(batch.productId, r3_((totals.get(batch.productId) || 0) + batch.quantity));
  });
  var batches = [], rows = [];
  items.forEach(function(line, index){
    var product = resolveProduct_(products, procurementProductId_(line), line.sku);
    if (!product || !product.isActive) throw new Error('A purchase product is no longer available.');
    if (r3_(product.stock) !== (totals.get(product.id) || 0)) throw new Error('Assign existing stock to batches for ' + product.name);
    var expiry = String(line.expiryDate || ''), day = new Date(expiry + 'T00:00:00Z');
    var qty = r3_(Number(line.qty)), cost = Number(line.unitCost), mrp = Number(line.mrp);
    var tax = Number(line.taxRate || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || !isFinite(day.getTime()) || day.toISOString().slice(0,10) !== expiry ||
        !isFinite(qty) || qty <= 0 || !isFinite(cost) || cost < 0 || line.mrp == null || !isFinite(mrp) || mrp < 0 || !isFinite(tax) || tax < 0 || tax > 100) {
      throw new Error('Enter valid expiry, quantity, cost, MRP and tax on every batch line.');
    }
    var batchId = ref + '-' + (index + 1);
    if (ledger.some(function(batch){ return batch.id === batchId; })) throw new Error('Batch receipt already exists and needs reconciliation.');
    var subtotal = r2_(qty * cost), lineTax = r2_(subtotal * tax / 100);
    batches.push({ id: batchId, productId: product.id, expiryDate: expiry, receivedAt: now, quantity: qty, receivedQuantity: qty, unitCost: cost, mrp: mrp, sourceRef: ref });
    rows.push({ productId: product.id, sku: product.sku, name: product.name, unit: product.unit, qty: qty, unitCost: cost, taxRate: tax, lineSubtotal: subtotal, lineTax: lineTax });
    product.stock = r3_(product.stock + qty);
    product.cost = cost;
    totals.set(product.id, product.stock);
    product.updatedAt = now;
    touched.set(product.id, product);
  });
  var id = procurementLastId_('Purchases') + 1, next = procurementLastId_('PurchaseItems'), mv = lastId_('StockMovements');
  var subtotal = r2_(rows.reduce(function(sum,row){ return sum + row.lineSubtotal; },0));
  var tax = r2_(rows.reduce(function(sum,row){ return sum + row.lineTax; },0));
  var record = { id: id, purchaseNo: ref, supplierId: supplier.id, supplierName: supplier.name, invoiceNo: procurementStr_(purchase.invoiceNo,60),
    createdAt: now, receivedAt: now, status: 'received', subtotal: subtotal, tax: tax, total: r2_(subtotal + tax), notes: procurementStr_(purchase.notes,300) };
  appendRows_('StockBatches', batches);
  touched.forEach(function(product){ writeRow_('Products', product._row, product); });
  appendRows_('StockMovements', batches.map(function(batch){ return movement_(++mv,touched.get(batch.productId),batch.quantity,'restock',ref,now); }));
  procurementAppend_('PurchaseItems', rows.map(function(row){ return { ...row, id: ++next, purchaseId: id }; }));
  procurementAppend_('Purchases',[record]);
  return { purchaseId: id, purchaseNo: ref };
}
