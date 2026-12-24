/** Built-in Door Delivery plugin. Sales retain the fee and tax agreed at checkout. */
function deliveryConfig_(value) {
  var raw;
  try { raw=typeof value==='string'?JSON.parse(value):value; } catch(e) { throw new Error('Invalid delivery configuration.'); }
  if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw new Error('Invalid delivery configuration.');
  function amount(v) { return typeof v==='number' && isFinite(v) && v>=0 && v<=1000000 && r2_(v)===v; }
  var fee=raw.fee==null?0:raw.fee, minimum=raw.minimum==null?0:raw.minimum, rate=raw.taxRate==null?0:raw.taxRate;
  var hsn=String(raw.hsn||'');
  var zones=raw.zones==null?[]:raw.zones, ids={};
  if(!Array.isArray(zones)||zones.length>20)throw new Error('Use up to 20 delivery zones.');
  zones=zones.map(function(z){
    if(!z||typeof z!=='object'||Array.isArray(z))throw new Error('Invalid delivery zone.');
    var id=String(z.id||'').trim(),name=String(z.name||'').trim();
    if(!/^[a-z0-9-]{1,32}$/.test(id)||!name||name.length>60||ids[id]||!amount(z.fee))throw new Error('Check each delivery zone name and fee.');
    ids[id]=true;return{id:id,name:name,fee:z.fee};
  });
  if (!amount(fee)||!amount(minimum)||typeof rate!=='number'||!isFinite(rate)||rate<0||rate>100||
      (hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn))) throw new Error('Invalid delivery fee, minimum, tax rate or HSN/SAC.');
  return {enabled:raw.enabled===true,fee:fee,minimum:minimum,taxRate:rate,hsn:hsn,zones:zones};
}
function deliveryValidate_(d) {
  if (!d || typeof d!=='object') throw new Error('Invalid delivery details.');
  var cfg=deliveryConfig_({fee:d.fee,taxRate:d.taxRate,hsn:d.hsn});
  var name=str_(d.name,80), phone=str_(d.phone,24), address=str_(d.address,300);
  var states=['pending','preparing','out','delivered'];
  if (!name||!address||!/^\+?[\d\s()-]{7,24}$/.test(phone)||states.indexOf(d.status)<0||
      r2_(cfg.fee*cfg.taxRate/100)!==Number(d.tax)) throw new Error('Invalid delivery details.');
  var zoneId=str_(d.zoneId,32),zoneName=str_(d.zoneName,60);
  if(zoneId&&!/^[a-z0-9-]{1,32}$/.test(zoneId))throw new Error('Invalid delivery zone.');
  return {fee:cfg.fee,taxRate:cfg.taxRate,tax:Number(d.tax),hsn:cfg.hsn,zoneId:zoneId,zoneName:zoneName,name:name,phone:phone,address:address,
    instructions:str_(d.instructions,200),assignee:str_(d.assignee,80),status:d.status};
}
function deliveryRead_(value) {
  if (!value) return null;
  try { return deliveryValidate_(JSON.parse(value)); } catch(e) { return null; }
}
function deliverySnapshot_(input, goods) {
  if (!input) return null;
  var raw=settingsMap_().pluginDoorDelivery || '{}', cfg=deliveryConfig_(raw);
  if (!cfg.enabled) throw new Error('Door Delivery is disabled.');
  if (r2_(goods.subtotal-goods.discount)<cfg.minimum) throw new Error('Order is below the delivery minimum.');
  var zoneId=str_(input.zoneId,32),zone=cfg.zones.find(function(z){return z.id===zoneId;});
  if(cfg.zones.length&&!zone)throw new Error('Choose a delivery zone.');
  if(!cfg.zones.length&&zoneId)throw new Error('Delivery zone is no longer available.');
  var fee=zone?zone.fee:cfg.fee;
  if(input.expectedFee!=null&&Number(input.expectedFee)!==fee)throw new Error('Delivery fee changed. Refresh the checkout.');
  if(input.expectedZoneName!=null&&String(input.expectedZoneName)!==(zone?zone.name:''))throw new Error('Delivery zone changed. Refresh the checkout.');
  return deliveryValidate_({fee:fee,taxRate:cfg.taxRate,tax:r2_(fee*cfg.taxRate/100),hsn:cfg.hsn,zoneId:zone?zone.id:'',zoneName:zone?zone.name:'',
    name:input.name,phone:input.phone,address:input.address,instructions:input.instructions,assignee:'',status:'pending'});
}
function updateDelivery_(req) {
  var rows=findRows_('Sales','invoiceNo',str_(req.invoiceNo,64));
  if (!rows.length) throw new Error('Delivery order not found.');
  var sale=readRow_('Sales',rows[0]), d=deliveryRead_(sale.deliveryData);
  if (!d || sale.status==='voided') throw new Error('Delivery order not found or voided.');
  var states=['pending','preparing','out','delivered'], current=states.indexOf(d.status), next=states.indexOf(req.status);
  if (next<0 || (next!==current && next!==current+1)) throw new Error('Delivery status changed. Refresh the order.');
  d.status=req.status; d.assignee=str_(req.assignee||d.assignee,80);
  sale.deliveryData=JSON.stringify(d); writeRow_('Sales',sale._row,sale);
  return {sale:pubSale_(sale)};
}

