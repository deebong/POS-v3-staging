// Public catalog and order requests. Orders are reviewed in the POS before billing.
function shopConfig_() {
  var raw = {};
  try { raw = JSON.parse(settingsMap_().onlineStoreConfig || '{}'); } catch (_) {}
  return { enabled: raw.enabled === true, all: raw.all === true,
    ids: Array.isArray(raw.ids) ? raw.ids.map(Number) : [],
    name: String(raw.name || settingsMap_().storeName || 'Marvels Store').slice(0,80) };
}
// Match the checkout batch rules before advertising stock to online customers.
function shopSellableStock_(product, batches, businessDate) {
  if (!product.isActive || !(product.stock > 0)) return 0;
  if (!batches.length) return Math.floor(product.stock);
  var eligible = batches.reduce(function(total, batch) {
    var date = new Date(String(batch.expiryDate || '') + 'T00:00:00Z');
    return total + (batch.quantity > 0 && /^\d{4}-\d{2}-\d{2}$/.test(batch.expiryDate) &&
      isFinite(date.getTime()) && date.toISOString().slice(0,10) === batch.expiryDate &&
      batch.expiryDate >= businessDate ? batch.quantity : 0);
  }, 0);
  var available = Math.floor(r3_(eligible));
  if (available <= 0) return 0;
  try { checkoutBatchAllocations_(product, batches, available, businessDate); }
  catch (_) { return 0; }
  return available;
}

function shopCatalog_() {
  var c = shopConfig_();
  if (!c.enabled) throw new Error('Store is offline.');
  var batchesByProduct = {};
  readTable_('StockBatches').forEach(function(batch) {
    if (!batchesByProduct[batch.productId]) batchesByProduct[batch.productId] = [];
    batchesByProduct[batch.productId].push(batch);
  });
  var businessDate = Utilities.formatDate(new Date(), businessTz_(), 'yyyyMMdd')
    .replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  var products = [];
  readTable_('Products').forEach(function(p) {
    if (!p.isActive || (!c.all && c.ids.indexOf(p.id) < 0)) return;
    var stock = shopSellableStock_(p, batchesByProduct[p.id] || [], businessDate);
    if (stock > 0) products.push({ id:p.id, name:p.name, category:p.category, price:p.price, unit:p.unit,
      stock:stock, imageUrl: /^https:\/\//i.test(p.imageUrl || '') ? p.imageUrl : '' });
  });
  return { name:c.name, customerLogin:shopPortalEnabled_(), whatsappAvailable:waAvailable_(), products:products };
}
function shopOrdersSheet_() {
  var ss = ss_(), sh = ss.getSheetByName('OnlineOrders');
  if (!sh) {
    sh = ss.insertSheet('OnlineOrders');
    sh.appendRow(['Order ID','Request ID','Created','Customer','Phone','Address','Items JSON','Total','Status','Customer ID','Invoice']);
  }
  if (sh.getLastColumn()<11) sh.getRange(1,10,1,2).setValues([['Customer ID','Invoice']]);
  return sh;
}
function shopText_(v, max) {
  var s = String(v || '').trim().slice(0,max);
  // Prevent spreadsheet formula injection.
  return /^[=+@\-\t\r]/.test(s) ? "'" + s : s;
}
function shopOrder_(r) {
  return withLock_(function() {
    var catalog = shopCatalog_(), sh = shopOrdersSheet_();
    var requestId = String(r.requestId || '');
    if (!/^[a-zA-Z0-9-]{20,80}$/.test(requestId)) throw new Error('Invalid request ID.');
    var rows = sh.getDataRange().getValues();
    for (var i=1;i<rows.length;i++) if (String(rows[i][1]) === requestId)
      return { orderId:String(rows[i][0]) };
    var customer=r.session?shopSession_(r.session):null;
    if(r.whatsappConsent===true && waAvailable_() && (!customer || !waPhone_(customer.phone))) throw new Error('Sign in with a valid WhatsApp number to request a receipt.');
    var name=shopText_(customer?customer.name:r.name,80), phone=String(customer?customer.phone:r.phone || '').trim(), address=shopText_(r.address,300);
    if (!name || !/^\+?[0-9 ()-]{7,24}$/.test(phone) || !address) throw new Error('Enter name, phone and address.');
    if (!Array.isArray(r.items) || !r.items.length || r.items.length>50) throw new Error('Invalid cart.');
    var seen={}, total=0, items=r.items.map(function(line) {
      var id=Number(line.id), qty=Number(line.qty);
      var p=catalog.products.filter(function(x){return x.id===id;})[0];
      if (!p || seen[id] || !Number.isInteger(qty) || qty<1 || qty>p.stock) throw new Error('An item is unavailable or has insufficient stock.');
      if (Number(line.price)!==p.price) throw new Error('Prices changed. Refresh the catalog.');
      seen[id]=true; total+=p.price*qty;
      return {id:id,name:p.name,qty:qty,price:p.price};
    });
    var id='WEB-'+Utilities.getUuid();
    sh.appendRow([id,requestId,new Date(),name,shopText_(phone,24),address,JSON.stringify(items),Math.round(total*100)/100,'Pending',customer?customer.id:'','']);
    if(r.whatsappConsent===true && !waAvailable_())return {orderId:id,whatsappWarning:'Order saved. Automatic WhatsApp is disabled.'};
    if(r.whatsappConsent===true) {
      try {waQueue_('order:'+id,phone,'',id);} catch(e) {return {orderId:id,whatsappWarning:'Order saved; WhatsApp request could not be queued.'};}
    }
    return {orderId:id};
  });
}
// Compare the original requested products, quantities and unit prices before linking.
function shopInvoiceItemsMatch_(json, lines) {
  var requested;
  try { requested=JSON.parse(String(json)); } catch (_) { return false; }
  if(!Array.isArray(requested) || !requested.length || !Array.isArray(lines) || !lines.length) return false;
  function totals(items, key) {
    var result={};
    for(var i=0;i<items.length;i++) {
      var item=items[i], id=Number(item[key]), qty=Number(item.qty), price=Number(item.price);
      if(!Number.isInteger(id)||id<1||!isFinite(qty)||qty<=0||!isFinite(price)||price<0) return null;
      var k=id+':'+r2_(price);
      result[k]=r3_((result[k]||0)+qty);
    }
    return result;
  }
  var a=totals(requested,'id'), b=totals(lines,'productId');
  if(!a||!b) return false;
  var keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(function(k){return a[k]===b[k];});
}
function shopManage_(r) {
  authRequireRole_(r,'admin');
  return withLock_(function() {
    if (r.operation==='config') {
      var c=r.config || {};
      if (!Array.isArray(c.ids) || c.ids.length>10000) throw new Error('Invalid product selection.');
      var value=JSON.stringify({enabled:c.enabled===true,all:c.all===true,ids:c.ids.map(Number).filter(function(n){return n>0 && Number.isInteger(n);}),name:String(c.name||'Marvels Store').slice(0,80)});
      var sh=sheet_('Settings'), rows=readTable_('Settings'), existing=rows.filter(function(x){return x.key==='onlineStoreConfig';})[0];
      if(existing) writeRow_('Settings',existing._row,{key:'onlineStoreConfig',value:value});
      else appendRows_('Settings',[{key:'onlineStoreConfig',value:value}]);
    }
    var sheet=shopOrdersSheet_(), data=sheet.getDataRange().getValues();
    if(r.operation==='linkInvoice') {
      var invoice=str_(r.invoiceNo,120), hit=getSale_({invoiceNo:invoice}), sale=hit.sale;
      if(!sale || sale.status!=='completed') throw new Error('Completed invoice not found.');
      var found=false;
      for(var j=1;j<data.length;j++) if(String(data[j][0])===String(r.orderId)) {
        if(data[j][8]==='Cancelled') throw new Error('Cancelled orders cannot be linked.');
        if(data.some(function(row,k){return k>0 && k!==j && String(row[10]||'')===invoice;}))
          throw new Error('Invoice already belongs to another order.');
        if(!shopInvoiceItemsMatch_(data[j][6],hit.items)) throw new Error('Invoice items must match the online order.');
        var customer=shopCustomerById_(String(data[j][9]||''));
        if(!customer || !shopPhone_(customer.phone) || shopPhone_(customer.phone)!==shopPhone_(sale.customerPhone) || readTable_('Customers').filter(function(c){return c.active!==false && shopPhone_(c.phone)===shopPhone_(customer.phone);}).length!==1)
          throw new Error('Invoice customer phone must match the verified customer record.');
        if(data[j][10] && String(data[j][10])!==invoice) throw new Error('Order already has an invoice.');
        sheet.getRange(j+1,11).setValue(invoice); data[j][10]=invoice;
        waLinkOrder_(String(data[j][0]),invoice); found=true; break;
      }
      if(!found) throw new Error('Order not found.');
    }
    if(r.operation==='status') {
      var allowed=['Reviewed','Cancelled'];
      if(allowed.indexOf(r.status)<0) throw new Error('Invalid status.');
      for(var i=1;i<data.length;i++) if(String(data[i][0])===String(r.orderId) && data[i][8]==='Pending') {
        sheet.getRange(i+1,9).setValue(r.status); data[i][8]=r.status; break;
      }
    }
    return { config:shopConfig_(), orders:data.slice(1).reverse().slice(0,200).map(function(x){
      var items=[]; try {items=JSON.parse(x[6]);} catch(_) {}
      return {id:String(x[0]),created:String(x[2]),name:String(x[3]),phone:String(x[4]),address:String(x[5]),items:items,total:Number(x[7]),status:String(x[8]),customerId:String(x[9]||''),invoiceNo:String(x[10]||'')};
    }) };
  });
}


// Customer portal is opt-in. Run setupCustomerPortal once in the bound script editor.
// Codes are sent only to unique active POS customer email addresses.
function setupCustomerPortal() {
  var props=PropertiesService.getScriptProperties();
  MailApp.getRemainingDailyQuota();
  if(!props.getProperty('SHOP_PORTAL_SECRET')) props.setProperty('SHOP_PORTAL_SECRET',Utilities.getUuid()+Utilities.getUuid());
  props.setProperty('SHOP_PORTAL_ENABLED','true');
}
function disableCustomerPortal() {
  PropertiesService.getScriptProperties().deleteProperty('SHOP_PORTAL_ENABLED');
}
function shopPortalEnabled_() {
  var p=PropertiesService.getScriptProperties();
  return p.getProperty('SHOP_PORTAL_ENABLED')==='true' && !!p.getProperty('SHOP_PORTAL_SECRET');
}
function shopEmail_(v) {
  var s=String(v||'').trim().toLowerCase();
  return s.length<=160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?s:'';
}
function shopPhone_(v) { var s=String(v||'').replace(/\D/g,''); return /^[6-9]\d{9}$/.test(s)?'91'+s:s; }
function shopCustomerByEmail_(email) {
  var matches=readTable_('Customers').filter(function(c){return c.active!==false && shopEmail_(c.email)===email;});
  return email && matches.length===1?matches[0]:null;
}
function shopCustomerById_(id) {
  if(!id)return null;
  var matches=readTable_('Customers').filter(function(c){return String(c.id)===id && c.active!==false;});
  return matches.length===1?matches[0]:null;
}
function shopRandom_() { return Utilities.getUuid()+Utilities.getUuid(); }
function shopMac_(value) {
  var secret=PropertiesService.getScriptProperties().getProperty('SHOP_PORTAL_SECRET');
  if(!secret) throw new Error('Customer login is unavailable.');
  return authHex_(Utilities.computeHmacSha256Signature(String(value),secret));
}
function shopLoginStart_(r) {
  if(!shopPortalEnabled_()) throw new Error('Customer login is unavailable.');
  var email=shopEmail_(r.email), challenge=shopRandom_(), cache=CacheService.getScriptCache();
  if(!email) throw new Error('Enter a valid email address.');
  var key='shop:mail:'+authSha_(email);
  var send=withLock_(function(){
    if(cache.get(key))return false;
    cache.put(key,'1',90);
    var props=PropertiesService.getScriptProperties(), day=new Date().toISOString().slice(0,10);
    var countKey='SHOP_MAIL_COUNT', count=props.getProperty('SHOP_MAIL_DAY')===day?Number(props.getProperty(countKey)||0):0;
    if(count>=50)return false;
    var customer=shopCustomerByEmail_(email);
    if(!customer)return false;
    var mac=shopMac_(challenge), code=String(parseInt(mac.slice(0,12),16)%1000000).padStart(6,'0');
    cache.put('shop:challenge:'+authSha_(challenge),JSON.stringify({id:customer.id,email:email,hash:shopMac_(challenge+':'+code),attempts:0,expires:Date.now()+300000}),300);
    props.setProperties({SHOP_MAIL_DAY:day,SHOP_MAIL_COUNT:String(count+1)});
    return code;
  });
  if(send) {
    try { MailApp.sendEmail(email,'Your Marvels store sign-in code','Your sign-in code is '+send+'. It expires in 5 minutes. If you did not request it, ignore this email.'); }
    catch(err) { /* Keep responses identical for registered and unregistered addresses. */ }
  }
  return {challenge:challenge};
}
function shopLoginVerify_(r) {
  if(!shopPortalEnabled_())throw new Error('Customer login is unavailable.');
  var challenge=String(r.challenge||''), code=String(r.code||'');
  if(!/^[a-f0-9-]{72}$/i.test(challenge)||!/^\d{6}$/.test(code)) throw new Error('Invalid or expired code.');
  return withLock_(function(){
    var cache=CacheService.getScriptCache(), key='shop:challenge:'+authSha_(challenge), raw=cache.get(key);
    if(!raw)throw new Error('Invalid or expired code.');
    var ch=JSON.parse(raw);
    if(Date.now()>=ch.expires){cache.remove(key);throw new Error('Invalid or expired code.');}
    ch.attempts++;
    if(ch.attempts>=5)cache.remove(key);
    else cache.put(key,JSON.stringify(ch),Math.max(1,Math.ceil((ch.expires-Date.now())/1000)));
    if(ch.hash!==shopMac_(challenge+':'+code))throw new Error('Invalid or expired code.');
    cache.remove(key);
    var customer=shopCustomerByEmail_(ch.email);
    if(!customer || String(customer.id)!==String(ch.id))throw new Error('Invalid or expired code.');
    var token=shopRandom_();
    cache.put('shop:session:'+authSha_(token),JSON.stringify({id:customer.id,email:ch.email,expires:Date.now()+1800000}),1800);
    return {session:token};
  });
}
function shopSession_(token) {
  if(!shopPortalEnabled_() || !/^[a-f0-9-]{72}$/i.test(String(token||'')))throw new Error('Sign in again.');
  var raw=CacheService.getScriptCache().get('shop:session:'+authSha_(token));
  if(!raw)throw new Error('Sign in again.');
  var s=JSON.parse(raw), c=shopCustomerByEmail_(s.email);
  if(!c || String(c.id)!==String(s.id) || Date.now()>=s.expires)throw new Error('Sign in again.');
  return c;
}
function shopAccount_(r) {
  var c=shopSession_(r.session), rows=shopOrdersSheet_().getDataRange().getValues();
  return {customer:{name:c.name,phone:c.phone||'',address:c.address||''},loyalty:loyaltyForCustomer_(c),
    orders:rows.slice(1).filter(function(x){return String(x[9]||'')===String(c.id);}).reverse().slice(0,50).map(function(x){
      return {id:String(x[0]),created:String(x[2]),total:Number(x[7]),status:String(x[8]),invoiceNo:String(x[10]||'')};
    })};
}
function shopLogout_(r) {
  if(/^[a-f0-9-]{72}$/i.test(String(r.session||'')))CacheService.getScriptCache().remove('shop:session:'+authSha_(r.session));
  return {};
}

function shopInvoice_(r) {
  return withLock_(function(){
    var c=shopSession_(r.session), orderId=String(r.orderId||'');
    var rows=shopOrdersSheet_().getDataRange().getValues();
    var order=rows.slice(1).filter(function(x){return String(x[0])===orderId && String(x[9]||'')===String(c.id);});
    if(order.length!==1 || !order[0][10]) throw new Error('Invoice unavailable.');
    var invoice=String(order[0][10]), hit=getSale_({invoiceNo:invoice});
    if(!hit.sale || hit.sale.status!=='completed' || !shopPhone_(c.phone) ||
      shopPhone_(hit.sale.customerPhone)!==shopPhone_(c.phone)) throw new Error('Invoice unavailable.');
    authBudget_('shopInvoice:'+authSha_(String(c.id)),10);
    var cfg=billConfig_(), token=(cfg?'gw-':'')+Utilities.getUuid()+Utilities.getUuid();
    appendRows_('InvoiceShares',[{tokenHash:authSha_(token),invoiceNo:invoice,kind:'receipt',
      expiresAt:new Date(Date.now()+86400000).toISOString(),revoked:false}]);
    return {token:token,merchant:cfg?cfg.merchant:null};
  });
}
