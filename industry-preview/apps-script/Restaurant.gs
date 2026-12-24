// Shared restaurant orders. All mutations run under the script lock.
function restaurantJson_(s, fallback) {
  if (!s) return fallback;
  try { return JSON.parse(s); } catch (_) { throw new Error('Order data needs administrator recovery.'); }
}
function restaurantId_(v) {
  var s=String(v || '');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{11,47}$/.test(s)) throw new Error('Invalid order or operation ID.');
  return s;
}
function restaurantRead_() {
  return readTable_('RestaurantOrders').map(function(r) {
    return {id:r.id, table:r.table, status:r.status, version:r.version,
      lines:restaurantJson_(r.lines,[]), sent:restaurantJson_(r.sent,{}),
      tickets:restaurantJson_(r.tickets,[]), invoiceNo:r.invoiceNo || '',
      lastOp:r.lastOp || '', createdAt:r.createdAt, updatedAt:r.updatedAt, _row:r._row};
  });
}
function restaurantPublic_(r) {
  var copy=Object.assign({},r); delete copy._row; delete copy.lastOp; return copy;
}
function restaurantWrite_(r) {
  var row={id:r.id,table:r.table,status:r.status,version:r.version,
    lines:JSON.stringify(r.lines),sent:JSON.stringify(r.sent),tickets:JSON.stringify(r.tickets),
    invoiceNo:r.invoiceNo || '',lastOp:r.lastOp || '',createdAt:r.createdAt,updatedAt:r.updatedAt};
  if (row.lines.length>12000 || row.sent.length>12000 || row.tickets.length>45000)
    throw new Error('Order history is too large. Settle this order before opening another.');
  if (r._row) writeRow_('RestaurantOrders',r._row,row);
  else appendRows_('RestaurantOrders',[row]);
  SpreadsheetApp.flush();
}
function restaurantLines_(raw, products) {
  if (!Array.isArray(raw) || raw.length>40) throw new Error('Use at most 40 order lines.');
  var byId=new Map(products.map(function(p){return [Number(p.id),p];})), seen=new Set();
  return raw.map(function(l) {
    var id=Number(l.productId), qty=Number(l.qty), p=byId.get(id);
    if (!Number.isInteger(id) || !p || !p.isActive || seen.has(id) ||
        !Number.isInteger(qty) || qty<1 || qty>99 || (p.deviceSerial && qty!==1))
      throw new Error('Invalid or unavailable order item.');
    seen.add(id);
    return {productId:id,qty:qty,name:p.name};
  });
}
function restaurantChanges_(lines,sent) {
  var current={}; lines.forEach(function(l){current[l.productId]=l;});
  var ids=Array.from(new Set(Object.keys(current).concat(Object.keys(sent || {}))));
  return ids.map(function(id){
    var a=current[id], b=(sent || {})[id], delta=(a?a.qty:0)-(b?b.qty:0);
    return {productId:Number(id),name:a?a.name:b.name,qty:delta};
  }).filter(function(l){return l.qty!==0;});
}
function restaurantManage_(req) {
  var cfg=tableServiceConfig_(settingsMap_().pluginTableService || '{"enabled":false,"tables":[]}');
  if (!cfg.enabled) throw new Error('Enable Table Service in Settings first.');
  if (String(req.operation || '').indexOf('reservation.')===0) return restaurantReservation_(req,cfg);
  var op=String(req.operation || ''), orders=restaurantRead_();
  if (op==='list') {
    var open=orders.filter(function(o){return o.status==='open';});
    var recent=orders.filter(function(o){return o.status!=='open';})
      .sort(function(a,b){return String(b.updatedAt).localeCompare(String(a.updatedAt));}).slice(0,20);
    return {orders:open.concat(recent).map(restaurantPublic_)};
  }
  var id=restaurantId_(req.id), opId=restaurantId_(req.operationId || req.id);
  var r=orders.find(function(o){return o.id===id;});
  if (op==='save' && !r) {
    if (Number(req.version)!==0) throw new Error('Order changed. Refresh and try again.');
    if (/^[\s]*[=+@-]/.test(String(req.table)) || cfg.tables.indexOf(req.table)<0 || orders.some(function(o){return o.status==='open' && o.table===req.table;}))
      throw new Error('This table already has an open order or is unavailable. Refresh the table list.');
    var now=new Date().toISOString();
    r={id:id,table:req.table,status:'open',version:0,lines:[],sent:{},tickets:[],createdAt:now,updatedAt:now};
  } else if (!r) throw new Error('Order not found. Refresh the table list.');
  // Reconcile a checkout that succeeded before the order status was saved.
  if (r.status==='open') {
    var prior=findRows_('Sales','clientRef','restaurant:'+r.id);
    if (prior.length) {
      r.invoiceNo=readRow_('Sales',prior[0]).invoiceNo; r.status='paid'; r.version++;
      r.updatedAt=new Date().toISOString(); restaurantWrite_(r);
      if (op==='settle') return {order:restaurantPublic_(r),invoiceNo:r.invoiceNo};
      throw new Error('This order was already settled. Refresh the table list.');
    }
  }
  if (op==='save' && r.lastOp===opId) return {order:restaurantPublic_(r)};
  if (op==='ticket' && r.tickets.some(function(t){return t.id===opId;})) return {order:restaurantPublic_(r)};
  if (op==='settle' && r.status==='paid') return {order:restaurantPublic_(r),invoiceNo:r.invoiceNo};
  if (r.status!=='open') throw new Error('This order is already closed.');
  if (Number(req.version)!==r.version) throw new Error('Another counter changed this order. Refresh before editing.');
  if (cfg.tables.indexOf(r.table)<0) throw new Error('This table is no longer configured.');
  if (op==='save') {
    var products=readTable_('Products'), next=restaurantLines_(req.lines,products);
    next.forEach(function(l){
      var prior=r.lines.find(function(x){return x.productId===l.productId;});
      var p=products.find(function(x){return Number(x.id)===l.productId;});
      if(l.qty>(prior ? prior.qty : 0) && cfg.menuCategories.indexOf(p.category)<0)
        throw new Error('This item is not in the restaurant menu. Refresh the menu.');
    });
    r.lines=next;
    r.lastOp=opId;
  } else if (op==='ticket') {
    var changes=restaurantChanges_(r.lines,r.sent);
    if (!changes.length) throw new Error('There are no changes to send to the kitchen.');
    if (r.tickets.length>=30) throw new Error('Ticket limit reached for this order.');
    r.tickets.push({id:opId,at:new Date().toISOString(),actor:req._actor.name,changes:changes});
    r.sent={}; r.lines.forEach(function(l){r.sent[l.productId]={qty:l.qty,name:l.name};});
  } else if (op==='cancel') {
    authRequireRole_(req,'manager');
    if (r.lines.length || Object.keys(r.sent).length) throw new Error('Remove all items and send kitchen cancellations first.');
    r.status='cancelled';
  } else if (op==='quote' || op==='settle') {
    if (!r.lines.length || restaurantChanges_(r.lines,r.sent).length) throw new Error('Send all changes to the kitchen before settlement.');
    var products=readTable_('Products'), checked=restaurantLines_(r.lines,products);
    var lines=checked.map(function(l){
      var p=products.find(function(p){return Number(p.id)===l.productId;});
      return {price:p.price,qty:l.qty,taxRate:p.taxRate};
    });
    var totals=calcTotals_(lines,'none',0);
    if (op==='quote') return {total:totals.total,subtotal:totals.subtotal,tax:totals.tax};
    if (!isFinite(Number(req.expectedTotal)) || r2_(Number(req.expectedTotal))!==r2_(totals.total))
      throw new Error('Prices changed. Review the updated total before settlement.');
    var method=String(req.paymentMethod || '');
    if (['cash','card','upi'].indexOf(method)<0) throw new Error('Choose a payment method.');
    var result=checkout_({items:checked.map(function(l){return {productId:l.productId,qty:l.qty};}),
      paymentMethod:method,amountPaid:req.amountPaid,gstSupply:req.gstSupply,
      tableService:{table:r.table},clientRef:'restaurant:'+r.id,_actor:req._actor});
    r.status='paid'; r.invoiceNo=result.sale.invoiceNo;
  } else throw new Error('Unknown restaurant operation.');
  r.version++; r.updatedAt=new Date().toISOString();
  restaurantWrite_(r);
  return {order:restaurantPublic_(r),invoiceNo:r.invoiceNo || ''};
}

function reservationTime_(value) {
  var s=String(value || '');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)) throw new Error('Invalid reservation time.');
  var t=new Date(s).getTime();
  if (!isFinite(t) || new Date(t).toISOString()!==s) throw new Error('Invalid reservation time.');
  return t;
}
function reservationPublic_(r) {
  var out=Object.assign({},r); delete out._row; delete out.lastOp; return out;
}
function restaurantReservation_(req,cfg) {
  var op=String(req.operation).slice(12), rows=readTable_('RestaurantReservations');
  if (op==='list') {
    var from=reservationTime_(req.from), to=reservationTime_(req.to);
    if (to<=from || to-from>49*3600000) throw new Error('Choose a single day.');
    return {reservations:rows.filter(function(r){return new Date(r.startAt).getTime()<to &&
      new Date(r.endAt).getTime()>from;}).sort(function(a,b){return String(a.startAt).localeCompare(String(b.startAt));}).map(reservationPublic_)};
  }
  var id=restaurantId_(req.id), opId=restaurantId_(req.operationId);
  var r=rows.find(function(x){return x.id===id;});
  if (r && r.lastOp===opId) return {reservation:reservationPublic_(r)};
  if (r && Number(req.version)!==r.version) throw new Error('Another counter changed this reservation. Refresh first.');
  if (!r && (op!=='save' || Number(req.version)!==0)) throw new Error('Reservation not found. Refresh first.');
  if (r && r.status!=='booked') throw new Error('This reservation is already closed.');
  var now=new Date().toISOString();
  if (op==='save') {
    var table=String(req.table || ''), guest=String(req.guest || '').trim(), size=Number(req.partySize);
    var start=reservationTime_(req.startAt), end=reservationTime_(req.endAt);
    if (cfg.tables.indexOf(table)<0 || /^[\s]*[=+@-]/.test(table) ||
        !guest || guest.length>80 || /^[\s]*[=+@-]/.test(guest) ||
        !Number.isInteger(size) || size<1 || size>100 ||
        end-start<15*60000 || end-start>8*3600000 || start<Date.now()-5*60000 ||
        start>Date.now()+366*86400000) throw new Error('Check the table, guest, party size and time.');
    if (rows.some(function(x){return x.id!==id && x.table===table &&
        (x.status==='booked' || x.status==='seated') && new Date(x.startAt).getTime()<end &&
        new Date(x.endAt).getTime()>start;})) throw new Error('This table is already reserved during that time.');
    if (!r) r={id:id,version:0,createdAt:now};
    Object.assign(r,{table:table,guest:guest,partySize:size,startAt:req.startAt,endAt:req.endAt,status:'booked'});
  } else if (op==='cancel' || op==='seat') {
    if (op==='seat' && restaurantRead_().some(function(o){return o.table===r.table && o.status==='open';}))
      throw new Error('This table has an open order. Settle it before seating this reservation.');
    r.status=op==='seat'?'seated':'cancelled';
  } else throw new Error('Unknown reservation operation.');
  r.version++; r.lastOp=opId; r.updatedAt=now;
  if (r._row) writeRow_('RestaurantReservations',r._row,r);
  else appendRows_('RestaurantReservations',[r]);
  SpreadsheetApp.flush();
  return {reservation:reservationPublic_(r)};
}

