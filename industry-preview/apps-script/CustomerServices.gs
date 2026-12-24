// Shared loyalty and opt-in WhatsApp Business receipt delivery.
function loyaltyPhone_(v) {
  var p=shopPhone_(v);
  return /^[1-9]\d{10,14}$/.test(p)?p:'';
}
function loyaltyRate_() {
  var v=Number(settingsMap_().loyaltyEarnEvery);
  return Number.isInteger(v)&&v>=1&&v<=1000000?v:100;
}
function loyaltyMembers_() {
  var customers=readTable_('Customers').filter(function(c){return c.active!==false;});
  var counts={}, members={};
  customers.forEach(function(c){var p=loyaltyPhone_(c.phone);if(p)counts[p]=(counts[p]||0)+1;});
  customers.forEach(function(c){
    var p=loyaltyPhone_(c.phone);
    if(p && counts[p]===1) members[String(c.id)]={id:String(c.id),name:c.name,phone:c.phone,key:p,spend:0,sales:[],adjustments:[]};
  });
  var byPhone={};Object.keys(members).forEach(function(id){byPhone[members[id].key]=members[id];});
  readTable_('Sales').forEach(function(s){
    var m=byPhone[loyaltyPhone_(s.customerPhone)];
    if(!m||s.status!=='completed')return;
    m.spend+=Number(s.total)||0;
    m.sales.push({invoiceNo:s.invoiceNo,createdAt:s.createdAt,total:s.total});
  });
  readTable_('LoyaltyAdjustments').forEach(function(a){
    var m=members[String(a.customerId)];
    if(m)m.adjustments.push({at:a.createdAt,points:a.points,reason:a.reason});
  });
  var rate=loyaltyRate_();
  return Object.keys(members).map(function(id){
    var m=members[id];m.earned=Math.floor(m.spend/rate);
    m.points=Math.max(0,m.earned+m.adjustments.reduce(function(n,a){return n+Number(a.points);},0));
    m.purchases=m.sales.length;
    m.lastAt=m.sales.reduce(function(latest,s){return !latest||s.createdAt>latest?s.createdAt:latest;},'');
    return m;
  });
}
function loyaltyManage_(r) {
  authRequireRole_(r,'manager');
  if(!r.operation || r.operation==='list') return {rate:loyaltyRate_(),members:loyaltyMembers_()};
  authRequireRole_(r,'admin');
  return withLock_(function(){
    if(r.operation==='rate') {
      var rate=Number(r.rate);
      if(!Number.isInteger(rate)||rate<1||rate>1000000)throw new Error('Invalid earn rate.');
      var row=readTable_('Settings').filter(function(x){return x.key==='loyaltyEarnEvery';})[0];
      if(row)writeRow_('Settings',row._row,{key:'loyaltyEarnEvery',value:String(rate)});
      else appendRows_('Settings',[{key:'loyaltyEarnEvery',value:String(rate)}]);
    } else if(r.operation==='adjust') {
      var members=loyaltyMembers_(), m=members.filter(function(x){return x.id===String(r.customerId);})[0];
      var points=Number(r.points), id=String(r.id||''), reason=str_(r.reason,120);
      if(!m||!Number.isInteger(points)||!points||Math.abs(points)>1000000||!reason||!/^[a-zA-Z0-9-]{20,100}$/.test(id))
        throw new Error('Invalid loyalty adjustment.');
      var existing=readTable_('LoyaltyAdjustments').filter(function(a){return a.id===id;})[0];
      if(existing) {
        if(existing.customerId!==m.id||existing.points!==points||existing.reason!==reason)throw new Error('Adjustment ID already used.');
      } else {
        if(m.points+points<0)throw new Error('Not enough points available.');
        appendRows_('LoyaltyAdjustments',[{id:id,customerId:m.id,points:points,reason:reason,createdAt:new Date().toISOString(),actorId:r._actor.id}]);
      }
    } else if(r.operation==='import') {
      if(!Array.isArray(r.entries)||r.entries.length>2000)throw new Error('Invalid loyalty import.');
      var members=loyaltyMembers_(), byPhone={};
      members.forEach(function(m){byPhone[m.key]=m;});
      var existing={};readTable_('LoyaltyAdjustments').forEach(function(a){existing[a.id]=true;});
      var additions=[], skipped=0;
      r.entries.forEach(function(e){
        var m=byPhone[loyaltyPhone_(e.phone)], points=Number(e.points), date=new Date(e.at), reason=str_(e.reason,120);
        if(!m||!Number.isInteger(points)||!points||Math.abs(points)>1000000||!isFinite(date.getTime())||!reason){skipped++;return;}
        var id='legacy-'+authSha_(JSON.stringify([m.id,date.toISOString(),points,reason]));
        if(existing[id]){skipped++;return;}
        existing[id]=true;additions.push({id:id,customerId:m.id,points:points,reason:reason,createdAt:date.toISOString(),actorId:r._actor.id});
      });
      if(additions.length)appendRows_('LoyaltyAdjustments',additions);
      // Only initialize the shared rate when no administrator has set it.
      if(r.rate!=null && !readTable_('Settings').some(function(x){return x.key==='loyaltyEarnEvery';})) {
        var initial=Number(r.rate);
        if(Number.isInteger(initial)&&initial>=1&&initial<=1000000)
          appendRows_('Settings',[{key:'loyaltyEarnEvery',value:String(initial)}]);
      }
      return {imported:additions.length,skipped:skipped};
    } else throw new Error('Unknown loyalty operation.');
    return {rate:loyaltyRate_(),members:loyaltyMembers_()};
  });
}
function loyaltyForCustomer_(c) {
  var p=loyaltyPhone_(c.phone);
  if(!p)return {available:false};
  var m=loyaltyMembers_().filter(function(x){return x.id===String(c.id);})[0];
  return m?{available:true,points:m.points,rate:loyaltyRate_()}: {available:false};
}

// Configure Script Properties and run setupWhatsAppReceipts in the bound editor.
function waConfig_() {
  var p=PropertiesService.getScriptProperties(), version=p.getProperty('WA_GRAPH_VERSION')||'',
    phoneId=p.getProperty('WA_PHONE_NUMBER_ID')||'', token=p.getProperty('WA_ACCESS_TOKEN')||'',
    template=p.getProperty('WA_TEMPLATE_NAME')||'', language=p.getProperty('WA_TEMPLATE_LANGUAGE')||'';
  if(!/^v\d+\.\d+$/.test(version)||!/^\d{5,30}$/.test(phoneId)||!token||
    !/^[a-z0-9_]{1,128}$/.test(template)||!/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language))return null;
  return {version:version,phoneId:phoneId,token:token,template:template,language:language};
}
function waConfigured_() {
  return PropertiesService.getScriptProperties().getProperty('WA_RECEIPTS_ENABLED')==='true' && !!waConfig_();
}
function waMode_() {
  return PropertiesService.getScriptProperties().getProperty('WA_RECEIPTS_MODE')==='automatic' && waConfigured_()?'automatic':'manual';
}
function waAvailable_() { return waMode_()==='automatic'; }
function setupWhatsAppReceipts() {
  if(!waConfig_())throw new Error('Set WA_GRAPH_VERSION, WA_PHONE_NUMBER_ID, WA_ACCESS_TOKEN, WA_TEMPLATE_NAME and WA_TEMPLATE_LANGUAGE first.');
  // Create the queue before enabling the scheduled worker.
  sheet_('WhatsAppOutbox');
  var triggers=ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='processWhatsAppReceipts';});
  if(!triggers.length)ScriptApp.newTrigger('processWhatsAppReceipts').timeBased().everyMinutes(5).create();
  PropertiesService.getScriptProperties().setProperty('WA_RECEIPTS_ENABLED','true');
}
function disableWhatsAppReceipts() {
  PropertiesService.getScriptProperties().deleteProperty('WA_RECEIPTS_ENABLED');
  PropertiesService.getScriptProperties().deleteProperty('WA_RECEIPTS_MODE');
  ScriptApp.getProjectTriggers().forEach(function(t){if(t.getHandlerFunction()==='processWhatsAppReceipts')ScriptApp.deleteTrigger(t);});
}
function waPhone_(v) {
  var p=shopPhone_(v);
  return /^[1-9]\d{10,14}$/.test(p)?p:'';
}
function waQueue_(id,phone,invoice,orderId) {
  if(!waAvailable_())return;
  var p=waPhone_(phone);
  if(!p)throw new Error('A valid WhatsApp number with country code is required.');
  var rows=readTable_('WhatsAppOutbox');
  if(rows.some(function(x){return x.id===id || (invoice && x.invoiceNo===invoice);}))return;
  appendRows_('WhatsAppOutbox',[{id:id,phone:p,invoiceNo:invoice||'',orderId:orderId||'',
    status:invoice?'Pending':'Awaiting invoice',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),detail:'Consent recorded'}]);
}
function waLinkOrder_(orderId,invoice) {
  var rows=readTable_('WhatsAppOutbox'), job=rows.filter(function(x){return x.orderId===orderId && x.status==='Awaiting invoice';})[0];
  if(!job)return;
  var duplicate=rows.some(function(x){return x.invoiceNo===invoice && x.id!==job.id;});
  job.invoiceNo=invoice;job.status=duplicate?'Skipped':'Pending';job.updatedAt=new Date().toISOString();
  job.detail=duplicate?'Receipt already queued':'Ready for delivery';
  writeRow_('WhatsAppOutbox',job._row,job);
}
function waReceiptUrl_(invoice) {
  var cfg=billConfig_(), token=(cfg?'gw-':'')+Utilities.getUuid()+Utilities.getUuid();
  appendRows_('InvoiceShares',[{tokenHash:authSha_(token),invoiceNo:invoice,kind:'receipt',
    expiresAt:new Date(Date.now()+86400000).toISOString(),revoked:false}]);
  if(cfg)return 'https://bill.marvels.pro/#'+cfg.merchant+'/'+token;
  var url=ScriptApp.getService().getUrl();
  if(!url||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url))throw new Error('Web app URL unavailable.');
  return url+'?invoiceShare='+encodeURIComponent(token);
}
// Run by an authorized time trigger. A transport exception is ambiguous, so it
// is never retried automatically. Only explicit HTTP failures can be retried.
function processWhatsAppReceipts() {
  if(!waAvailable_())return;
  var cfg=waConfig_();
  for(var n=0;n<5;n++) {
    var job=withLock_(function(){
      var row=readTable_('WhatsAppOutbox').filter(function(x){return x.status==='Pending';})[0];
      if(!row)return null;
      row.status='Sending';row.updatedAt=new Date().toISOString();row.detail='Claimed by worker';
      writeRow_('WhatsAppOutbox',row._row,row);SpreadsheetApp.flush();return row;
    });
    if(!job)return;
    var status='Failed', detail='Receipt validation failed';
    try {
      var hit=getSale_({invoiceNo:job.invoiceNo}), sale=hit.sale;
      if(!sale||sale.status!=='completed'||!waPhone_(job.phone)||waPhone_(sale.customerPhone)!==job.phone)
        throw new Error('Receipt unavailable');
      if(job.orderId) {
        var rows=shopOrdersSheet_().getDataRange().getValues();
        var order=rows.filter(function(x){return String(x[0])===job.orderId && String(x[10]||'')===job.invoiceNo && x[8]!=='Cancelled';});
        if(order.length!==1)throw new Error('Order unavailable');
      }
      var url=withLock_(function(){return waReceiptUrl_(job.invoiceNo);});
      var body={messaging_product:'whatsapp',to:job.phone,type:'template',template:{name:cfg.template,
        language:{code:cfg.language},components:[{type:'body',parameters:[{type:'text',text:job.invoiceNo},{type:'text',text:url}]}]}};
      try {
        var response=UrlFetchApp.fetch('https://graph.facebook.com/'+cfg.version+'/'+cfg.phoneId+'/messages',{
          method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+cfg.token},
          payload:JSON.stringify(body),muteHttpExceptions:true});
        var code=response.getResponseCode();
        if(code>=200&&code<300){status='Accepted';detail='Accepted by WhatsApp; delivery unconfirmed';}
        else if(code>=400&&code<500&&code!==408){status='Failed';detail='WhatsApp HTTP '+code;}
        else {status='Unknown';detail='WhatsApp HTTP '+code+'; check provider before retrying';}
      } catch(networkError) {status='Unknown';detail='Transport outcome unknown; check provider before retrying';}
    } catch(validationError) { /* Do not store tokens, phone numbers or provider response bodies in errors. */ }
    withLock_(function(){
      var row=readTable_('WhatsAppOutbox').filter(function(x){return x.id===job.id;})[0];
      if(row && row.status==='Sending'){row.status=status;row.detail=detail;row.updatedAt=new Date().toISOString();writeRow_('WhatsAppOutbox',row._row,row);}
    });
  }
}
function whatsappManage_(r) {
  authRequireRole_(r,'admin');
  if(r.operation==='setMode')return withLock_(function(){
    var mode=String(r.mode||'');
    if(mode!=='manual' && mode!=='automatic')throw new Error('Invalid WhatsApp receipt mode.');
    if(mode==='automatic' && !waConfigured_())throw new Error('Configure WhatsApp Business in Apps Script first.');
    PropertiesService.getScriptProperties().setProperty('WA_RECEIPTS_MODE',mode);
    return {mode:mode,enabled:waAvailable_()};
  });
  if(r.operation==='retry')return withLock_(function(){
    var row=readTable_('WhatsAppOutbox').filter(function(x){return x.id===String(r.id);})[0];
    if(!row||row.status!=='Failed')throw new Error('Only failed deliveries can be retried.');
    row.status='Pending';row.detail='Retry requested';row.updatedAt=new Date().toISOString();writeRow_('WhatsAppOutbox',row._row,row);
    return {ok:true};
  });
  return {mode:waMode_(),configured:waConfigured_(),enabled:waAvailable_(),jobs:readTable_('WhatsAppOutbox').slice(-50).reverse().map(function(x){
    return {id:x.id,invoiceNo:x.invoiceNo,status:x.status,detail:x.detail,updatedAt:x.updatedAt};
  })};
}
