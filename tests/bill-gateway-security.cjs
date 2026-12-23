const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(process.argv[2] || require('node:path').join(__dirname, '..', 'apps-script/Code.gs'),'utf8');
new vm.Script(source);
const section = source.slice(source.indexOf('function billConfig_()'));
const key = 'a'.repeat(64), merchant = 'm-' + 'b'.repeat(32);
const token = 'gw-' + crypto.randomUUID() + crypto.randomUUID();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const mac = s => crypto.createHmac('sha256',key).update(s).digest('hex');
const records = [{invoiceNo:'QA-1',kind:'gst',expiresAt:new Date(Date.now()+60000).toISOString(),revoked:false}];
const cache = new Map();
let role = 'admin', saleStatus = 'completed';
const props = {BILL_MERCHANT:merchant,BILL_SIGNING_KEY:key};
const ctx = vm.createContext({
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null})},
  Utilities:{Charset:{UTF_8:'UTF-8'},computeHmacSha256Signature:s=>Buffer.from(mac(s),'hex'),formatDate:()=> 'QA date'},
  CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},
  authHex_:b=>Buffer.from(b).toString('hex'), authSha_:sha,
  authRequireRole_:()=>{if(role!=='admin')throw Error('Forbidden');},
  withLock_:fn=>fn(),
  findRows_:(_t,_c,h)=>h===sha(token)?[2]:[],
  readRow_:()=>records[0],
  getSale_:()=>({sale:{invoiceNo:'QA-1',status:saleStatus,subtotal:10,discount:0,tax:0,total:10},items:[
    {name:'<script>alert(1)</script>',qty:1,price:10,lineSubtotal:10,lineTax:0}]}),
  settingsMap_:()=>({storeName:'<img src=x>',gstInvoiceTheme:'modern'})
});
vm.runInContext(section,ctx);
function request(overrides={}) {
  const timestamp = Math.floor(Date.now()/1000), nonce = crypto.randomBytes(16).toString('hex');
  const r = {merchant,timestamp,nonce,token,...overrides};
  r.signature=mac([r.merchant,r.timestamp,r.nonce,r.token].join('\n'));
  return r;
}
assert.throws(()=>ctx.sharedInvoiceHtml_(token,false),/Gateway required/);
const signed = request(), html = ctx.gatewayInvoice_(signed);
assert.match(html,/&lt;script&gt;/); assert.match(html,/&lt;img src=x&gt;/);
assert.doesNotMatch(html,/<script>alert/);
assert.throws(()=>ctx.gatewayInvoice_(signed),/Duplicate/);
assert.throws(()=>ctx.gatewayInvoice_({...request(),signature:'0'.repeat(64)}),/Invalid/);
assert.throws(()=>ctx.gatewayInvoice_(request({timestamp:1})),/Invalid/);
assert.throws(()=>ctx.gatewayInvoice_(request({merchant:'m-other'})),/Invalid/);
assert.throws(()=>ctx.sharedInvoiceHtml_('gw-'+'c'.repeat(64),true),/Invalid/);
records[0].revoked=true;
assert.throws(()=>ctx.sharedInvoiceHtml_(token,true),/Expired/);
records[0].revoked=false; records[0].expiresAt='2000-01-01T00:00:00Z';
assert.throws(()=>ctx.sharedInvoiceHtml_(token,true),/Expired/);
records[0].expiresAt=new Date(Date.now()+60000).toISOString(); saleStatus='void';
assert.throws(()=>ctx.sharedInvoiceHtml_(token,true),/unavailable/);
role='cashier'; assert.throws(()=>ctx.billGatewayManage_({operation:'status'}),/Forbidden/);
role='admin'; assert.equal(ctx.billGatewayManage_({operation:'status'}).configured,true);
assert.throws(()=>ctx.billGatewayManage_({operation:'unknown'}),/Unknown/);
props.BILL_MERCHANT='invalid!';
assert.throws(()=>ctx.billGatewayManage_({operation:'status'}),/configuration/);
delete props.BILL_MERCHANT;
delete props.BILL_SIGNING_KEY;
assert.equal(ctx.billGatewayManage_({operation:'status'}).configured,false);
let retries=0;
ctx.requireBillConfig_=()=>{retries++;props.BILL_MERCHANT=merchant;props.BILL_SIGNING_KEY=key;};
role='cashier'; assert.throws(()=>ctx.billGatewayManage_({operation:'retry'}),/Forbidden/);
assert.equal(retries,0);
role='admin'; assert.equal(ctx.billGatewayManage_({operation:'retry'}).configured,true);
assert.equal(retries,1);
console.log('Gateway signature, replay, expiry, revocation, escaping and admin checks passed.');

