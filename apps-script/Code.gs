/**
 * Marvels POS — Google Sheets backend (Google Apps Script)
 * ===========================================================
 * This script turns a Google Sheet into the database + API for the POS web app.
 *
 * SETUP (2 minutes)
 *  1. Create a new Google Sheet (any name).
 *  2. Extensions ▸ Apps Script. Delete the sample code, paste THIS WHOLE FILE, click Save.
 *  3. Deploy ▸ New deployment ▸ gear icon ▸ "Web app"
 *        Execute as:        Me
 *        Who has access:    Anyone
 *  4. Click Deploy, authorise when asked, then copy the "Web app URL" (ends in /exec).
 *  5. In the POS app: Settings ▸ Data source ▸ paste the URL ▸ Connect.
 *
 * The tabs Products, Sales, SaleItems, StockMovements and Settings are created automatically.
 * You can open them any time to view, filter, chart or (carefully) edit your data.
 *
 * AFTER EDITING THIS CODE: Deploy ▸ Manage deployments ▸ pencil ▸ Version: "New version" ▸ Deploy.
 *
 * OFFLINE MODE: in "This PC + Google Sheets" mode the POS works without internet and later sends its
 * queued changes through the `syncBatch` action. Every change carries a unique opId that is recorded in
 * the SyncLog tab, so a change is never applied twice even if the connection drops mid-sync.
 *
 * PHOTOS: product photos chosen in the POS are saved to a Drive folder "Marvels POS Images" (shared
 * as "anyone with the link") and the link is stored in the Products tab. The first time, Google asks you
 * to allow Drive access. If a photo upload says "authorization required", open this script, pick the
 * function `authorize` in the toolbar, click Run once and allow access.
 *
 * SECURITY: "Anyone" means anyone who knows the long, secret URL can call it. For extra protection
 * set API_KEY below and enter the same key in the POS Settings.
 */

var API_KEY = ''; // optional shared secret, e.g. 'my-store-key-123'
var SPREADSHEET_ID = ''; // leave empty when the script is opened from the sheet (Extensions ▸ Apps Script)
var VERSION = '3.5.3';
var SCHEMA_REVISION = 'pc-component-specs-1';
var MAX_CART_LINES = 150;

// Column schema: [name, type]  n = number, s = text, b = true/false, d = date-time
var SCHEMA = {
  PcComponentSpecs: [['productId','n'],['sku','s'],['slot','s'],['revision','n'],['specs','s']],
  PriceQuotes: [['id','s'],['tokenHash','s'],['status','s'],['createdAt','d'],['expiresAt','d'],['data','s']],
  RestaurantReservations: [['id','s'],['table','s'],['guest','s'],['partySize','n'],['startAt','d'],['endAt','d'],['status','s'],['version','n'],['lastOp','s'],['createdAt','d'],['updatedAt','d']],
  RestaurantOrders: [['id','s'],['table','s'],['status','s'],['version','n'],['lines','s'],['sent','s'],['tickets','s'],['invoiceNo','s'],['lastOp','s'],['createdAt','d'],['updatedAt','d'],['billingContext','s']],
  InvoiceShares: [['tokenHash','s'],['invoiceNo','s'],['kind','s'],['expiresAt','d'],['revoked','b']],
  Products: [['id', 'n'], ['sku', 's'], ['barcode', 's'], ['name', 's'], ['nameTa', 's'], ['category', 's'], ['emoji', 's'], ['unit', 's'],
    ['price', 'n'], ['cost', 'n'], ['taxRate', 'n'], ['stock', 'n'], ['reorderLevel', 'n'], ['isActive', 'b'],
    ['createdAt', 'd'], ['updatedAt', 'd'], ['imageUrl', 's'], ['labelNamePct', 'n'], ['labelSkuPct', 'n'], ['labelPricePct', 'n'], ['hsn', 's'], ['deviceSerial', 's'], ['warrantyMonths', 'n'], ['demoSource', 's']],
  Sales: [['id', 'n'], ['invoiceNo', 's'], ['createdAt', 'd'], ['customerName', 's'], ['customerPhone', 's'], ['customerAddress', 's'],
    ['subtotal', 'n'], ['discount', 'n'], ['tax', 'n'], ['total', 'n'], ['paymentMethod', 's'], ['amountPaid', 'n'],
    ['changeDue', 'n'], ['status', 's'], ['note', 's'], ['voidedAt', 'd'], ['clientRef', 's'], ['gstSupply', 's'], ['deliveryData', 's'], ['splitData', 's']],
  SaleItems: [['id', 'n'], ['saleId', 'n'], ['invoiceNo', 's'], ['productId', 'n'], ['sku', 's'], ['name', 's'],
    ['emoji', 's'], ['unit', 's'], ['price', 'n'], ['cost', 'n'], ['qty', 'n'], ['taxRate', 'n'], ['lineSubtotal', 'n'], ['lineTax', 'n'], ['hsn', 's'], ['deviceSerial', 's'], ['warrantyMonths', 'n']],
  StockBatches: [['id', 's'], ['productId', 'n'], ['expiryDate', 's'], ['receivedAt', 'd'], ['quantity', 'n'], ['receivedQuantity', 'n'], ['unitCost', 'n'], ['mrp', 'n'], ['sourceRef', 's']],
  SaleBatchAllocations: [['id', 's'], ['saleItemId', 'n'], ['batchId', 's'], ['quantity', 'n'], ['returnedQuantity', 'n']],
  StockMovements: [['id', 'n'], ['createdAt', 'd'], ['productId', 'n'], ['sku', 's'], ['name', 's'], ['change', 'n'],
    ['reason', 's'], ['reference', 's']],
  Settings: [['key', 's'], ['value', 's']],
  Staff: [['id', 's'], ['name', 's'], ['username', 's'], ['phone', 's'], ['role', 's'], ['active', 'b'], ['pinSalt', 's'], ['pinHash', 's'], ['pinIterations', 'n'], ['mustChangePin', 'b'], ['createdAt', 'd'], ['updatedAt', 'd'], ['lastLoginAt', 'd'], ['failedAttempts', 'n'], ['lockedUntil', 'd']],
  AuthSessions: [['tokenHash', 's'], ['staffId', 's'], ['createdAt', 'd'], ['expiresAt', 'd'], ['lastSeenAt', 'd'], ['deviceId', 's'], ['revoked', 'b']],
  AuditLog: [['id', 's'], ['at', 'd'], ['actorId', 's'], ['actorName', 's'], ['role', 's'], ['deviceId', 's'], ['action', 's'], ['module', 's'], ['detail', 's'], ['entity', 's'], ['level', 's'], ['prevHash', 's'], ['hash', 's']],
  SyncLog: [['opId', 's'], ['appliedAt', 'd'], ['deviceId', 's'], ['type', 's'], ['ok', 'b'], ['message', 's']],
  LoyaltyAdjustments: [['id','s'],['customerId','s'],['points','n'],['reason','s'],['createdAt','d'],['actorId','s']],
  WhatsAppOutbox: [['id','s'],['phone','s'],['invoiceNo','s'],['orderId','s'],['status','s'],['createdAt','d'],['updatedAt','d'],['detail','s']],
  Customers: [['id', 's'], ['name', 's'], ['phone', 's'], ['email', 's'], ['address', 's'], ['notes', 's'], ['createdAt', 'd'], ['updatedAt', 'd'], ['active', 'b']]
};
var SETTING_KEYS = ['dashboardStyle', 'interfaceTheme', 'industryClothingEnabled', 'industryComputerEnabled', 'pcBuilderEnabled', 'pluginTableService', 'pluginDoorDelivery', 'storeName', 'address', 'phone', 'phoneNumbers', 'language', 'taxId', 'currency', 'taxLabel', 'gstSupplyDefault', 'invoiceTimezone', 'upiId', 'upiIds', 'upiQrUrl', 'receiptCustomerName', 'receiptCustomerPhone', 'brandTagline', 'receiptFooter',
  'themeColor', 'themeMode', 'sidebarTheme', 'productImageMode', 'gstInvoiceTheme', 'productLabelCode', 'labelNamePct', 'labelSkuPct', 'labelPricePct', 'logoUrl', 'brandLogoMode', 'faviconUrl', 'receiptLogoUrl', 'invoiceLogoData', 'receiptLogoData', 'installationId', 'installationStatus', 'installedAt'];

/* ------------------------------------------------------------------ */
/* HTTP entry points                                                   */
/* ------------------------------------------------------------------ */

function doGet(e) {
  if (e && e.parameter && e.parameter.invoiceShare) {
    try { return HtmlService.createHtmlOutput(sharedInvoiceHtml_(e.parameter.invoiceShare)).setTitle('Shared invoice'); }
    catch (err) { return HtmlService.createHtmlOutput('<h2>Invoice link unavailable</h2><p>This link is invalid, expired or revoked.</p>'); }
  }
  return json_({ ok: true, service: 'Marvels POS API', version: VERSION, needsKey: !!API_KEY });
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (req.action==='shopQuoteRequest') {
      try { authBudget_('publicQuoteRequests',30); return json_(Object.assign({ok:true},shopQuoteRequest_(req))); }
      catch(err) { return json_({ok:false,error:String(err.message||err)}); }
    }
    if (req.action==='quoteRead' || req.action==='quoteRespond') {
      try {
        authBudget_('publicQuotes',120);
        if(req.action==='quoteRespond') authBudget_('publicQuoteResponses',30);
        return json_(req.action==='quoteRead' ? {ok:true,quote:quoteRead_(req)} : Object.assign({ok:true},quoteRespond_(req)));
      } catch(err) { return json_({ok:false,error:String(err.message||err)}); }
    }
    if (req.action==='billProvisionProof') {
      try { return json_({ok:true,proof:billProvisionProof_(req)}); }
      catch (_) { return json_({ok:false}); }
    }
    if (['shopCatalog','shopOrder','shopLoginStart','shopLoginVerify','shopAccount','shopLogout','shopInvoice'].indexOf(req.action)>=0) {
      try {
        authBudget_('publicShop',120);
        if (req.action==='shopOrder') authBudget_('publicShopOrders',30);
        var publicResult;
        if (req.action==='shopCatalog') publicResult=shopCatalog_();
        else if (req.action==='shopOrder') publicResult=shopOrder_(req);
        else if (req.action==='shopLoginStart') publicResult=shopLoginStart_(req);
        else if (req.action==='shopLoginVerify') publicResult=shopLoginVerify_(req);
        else if (req.action==='shopAccount') publicResult=shopAccount_(req);
        else if (req.action==='shopInvoice') publicResult=shopInvoice_(req);
        else publicResult=shopLogout_(req);
        return json_(Object.assign({ok:true},publicResult));
      } catch (err) { return json_({ok:false,error:String(err.message || err)}); }
    }
    if (req.action==='gatewayInvoice') {
      try { return json_({ok:true,html:gatewayInvoice_(req)}); }
      catch (_) { return json_({ok:false}); }
    }
    if (API_KEY && req.key !== API_KEY) throw new Error('Invalid access key');
    if (typeof req.action !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIONS, req.action)) throw new Error('Unknown action');
    var handler = ACTIONS[req.action];
    if (!handler) throw new Error('Unknown action: ' + req.action);
    var actor = requireActionAuth_(req);
    // Only the server may attach the authenticated identity used for response scoping.
    req._actor = actor;
    out = handler(req);
    // Installation has already committed. A temporary gateway outage must not
    // strand the store; sharing retries registration after staff authentication.
    if (req.action==='initialize') {
      try { ensureBillConfig_(); out.gatewayReady=true; }
      catch (_) { out.gatewayReady=false; }
    }
    if (actor && actor.role === 'cashier') {
      // A checkout response (including a clientRef retry) must not expose purchase costs.
      ['items','products','saleItems'].forEach(function (field) {
        if (Array.isArray(out[field])) out[field].forEach(function (row) { if ('cost' in row) row.cost = 0; });
      });
      delete out.spreadsheetUrl; delete out.spreadsheetName;
    }
    if (actor) out.actor = { id: actor.id, name: actor.name, username: actor.username, role: actor.role };
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

var ACTIONS = {
  pcSpecsRead: function(r) { ensureAll_(); return pcSpecsRead_(r); },
  pcSpecsSave: function(r) { authRequireRole_(r,'admin'); return withLock_(function(){ensureAll_(); return pcSpecsSave_(r);}); },
  ping: ping_,
  bootstrap: bootstrap_,
  authChallenge: authChallenge_,
  authLogin: function(r){return withLock_(function(){return authLogin_(r);});},
  authLogout: authLogout_,
  authSyncStaff: function (r) { return withLock_(function () { return authSyncStaff_(r); }); },
  authStatus: authStatus_,
  authDirectory: authDirectory_,
  installationStatus: installationStatus_,
  initialize: initializeInstallation_,
  billGatewayManage: billGatewayManage_,
  quoteManage: quoteManage_,
  extensionStatus: extensionStatus_,
  extensionManage: extensionManage_,
  auditAppend: auditAppend_,
  saveProduct: function (r) { return withLock_(function () { return saveProduct_(r); }); },
  archiveDemoProducts: function(r){return withLock_(function(){return archiveDemoProducts_(r);});},
  updateProductTax: function(r){authRequireRole_(r,'manager');return withLock_(function(){return updateProductTax_(r);});},
  deleteProduct: function (r) { return withLock_(function () { return deleteProduct_(r); }); },
  adjustStock: function (r) { return withLock_(function () { return adjustStock_(r); }); },
  importProducts: function (r) { if((r.products||[]).some(function(p){return !!p.demoSource;})) authRequireRole_(r,'admin'); return withLock_(function () { return importProducts_(r); }); },
  checkout: function (r) { return withLock_(function () { return checkout_(r); }); },
  restaurantManage: function(r) { return withLock_(function(){ ensureAll_(); return restaurantManage_(r); }); },
  shopManage: shopManage_,
  loyaltyManage: loyaltyManage_,
  whatsappManage: whatsappManage_,
  updateDelivery: function(r) { return withLock_(function(){return updateDelivery_(r);}); },
  voidSale: function (r) { return withLock_(function () { return voidSale_(r); }); },
  getSale: getSale_,
  createInvoiceShare: function(r){ requireBillConfig_(); return withLock_(function(){return createInvoiceShare_(r);}); },
  revokeInvoiceShares: function(r){ return withLock_(function(){return revokeInvoiceShares_(r);}); },
  saveCustomer: function (r) { return withLock_(function () { return saveCustomer_(r); }); },
  saveSettings: function (r) { return withLock_(function () { return saveSettings_(r); }); },
  syncBatch: function (r) { return withLock_(function () { return syncBatch_(r); }); },
  importBulk: function (r) { return withLock_(function () { return importBulk_(r); }); },
  uploadImage: uploadImage_,
  backupStatus: backupStatus_,
  backupSetup: backupSetup_,
  backupNow: backupNow_,
  backupVerify: backupVerify_,
  backupRestore: backupRestore_,
  procurementBootstrap: procurementBootstrap_,
  procurementSync: function (r) { return withLock_(function () { return procurementSync_(r); }); }
};

/* ------------------------------------------------------------------ */
/* Staff authentication and server-side authorization                  */
/* ------------------------------------------------------------------ */
var AUTH_SESSION_MS = 12 * 60 * 60 * 1000;
// Keep an authenticated POS counter usable through normal quiet periods. The absolute
// session lifetime remains 12 hours; background sync requests refresh lastSeenAt.
var AUTH_IDLE_MS = 12 * 60 * 60 * 1000;
var AUTH_MAX_FAILED = 5;
var AUTH_LOCK_MS = 15 * 60 * 1000;

function authNow_() { return new Date(); }
function authHex_(bytes) {
  return bytes.map(function (b) { var n = b < 0 ? b + 256 : b; return ('0' + n.toString(16)).slice(-2); }).join('');
}
function authSha_(value) { return authHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8)); }
function authSetupCode_() {
  var props = PropertiesService.getScriptProperties();
  var code = props.getProperty('AUTH_SETUP_CODE');
  if (!code || !(Number(props.getProperty('AUTH_SETUP_UNTIL'))>Date.now())) {
    code=Utilities.getUuid().replace(/-/g,'').slice(0,20).toUpperCase();
    props.setProperty('AUTH_SETUP_CODE',code);
    props.setProperty('AUTH_SETUP_UNTIL',String(Date.now()+15*60*1000));
  }
  return code;
}
function validSetupCode_(code){
  if(code)authBudget_('setup',20);
  var props=PropertiesService.getScriptProperties();
  return !!code && code===props.getProperty('AUTH_SETUP_CODE') && Number(props.getProperty('AUTH_SETUP_UNTIL'))>Date.now();
}
function consumeSetupCode_(){
  var props=PropertiesService.getScriptProperties();
  props.deleteProperty('AUTH_SETUP_CODE');props.deleteProperty('AUTH_SETUP_UNTIL');
}

function installationStatus_() {
  var settings = settingsMap_();
  var rows = staffRows_();
  var installed = String(settings.installationStatus || '').toLowerCase() === 'installed' || rows.length > 0;
  return {
    installed: installed,
    installationId: settings.installationId || '',
    installedAt: settings.installedAt || '',
    storeName: settings.storeName || '',
    language: settings.language || 'en',
    mode: settings.databaseMode || ''
  };
}

function initializeInstallation_(req) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var existingSettings = settingsMap_();
    var rows = staffRows_();
    if (String(existingSettings.installationStatus || '').toLowerCase() === 'installed' || rows.length) {
      throw new Error('This POS backend is already installed. Use the existing staff login.');
    }
    var installation = req.installation || {}, admin = req.admin || {}, input = req.settings || {};
    if (!installation.id || !admin.id || !admin.name || !admin.username || !admin.pinSalt || !admin.pinHash) throw new Error('Installation details are incomplete.');
    if (!validSetupCode_(String(req.setupCode || ''))) throw new Error('Invalid one-time setup code. Generate it with getAuthSetupCode() in the Apps Script editor.');
    if (!['admin'].includes(String(admin.role || ''))) throw new Error('The first account must be a Super Admin.');
    var username = str_(admin.username, 60).toLowerCase();
    if (!/^[a-z0-9._-]{3,60}$/.test(username)) throw new Error('Use 3–60 letters, numbers, dots, underscores or hyphens for the Super Admin username.');
    var now = authNow_().toISOString();
    var staff = {
      id: String(admin.id), name: str_(admin.name, 80), username: username, phone: str_(admin.phone, 30),
      role: 'admin', active: true, pinSalt: str_(admin.pinSalt, 200), pinHash: str_(admin.pinHash, 200),
      pinIterations: Number(admin.pinIterations) || 120000, mustChangePin: false, createdAt: now, updatedAt: now,
      lastLoginAt: null, failedAttempts: 0, lockedUntil: null
    };
    appendRows_('Staff', [staff]);
    var merged = Object.assign({}, input, {
      installationId: String(installation.id),
      installationStatus: 'installed',
      installedAt: now,
      databaseMode: str_(installation.mode, 30)
    });
    var existing = {}; readTable_('Settings').forEach(function (r) { existing[r.key] = r._row; });
    var list = [];
    SETTING_KEYS.forEach(function (k) {
      if (typeof merged[k] !== 'string') return;
      var v = settingValue_(k,merged[k]);
      if (existing[k]) writeRow_('Settings', existing[k], { key: k, value: v });
      else list.push({ key: k, value: v });
    });
    appendRows_('Settings', list);
    PropertiesService.getScriptProperties().setProperty('AUTH_ENFORCED', 'true');
    consumeSetupCode_();
    return { installed: true, installationId: installation.id, installedAt: now, staff: { id: staff.id, name: staff.name, username: staff.username, role: staff.role } };
  } finally {
    lock.releaseLock();
  }
}
// Run once in the Apps Script editor during production setup. The returned code is the one-time
// bootstrap secret used by the POS Staff page to provision the existing local staff accounts.
function getAuthSetupCode() {
  var code = authSetupCode_();
  console.log('AUTH SETUP CODE: ' + code);
  return code;
}

// Authentication must not run the full schema/migration sweep. The POS is offline-first,
// so a slow or busy non-auth sheet must never block the operator from signing in.
function staffRows_() { return readTable_('Staff'); }
function authSession_(token) {
  if (!token) return null;
  var hash = authSha_(token), rows = readTable_('AuthSessions'), now = Date.now(), found = null;
  rows.forEach(function (r) {
    if (r.tokenHash === hash && !r.revoked) {
      var exp = new Date(r.expiresAt || 0).getTime(), idle = new Date(r.lastSeenAt || r.createdAt || 0).getTime();
      if (exp > now && now - idle < AUTH_IDLE_MS) found = r;
    }
  });
  if (!found) return null;
  if (found.deviceId && PropertiesService.getScriptProperties().getProperty(authDeviceKey_(found.deviceId)) === 'true') return null;
  var users = staffRows_(), user = users.find(function (u) { return u.id === found.staffId && u.active; });
  if (!user) return null;
  // Touch only this cell so a concurrent logout or revocation cannot be overwritten.
  sheet_('AuthSessions').getRange(found._row, colIndex_('AuthSessions', 'lastSeenAt')).setValue(authNow_().toISOString());
  return user;
}

function authRequireRole_(req, minRole) {
  var roleRank = { cashier: 1, manager: 2, admin: 3 };
  var user = authSession_(String(req.authToken || ''));
  if (!user) throw new Error('Authentication required or session expired. Sign in again.');
  if ((roleRank[user.role] || 0) < (roleRank[minRole] || 99)) throw new Error('This action requires ' + minRole + ' access.');
  return user;
}

function requireActionAuth_(req) {
  // No unprovisioned or legacy backend can grant anonymous access to business data.
  var action = String(req.action || '');
  var roles = {
    pcSpecsRead: 'cashier', pcSpecsSave: 'admin',
    bootstrap: 'cashier', getSale: 'cashier', procurementBootstrap: 'manager', restaurantManage: 'cashier',
    billGatewayManage: 'admin', updateProductTax: 'manager', createInvoiceShare: 'cashier', revokeInvoiceShares: 'cashier',
    quoteManage: 'cashier', archiveDemoProducts: 'admin', saveProduct: 'manager', deleteProduct: 'manager', adjustStock: 'manager', importProducts: 'manager',
    loyaltyManage: 'manager', whatsappManage: 'admin', shopManage: 'admin', updateDelivery: 'cashier', checkout: 'cashier', voidSale: 'manager', saveSettings: 'admin', importBulk: 'manager',
    uploadImage: 'manager', saveCustomer: 'cashier', backupStatus: 'admin', backupSetup: 'admin',
    backupNow: 'admin', backupVerify: 'admin', backupRestore: 'admin', procurementSync: 'manager',
    returnsBootstrap: 'cashier', returnsCreate: 'cashier', returnsSync: 'cashier',
    extensionStatus: 'cashier', extensionManage: 'admin'
  };
  // Handlers for provisioning, recovery and the directory verify their own credentials.
  if (['ping','installationStatus','initialize','authChallenge','authLogin','authStatus','authLogout','authSyncStaff','authDirectory'].indexOf(action)>=0) return null;
  if (action === 'importBulk' && req.settings) return authRequireRole_(req,'admin');
  if (action === 'auditAppend') return authRequireRole_(req, 'cashier');
  if (action === 'authDevices' || action === 'authRevokeDevice') return authRequireRole_(req, 'admin');
  if (action === 'syncBatch') {
    var ops = Array.isArray(req.ops) ? req.ops : [];
    var minRole='cashier';
    ops.forEach(function(op){
      var type=String(op && op.type || '');
      if (type==='settings' || (type==='import' && (op.payload&&op.payload.products||[]).some(function(p){return !!p.demoSource;}))) minRole='admin';
      else if (minRole==='cashier' && ['sale','customer.save','audit','delivery.status'].indexOf(type)<0) minRole='manager';
    });
    return authRequireRole_(req,minRole);
  }
  if (Object.prototype.hasOwnProperty.call(roles,action)) return authRequireRole_(req, roles[action]);
  throw new Error('Action has no authorization policy.');
}

// Best effort per-minute throttling in addition to account lockout.
function authBudget_(scope,limit){
  var cache=CacheService.getScriptCache(), key='rate:'+scope+':'+Math.floor(Date.now()/60000);
  var count=Number(cache.get(key)||0);
  if(count>=limit)throw new Error('Please wait a minute before retrying.');
  cache.put(key,String(count+1),65);
}
function authChallenge_(req) {
  authBudget_('challenges',120);
  authBudget_('user:'+authSha_(str_(req.username,60).toLowerCase()),20);
  var username = str_(req.username, 60).toLowerCase();
  var user = staffRows_().find(function (u) { return u.username.toLowerCase() === username; });
  if (!user || !user.active) throw new Error('Invalid username or PIN.');
  if (user.lockedUntil) {
    var lockUntil = new Date(user.lockedUntil).getTime();
    if (lockUntil > Date.now()) {
      var remainingMinutes = Math.max(1, Math.ceil((lockUntil - Date.now()) / 60000));
      throw new Error('This account is temporarily locked. Try again in ' + remainingMinutes + ' minute' + (remainingMinutes === 1 ? '' : 's') + '.');
    }
    // Clear expired lock state only during the serialized login attempt.
  }
  var nonce = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('login:'+authSha_(nonce),String(user.id),180);
  return { staffId: user.id, username: user.username, name: user.name, role: user.role, pinSalt: user.pinSalt, pinIterations: Number(user.pinIterations) || 120000, nonce: nonce };
}

function authDeviceKey_(deviceId) { return 'AUTH_REVOKED_DEVICE_' + authSha_(str_(deviceId, 120)); }

function authDevices_() {
  var rows = readTable_('AuthSessions'), users = staffRows_(), byId = {};
  users.forEach(function (u) { byId[u.id] = u; });
  var seen = {};
  rows.forEach(function (r) {
    if (!r.deviceId || seen[r.deviceId]) return;
    seen[r.deviceId] = { deviceId: r.deviceId, staffId: r.staffId, staffName: byId[r.staffId] ? byId[r.staffId].name : '', lastSeenAt: r.lastSeenAt, revoked: !!r.revoked || PropertiesService.getScriptProperties().getProperty(authDeviceKey_(r.deviceId)) === 'true' };
  });
  return { devices: Object.keys(seen).map(function (k) { return seen[k]; }) };
}

function authRevokeDevice_(req) {
  var deviceId = str_(req.deviceId, 120);
  if (!deviceId) throw new Error('Device ID is required.');
  PropertiesService.getScriptProperties().setProperty(authDeviceKey_(deviceId), 'true');
  readTable_('AuthSessions').forEach(function (r) {
    if (r.deviceId === deviceId && !r.revoked) sheet_('AuthSessions').getRange(r._row, colIndex_('AuthSessions', 'revoked')).setValue(true);
  });
  return { deviceId: deviceId, revoked: true };
}

function authLogin_(req) {
  var rows = staffRows_(), username = str_(req.username, 60).toLowerCase();
  var user = rows.find(function (u) { return u.username.toLowerCase() === username; });
  if (!user || !user.active) throw new Error('Invalid username or PIN.');
  if (PropertiesService.getScriptProperties().getProperty(authDeviceKey_(str_(req.deviceId, 120))) === 'true') throw new Error('This device has been revoked. Contact an administrator.');
  if (user.lockedUntil) {
    var lockUntil = new Date(user.lockedUntil).getTime();
    if (lockUntil > Date.now()) {
      var remainingMinutes = Math.max(1, Math.ceil((lockUntil - Date.now()) / 60000));
      throw new Error('This account is temporarily locked. Try again in ' + remainingMinutes + ' minute' + (remainingMinutes === 1 ? '' : 's') + '.');
    }
    user.failedAttempts = 0;
    user.lockedUntil = null;
    writeRow_('Staff', user._row, user);
  }
  var cache=CacheService.getScriptCache(), key='login:'+authSha_(req.nonce||'');
  if (!req.nonce || cache.get(key)!==String(user.id)) throw new Error('Sign-in challenge expired. Please sign in again.');
  cache.remove(key);
  var expected = authSha_(String(user.pinHash) + ':' + String(req.nonce || ''));
  if (!req.response || expected !== String(req.response)) {
    user.failedAttempts = Number(user.failedAttempts) + 1;
    if (user.failedAttempts >= AUTH_MAX_FAILED) { user.lockedUntil = new Date(Date.now() + AUTH_LOCK_MS).toISOString(); user.failedAttempts = 0; }
    writeRow_('Staff', user._row, user);
    throw new Error('Invalid username or PIN.');
  }
  user.failedAttempts = 0; user.lockedUntil = null; user.lastLoginAt = authNow_().toISOString(); user.updatedAt = authNow_().toISOString();
  writeRow_('Staff', user._row, user);
  var token = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
  var session = { tokenHash: authSha_(token), staffId: user.id, createdAt: authNow_().toISOString(), expiresAt: new Date(Date.now() + AUTH_SESSION_MS).toISOString(), lastSeenAt: authNow_().toISOString(), deviceId: str_(req.deviceId, 120), revoked: false };
  appendRows_('AuthSessions', [session]);
  return { token: token, expiresAt: session.expiresAt, staff: { id: user.id, name: user.name, username: user.username, role: user.role, mustChangePin: !!user.mustChangePin } };
}

function authLogout_(req) {
  var tokenHash = authSha_(String(req.authToken || '')), rows = readTable_('AuthSessions');
  rows.forEach(function (r) { if (r.tokenHash === tokenHash) sheet_('AuthSessions').getRange(r._row, colIndex_('AuthSessions', 'revoked')).setValue(true); });
  return { loggedOut: true };
}

function authSyncStaff_(req) {
  var rows = staffRows_(), incoming = Array.isArray(req.users) ? req.users.slice(0, 100) : [];
  if (!incoming.length) throw new Error('No staff accounts supplied.');
  var setupCode = String(req.setupCode || '').trim();
  var setupCodeValid = validSetupCode_(setupCode);
  // Explicit recovery credential: allow a valid setup code to reconcile the
  // server Staff sheet even when it already contains stale staff records.
  if (!rows.length) {
    if (!setupCodeValid) throw new Error('Server authentication is not initialized. Enter the one-time setup code generated by getAuthSetupCode().');
  } else if (!setupCodeValid) {
    authRequireRole_(req, 'admin');
  }
  var byId = {}, byUser = {}, byRow = {}, updates = {}, newRows = [];
  rows.forEach(function (r) { byId[r.id] = r; byUser[r.username.toLowerCase()] = r; byRow[r._row] = r; });
  // A setup-code recovery may encounter a locally provisioned ID for an
  // existing username. Keep the server identity and permissions when updating
  // its verifier. Ordinary authenticated edits still reject duplicate names.
  if (setupCodeValid) incoming = incoming.map(function (u) {
    var username = String(u.username || '').trim().toLowerCase();
    var existing = byUser[username];
    if (!existing || existing.id === String(u.id || '')) return u;
    if (byId[String(u.id || '')]) throw new Error('Staff ID belongs to another account.');
    return Object.assign({}, u, { id: existing.id, username: existing.username,
      name: existing.name, phone: existing.phone, role: existing.role, active: existing.active });
  });
  // Validate every proposed username before writing any rows. Permission to
  // change a staff identity is checked by authRequireRole_(req, 'admin').
  var seen = {};
  incoming.forEach(function (u) {
    var id = String(u.id || ''), username = String(u.username || '').trim().toLowerCase();
    if (!id || !/^[a-z0-9._-]{2,60}$/.test(username)) throw new Error('Invalid staff username.');
    if (seen[username] && seen[username] !== id) throw new Error('Duplicate username in staff update.');
    seen[username] = id;
    if (byUser[username] && byUser[username].id !== id) throw new Error('Username is already assigned to another staff account.');
  });
  var now = authNow_().toISOString();
  incoming.forEach(function (u) {
    if (!u.id || !u.username) throw new Error('Each staff account must include an ID and username.');
    var existing = byId[u.id] || byUser[String(u.username).toLowerCase()];
    var hasVerifier = !!u.pinHash && !!u.pinSalt;
    if ((!existing && !hasVerifier) || (!!u.pinHash !== !!u.pinSalt)) throw new Error('Each new staff account must include its salted PIN verifier.');
    if (existing && existing.id !== String(u.id)) throw new Error('Username is already assigned to another staff account.');
    var data = {
      id: String(u.id), name: str_(u.name, 80), username: str_(u.username, 60).toLowerCase(), phone: str_(u.phone, 30),
      role: ['admin','manager','cashier'].indexOf(u.role) >= 0 ? u.role : 'cashier', active: u.active !== false,
      pinSalt: hasVerifier ? str_(u.pinSalt, 200) : existing.pinSalt,
      pinHash: hasVerifier ? str_(u.pinHash, 200) : existing.pinHash,
      pinIterations: hasVerifier ? (Number(u.pinIterations) || 120000) : existing.pinIterations,
      mustChangePin: hasVerifier ? !!u.mustChangePin : !!existing.mustChangePin, createdAt: existing ? existing.createdAt : now, updatedAt: now,
      lastLoginAt: existing ? existing.lastLoginAt : null,
      failedAttempts: setupCodeValid ? 0 : (existing ? Number(existing.failedAttempts) || 0 : 0),
      lockedUntil: setupCodeValid ? null : (existing ? existing.lockedUntil : null)
    };
    if (existing && existing.id !== data.id) throw new Error('Username is already assigned to another staff account.');
    if (existing) updates[existing._row] = data; else newRows.push(data);
  });

  // Batch existing-row updates into one SpreadsheetApp call. Staff changes happen
  // frequently enough that one write per user makes Apps Script web requests unnecessarily slow.
  var updateRows = Object.keys(updates).map(Number).sort(function (a, b) { return a - b; });
  if (updateRows.length) {
    var minRow = updateRows[0], maxRow = updateRows[updateRows.length - 1], matrix = [];
    for (var rowNo = minRow; rowNo <= maxRow; rowNo++) {
      matrix.push(objToRow_('Staff', updates[rowNo] || byRow[rowNo]));
    }
    sheet_('Staff').getRange(minRow, 1, matrix.length, SCHEMA.Staff.length).setValues(matrix);
  }
  appendRows_('Staff', newRows);

  PropertiesService.getScriptProperties().setProperty('AUTH_ENFORCED', 'true');
  if (setupCodeValid) consumeSetupCode_();
  return { count: incoming.length, staff: incoming.map(function (u) {
    return { id: String(u.id), name: str_(u.name, 80), username: str_(u.username, 60).toLowerCase(),
      role: ['admin','manager','cashier'].indexOf(u.role) >= 0 ? u.role : 'cashier',
      active: u.active !== false, mustChangePin: !!u.mustChangePin };
  }) };
}

// Staff switching requires an authenticated directory, never a credential export.
function authDirectory_(req) {
  var caller = authRequireRole_(req, 'cashier');
  var admin = caller.role === 'admin';
  return { staff: staffRows_().filter(function (u) { return admin || u.active; }).map(function (u) {
    return { id: u.id, name: u.name, username: u.username, role: u.role, active: u.active,
      phone: admin ? u.phone : '', createdAt: u.createdAt, updatedAt: u.updatedAt,
      lastLoginAt: u.lastLoginAt, mustChangePin: !!u.mustChangePin };
  }) };
}

function authStatus_() {
  var rows = staffRows_();
  return { initialized: rows.length > 0, staffCount: rows.length, setupRequired: rows.length === 0 };
}


// Serialise writes so two counters can never sell the same last item.
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Sheet helpers                                                       */
/* ------------------------------------------------------------------ */

function ss_() {
  return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}
function tz_() { return ss_().getSpreadsheetTimeZone() || 'UTC'; }
function businessTz_() {
  var zone=settingsMap_().invoiceTimezone||'Asia/Kolkata';
  try{Utilities.formatDate(new Date(),zone,'yyyy-MM-dd');return zone;}catch(err){return 'Asia/Kolkata';}
}

function ensureAll_() {
  var ss = ss_();
  var props = PropertiesService.getScriptProperties();
  var migrationKey = 'SCHEMA_MIGRATION_VERSION';
  var needsMigration = props.getProperty(migrationKey) !== SCHEMA_REVISION;
  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      setupSheet_(ss, name);
    } else if (needsMigration) {
      ensureHeaders_(sh, name);
    }
  });
  if (needsMigration) props.setProperty(migrationKey, SCHEMA_REVISION);
  var def = ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
}

function setupSheet_(ss, name) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var cols = SCHEMA[name];
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length)
      .setValues([cols.map(function (c) { return c[0]; })])
      .setFontWeight('bold').setBackground('#0f9d58').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    var rows = Math.max(sh.getMaxRows() - 1, 1);
    cols.forEach(function (c, i) {
      var rng = sh.getRange(2, i + 1, rows, 1);
      if (c[1] === 's') rng.setNumberFormat('@'); // keep SKUs / barcodes / phones as text
      else if (c[1] === 'd') rng.setNumberFormat('yyyy-mm-dd hh:mm:ss');
    });
  }
  return sh;
}

// Schema upgrades align known columns by header name and the declared order; unknown legacy columns are preserved at the end.
function ensureHeaders_(sh, name) {
  var cols = SCHEMA[name];
  var schemaNames = cols.map(function (c) { return c[0]; });
  var lastCol = Math.max(sh.getLastColumn(), schemaNames.length, 1);
  var lastRow = sh.getLastRow();
  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v == null ? '' : v).trim(); });

  // New sheets: create the exact schema in the correct order.
  var hasAnyHeader = headers.some(function (h) { return !!h; });
  if (!hasAnyHeader) {
    sh.getRange(1, 1, 1, schemaNames.length)
      .setValues([schemaNames])
      .setFontWeight('bold').setBackground('#0f9d58').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    formatSchemaColumns_(sh, cols);
    return;
  }

  // Legacy sheets can have new columns inserted in the middle of the schema.
  // Never trust column position: rebuild known columns by their header names and
  // keep any unknown legacy columns at the end so no user data is discarded.
  var positions = {};
  headers.forEach(function (h, i) {
    if (h && positions[h] === undefined) positions[h] = i;
  });
  var ordered = schemaNames.slice();
  headers.forEach(function (h) {
    if (h && ordered.indexOf(h) < 0) ordered.push(h);
  });
  var needsReorder = ordered.length !== headers.filter(function (h) { return !!h; }).length;
  for (var i = 0; i < schemaNames.length; i++) {
    if (headers[i] !== schemaNames[i]) { needsReorder = true; break; }
  }

  if (needsReorder) {
    var rows = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
    var matrix = [ordered].concat(rows.map(function (row) {
      return ordered.map(function (name) {
        var idx = positions[name];
        return idx === undefined ? '' : row[idx];
      });
    }));
    sh.clearContents();
    // Format identifiers before rewriting data; do not coerce leading zeros.
    formatSchemaColumns_(sh, cols);
    sh.getRange(1, 1, matrix.length, ordered.length).setValues(matrix);
    sh.getRange(1, 1, 1, ordered.length)
      .setFontWeight('bold').setBackground('#0f9d58').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  } else {
    sh.getRange(1, 1, 1, schemaNames.length)
      .setFontWeight('bold').setBackground('#0f9d58').setFontColor('#ffffff');
    formatSchemaColumns_(sh, cols);
  }
}

function formatSchemaColumns_(sh, cols) {
  var rows = Math.max(sh.getMaxRows() - 1, 1);
  cols.forEach(function (c, i) {
    var rng = sh.getRange(2, i + 1, rows, 1);
    if (c[1] === 's') rng.setNumberFormat('@');
    else if (c[1] === 'd') rng.setNumberFormat('yyyy-mm-dd hh:mm:ss');
  });
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  return sh || setupSheet_(ss_(), name);
}

function fromCell_(v, type) {
  if (type === 'n') { var n = Number(v); return isFinite(n) ? n : 0; }
  if (type === 'b') return v === true || String(v).toLowerCase() === 'true';
  if (type === 'd') {
    if (v instanceof Date) return v.toISOString();
    if (!v) return null;
    var d = new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  return v === null || v === undefined ? '' : String(v);
}

function toCell_(v, type) {
  if (type === 'n') return Number(v) || 0;
  if (type === 'b') return !!v;
  if (type === 'd') return v ? new Date(v) : '';
  return v === null || v === undefined ? '' : String(v);
}

function rowToObj_(cols, row, rowNo) {
  var o = { _row: rowNo };
  for (var j = 0; j < cols.length; j++) o[cols[j][0]] = fromCell_(row[j], cols[j][1]);
  return o;
}

function objToRow_(name, obj) {
  return SCHEMA[name].map(function (c) { return toCell_(obj[c[0]], c[1]); });
}

function readTable_(name) {
  var sh = sheet_(name);
  var cols = SCHEMA[name];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, cols.length).getValues();
  var hasId = cols[0][0] === 'id';
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var o = rowToObj_(cols, values[i], i + 2);
    if (!hasId || (cols[0][1] === 'n' ? o.id > 0 : !!o.id)) out.push(o);
  }
  return out;
}

function readRow_(name, rowNo) {
  var cols = SCHEMA[name];
  var vals = sheet_(name).getRange(rowNo, 1, 1, cols.length).getValues();
  return rowToObj_(cols, vals[0], rowNo);
}

function colIndex_(name, colName) {
  var cols = SCHEMA[name];
  for (var i = 0; i < cols.length; i++) if (cols[i][0] === colName) return i + 1;
  throw new Error('No column ' + colName);
}

// Row numbers whose column equals `value` (reads a single column only).
function findRows_(name, colName, value) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2 || value === '' || value === null || value === undefined) return [];
  var vals = sh.getRange(2, colIndex_(name, colName), last - 1, 1).getValues();
  var rows = [];
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(value)) rows.push(i + 2);
  return rows;
}

function lastId_(name) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var vals = sh.getRange(2, 1, last - 1, 1).getValues();
  var max = 0;
  for (var i = 0; i < vals.length; i++) { var n = Number(vals[i][0]); if (n > max) max = n; }
  return max;
}

function appendRows_(name, objs) {
  if (!objs.length) return;
  var sh = sheet_(name);
  var cols = SCHEMA[name].length;
  var start = Math.max(sh.getLastRow(), 1) + 1;
  var need = start + objs.length - 1;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows() + 200);
  sh.getRange(start, 1, objs.length, cols).setValues(objs.map(function (o) { return objToRow_(name, o); }));
}

function writeRow_(name, rowNo, obj) {
  sheet_(name).getRange(rowNo, 1, 1, SCHEMA[name].length).setValues([objToRow_(name, obj)]);
}

/* ------------------------------------------------------------------ */
/* Shared logic (mirrors public/pos/js/data/logic.js)                  */
/* ------------------------------------------------------------------ */

function r2_(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
function r3_(n) { return Math.round((n + Number.EPSILON) * 1000) / 1000; }
function pad_(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
function str_(v, max) { return typeof v === 'string' ? v.trim().substring(0, max || 120) : ''; }
function numOr_(v, fb) {
  if (v === '' || v === null || v === undefined) return fb;
  var n = Number(v);
  return isFinite(n) ? n : NaN;
}

function calcTotals_(lines, dType, dValue) {
  var priced = lines.map(function (l) {
    return { price: l.price, qty: l.qty, taxRate: l.taxRate, lineSubtotal: r2_(l.price * l.qty) };
  });
  var subtotal = r2_(priced.reduce(function (s, l) { return s + l.lineSubtotal; }, 0));
  var discount = 0;
  var v = Number(dValue) || 0;
  if (dType === 'percent') discount = r2_(subtotal * Math.min(Math.max(v, 0), 100) / 100);
  else if (dType === 'amount') discount = Math.min(r2_(Math.max(v, 0)), subtotal);
  var ratio = subtotal > 0 ? discount / subtotal : 0;
  priced.forEach(function (l) { l.lineTax = r2_(l.lineSubtotal * (1 - ratio) * (l.taxRate / 100)); });
  var tax = r2_(priced.reduce(function (s, l) { return s + l.lineTax; }, 0));
  return { lines: priced, subtotal: subtotal, discount: discount, tax: tax, total: r2_(subtotal - discount + tax) };
}

function labelPct_(v) { var n = Number(v); return [75,80,90,100,110,120,125].indexOf(n) >= 0 ? n : 0; }

function parseProduct_(b) {
  b = b || {};
  var name = str_(b.name, 120);
  if (!name) throw new Error('Product name is required');
  var price = numOr_(b.price, 0), cost = numOr_(b.cost, 0), taxRate = numOr_(b.taxRate, 0);
  var stock = numOr_(b.stock, 0), reorder = numOr_(b.reorderLevel, 10);
  [price, cost, taxRate, stock, reorder].forEach(function (n) {
    if (isNaN(n)) throw new Error('Price, cost, tax, stock and reorder level must be valid numbers');
  });
  if (price < 0 || cost < 0 || stock < 0 || reorder < 0) throw new Error('Numbers cannot be negative');
  if (taxRate < 0 || taxRate > 100) throw new Error('Tax rate must be between 0 and 100');
  var hsn = String(b.hsn == null ? '' : b.hsn).trim();
  if (hsn && !/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn)) throw new Error('HSN must contain 4, 6 or 8 digits');
  var sku = str_(b.sku, 40).toUpperCase();
  if (b.deviceSerial && str_(b.deviceSerial, 40).toUpperCase() !== sku) throw new Error('Device serial must match its SKU.');
  if (!sku) sku = 'P-' + new Date().getTime().toString(36).toUpperCase();
  return {
    sku: sku,
    demoSource: demoSource_(b.demoSource),
    barcode: str_(b.barcode, 40),
    name: name,
    category: str_(b.category, 60) || 'General',
    emoji: str_(b.emoji, 8) || '🛒',
    unit: (str_(b.unit, 12) || 'pc').toLowerCase(),
    price: r2_(price), cost: r2_(cost), taxRate: r2_(taxRate), hsn: hsn,
    stock: r3_(stock), reorderLevel: r3_(reorder),
    isActive: b.isActive === undefined ? true : !!b.isActive,
    imageUrl: safeImageUrl_(b.imageUrl),
    nameTa: str_(b.nameTa, 120),
    deviceSerial: str_(b.deviceSerial, 40), warrantyMonths: warrantyMonths_(b.warrantyMonths),
    labelNamePct: labelPct_(b.labelNamePct), labelSkuPct: labelPct_(b.labelSkuPct), labelPricePct: labelPct_(b.labelPricePct)
  };
}

function demoSource_(v) {
  var s=String(v||'');
  return /^catalog-v1:(grocery|oil|cosmetics|clothing|drone|computer|wholesale|refurbished|restaurant)$/.test(s)?s:'';
}
function warrantyMonths_(v) {
  var n = Number(v || 0);
  if (Math.floor(n) !== n || n < 0 || n > 120) throw new Error('Warranty must be 0–120 months.');
  return n;
}
function safeImageUrl_(v) {
  var s = typeof v === 'string' ? v.trim() : '';
  if (!s) return '';
  if (s.length <= 50000 && /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+\/=]+$/i.test(s)) return s;
  if (s.length <= 2000 && /^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return '';
}

/* ------------------------------------------------------------------ */
/* Public shapes                                                       */
/* ------------------------------------------------------------------ */

function pubProduct_(p) {
  return {
    id: p.id, sku: p.sku, barcode: p.barcode || null, name: p.name, category: p.category, emoji: p.emoji,
    unit: p.unit, price: p.price, cost: p.cost, taxRate: p.taxRate, hsn: p.hsn || '', stock: p.stock, reorderLevel: p.reorderLevel,
    isActive: p.isActive, createdAt: p.createdAt, updatedAt: p.updatedAt, imageUrl: p.imageUrl || '', nameTa: p.nameTa || '',
    demoSource: p.demoSource || '', deviceSerial: p.deviceSerial || '', warrantyMonths: p.warrantyMonths || 0,
    labelNamePct: p.labelNamePct || 0, labelSkuPct: p.labelSkuPct || 0, labelPricePct: p.labelPricePct || 0
  };
}
function gstSupply_(v) { return v === 'intra' || v === 'inter' ? v : ''; }
function pubSale_(s) {
  return {
    split: s.paymentMethod==='split' ? splitStored_(s.splitData,s.total) : null, delivery: deliveryRead_(s.deliveryData), id: s.id, invoiceNo: s.invoiceNo, customerName: s.customerName || null, customerPhone: s.customerPhone || null, customerAddress: s.customerAddress || null, gstSupply: gstSupply_(s.gstSupply),
    subtotal: s.subtotal, discount: s.discount, tax: s.tax, total: s.total, paymentMethod: s.paymentMethod,
    amountPaid: s.amountPaid, changeDue: s.changeDue, status: s.status || 'completed', note: s.note || null,
    createdAt: s.createdAt, voidedAt: s.voidedAt || null
  };
}
function pubItem_(i) {
  return {
    id: i.id, saleId: i.saleId, productId: i.productId || null, name: i.name, sku: i.sku, emoji: i.emoji || '🛒',
    unit: i.unit, price: i.price, cost: i.cost, qty: i.qty, taxRate: i.taxRate, lineSubtotal: i.lineSubtotal, lineTax: i.lineTax, hsn: i.hsn || '', deviceSerial: i.deviceSerial || '', warrantyMonths: i.warrantyMonths || 0
  };
}

function withBatchAllocations_(items) {
  if (!items.length) return items;
  var byId = new Map(items.map(function (item) { return [item.id, item]; }));
  readTable_('SaleBatchAllocations').forEach(function (allocation) {
    var item = byId.get(allocation.saleItemId);
    if (!item) return;
    if (!item.batchAllocations) item.batchAllocations = [];
    item.batchAllocations.push({ batchId: allocation.batchId, quantity: allocation.quantity, returnedQuantity: allocation.returnedQuantity });
  });
  return items;
}

function itemsForSale_(saleId) {
  var rows = findRows_('SaleItems', 'saleId', saleId);
  if (!rows.length) return [];
  var cols = SCHEMA.SaleItems;
  var first = rows[0], lastRow = rows[rows.length - 1];
  var vals = sheet_('SaleItems').getRange(first, 1, lastRow - first + 1, cols.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var o = rowToObj_(cols, vals[i], first + i);
    if (o.saleId === Number(saleId)) out.push(o);
  }
  return out;
}

function movement_(id, p, change, reason, reference, iso) {
  return { id: id, createdAt: iso, productId: p.id, sku: p.sku, name: p.name, change: change, reason: reason, reference: reference || '' };
}

function settingsMap_() {
  var map = {};
  readTable_('Settings').forEach(function (r) { if (r.key) map[r.key] = r.value; });
  return map;
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

function ping_() {
  // Keep connectivity probes lightweight. Schema creation/migrations belong to bootstrap_;
  // running them on every ping can make the POS report false 8-second connection failures.
  ss_();
  return { version: VERSION, features: ['sync', 'bulk', 'images', 'backups', 'single-file-install'] };
}

function bootstrap_(req) {
  ensureAll_();
  var days = Math.min(Math.max(Number(req.days) || 90, 1), 3650);
  var since = new Date().getTime() - days * 86400000;
  var ss = ss_();

  var actor = req && req._actor;
  var isCashier = actor && actor.role === 'cashier';
  var businessZone = isCashier ? businessTz_() : null;
  var sales = readTable_('Sales').filter(function (s) {
    if (!s.createdAt) return false;
    if (isCashier) return Utilities.formatDate(new Date(s.createdAt), businessZone, 'yyyy-MM-dd') === Utilities.formatDate(new Date(), businessZone, 'yyyy-MM-dd');
    return new Date(s.createdAt).getTime() >= since;
  });
  var ids = {};
  sales.forEach(function (s) { ids[s.id] = true; });
  var items = readTable_('SaleItems').filter(function (i) { return ids[i.saleId]; }).map(pubItem_);
  var products = readTable_('Products').map(pubProduct_);
  var stockBatches = new Map();
  readTable_('StockBatches').forEach(function(batch){
    if(!stockBatches.has(batch.productId)) stockBatches.set(batch.productId, []);
    stockBatches.get(batch.productId).push({
      id:batch.id, expiryDate:batch.expiryDate, quantity:batch.quantity,
      mrp:batch.mrp, ...(isCashier ? {} : {unitCost:batch.unitCost})
    });
  });
  products.forEach(function(product){
    if(!stockBatches.has(product.id)) return;
    product.expiryMode='batch';
    product.stockBatches=stockBatches.get(product.id);
  });
  // Cashiers need prices and stock for checkout, not supplier cost/margin data.
  if (isCashier) {
    products.forEach(function (p) { p.cost = 0; });
    items.forEach(function (item) { item.cost = 0; });
  }

  return {
    settings: settingsMap_(),
    products: products,
    sales: sales.map(pubSale_),
    saleItems: withBatchAllocations_(items),
    features: ['demo-catalog-v1', 'batch-sale-sync', 'batch-opening-sync', 'single-file-install', 'door-delivery-v1', 'table-service-v1', 'device-warranty-sync-v1', 'restaurant-orders-v1', 'restaurant-reservations-v1', 'restaurant-menu-v1', 'adaptive-table-v1', 'restaurant-split-v1', 'restaurant-kitchen-v1', 'restaurant-pause-v1', 'restaurant-draft-billing-v1', 'restaurant-auto-kitchen-v1'],
    whatsappAvailable: waAvailable_(),
    customers: readTable_('Customers').filter(function (x) { return x.active !== false; }),
    spreadsheetUrl: ss.getUrl(),
    spreadsheetName: ss.getName(),
    serverTime: new Date().toISOString(),
    version: VERSION,
    appliedOps: req.includeOps ? recentOpIds_(3000) : undefined
  };
}

function saveCustomer_(req) {
  var b = req.customer || {};
  var id = str_(b.id, 80);
  var name = str_(b.name, 100);
  var phone = str_(b.phone, 30);
  var email = str_(b.email, 160);
  var address = str_(b.address, 500);
  var notes = str_(b.notes, 500);
  if (!name && !phone && !email) throw new Error('Customer name, phone or email is required.');
  var rows = readTable_('Customers'), existing = null;
  rows.forEach(function (r) {
    if ((id && String(r.id) === id) || (!id && phone && String(r.phone || '') === phone)) existing = r;
  });
  var now = new Date().toISOString();
  var data = {
    id: existing ? existing.id : (id || Utilities.getUuid()),
    name: name, phone: phone, email: email, address: address, notes: notes,
    createdAt: existing ? existing.createdAt : now, updatedAt: now, active: b.active !== false
  };
  if (existing) writeRow_('Customers', existing._row, data); else appendRows_('Customers', [data]);
  return { customer: data };
}

function assertUnique_(products, data, id) {
  products.forEach(function (p) {
    if (p.id === id) return;
    if (String(p.sku).toLowerCase() === data.sku.toLowerCase()) throw new Error('A product with this SKU already exists');
    if (data.barcode && p.barcode && String(p.barcode).toLowerCase() === data.barcode.toLowerCase()) {
      throw new Error('A product with this barcode already exists');
    }
  });
}

function saveProduct_(req) {
  var b = req.product || {};
  var data = parseProduct_(b);
  var id = Number(b.id) || 0;
  var products = readTable_('Products');
  var iso = new Date().toISOString();
  assertUnique_(products, data, id);

  if (id) {
    var cur = products.filter(function (p) { return p.id === id; })[0];
    if (!cur) throw new Error('Product not found');
    Object.keys(data).forEach(function (k) { if (k !== 'stock' && k !== 'demoSource') cur[k] = data[k]; }); // stock only via adjustStock
    cur.updatedAt = iso;
    writeRow_('Products', cur._row, cur);
    return { product: pubProduct_(cur) };
  }
  var p = data;
  p.demoSource = '';
  p.id = lastId_('Products') + 1;
  p.createdAt = iso;
  p.updatedAt = iso;
  appendRows_('Products', [p]);
  if (p.stock > 0) appendRows_('StockMovements', [movement_(lastId_('StockMovements') + 1, p, p.stock, 'initial', 'Opening stock', iso)]);
  return { product: pubProduct_(p) };
}

function updateProductTax_(req){
  var changes=req.changes;
  if(!Array.isArray(changes)||!changes.length||changes.length>50)throw new Error('Select 1–50 products');
  var products=readTable_('Products'),seen={},planned=[];
  changes.forEach(function(c){
    var sku=String(c.sku||'').trim(),key=sku.toLowerCase();
    if(!sku||Object.prototype.hasOwnProperty.call(seen,key))throw new Error('Missing or duplicate SKU');
    Object.defineProperty(seen,key,{value:true,enumerable:true});
    var p=products.find(function(x){return String(x.sku).toLowerCase()===key;});
    if(!p)throw new Error('Product not found: '+sku);
    var hsn=String(c.hsn==null?'':c.hsn),rate=Number(c.taxRate);
    if(!/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn)||c.taxRate===''||c.taxRate==null||!isFinite(rate)||rate<0||rate>100)throw new Error('Invalid HSN or tax rate: '+sku);
    if(String(p.hsn||'')===hsn&&Number(p.taxRate)===r2_(rate))return;
    if(String(p.hsn||'')!==String(c.expectedHsn==null?'':c.expectedHsn)||Number(p.taxRate)!==Number(c.expectedRate))throw new Error('Tax classification changed: '+sku+'. Refresh and review.');
    planned.push({p:p,hsn:hsn,rate:r2_(rate)});
  });
  var now=new Date().toISOString();
  planned.forEach(function(x){x.p.hsn=x.hsn;x.p.taxRate=x.rate;x.p.updatedAt=now;writeRow_('Products',x.p._row,x.p);});
  return {products:planned.map(function(x){return pubProduct_(x.p);})};
}
function importProducts_(req) {
  var list = Array.isArray(req.products) ? req.products : [];
  var products = readTable_('Products');
  var skus = {}, codes = {};
  products.forEach(function (p) {
    skus[String(p.sku).toLowerCase()] = true;
    if (p.barcode) codes[String(p.barcode).toLowerCase()] = true;
  });
  var iso = new Date().toISOString();
  var nextId = lastId_('Products') + 1;
  var created = [], moves = [], skipped = 0;
  var mvId = lastId_('StockMovements');

  list.forEach(function (raw) {
    var data;
    try { data = parseProduct_(raw); } catch (e) { skipped++; return; }
    var sk = data.sku.toLowerCase(), bc = data.barcode ? data.barcode.toLowerCase() : '';
    if (skus[sk] || (bc && codes[bc])) { skipped++; return; }
    skus[sk] = true;
    if (bc) codes[bc] = true;
    data.id = nextId++;
    data.createdAt = iso;
    data.updatedAt = iso;
    created.push(data);
    if (data.stock > 0) moves.push(movement_(++mvId, data, data.stock, 'initial', 'Opening stock', iso));
  });
  appendRows_('Products', created);
  appendRows_('StockMovements', moves);
  return { products: created.map(pubProduct_), skipped: skipped };
}

function archiveDemoProducts_(req) {
  var list=req.skus;
  if(!Array.isArray(list)||!list.length||list.length>200) throw new Error('Select 1–200 starter products.');
  var wanted={}, count=0;
  list.forEach(function(s){wanted[String(s).toUpperCase()]=true;});
  var products=readTable_('Products').filter(function(p){return wanted[String(p.sku).toUpperCase()];});
  if(products.length!==Object.keys(wanted).length || products.some(function(p){return !demoSource_(p.demoSource);}))
    throw new Error('Selection contains a non-demo or missing product.');
  var now=new Date().toISOString();
  products.forEach(function(p){p.isActive=false;p.updatedAt=now;writeRow_('Products',p._row,p);});
  return {products:products.map(pubProduct_)};
}

function deleteProduct_(req) {
  var rows = findRows_('Products', 'id', req.id);
  if (!rows.length) throw new Error('Product not found');
  sheet_('Products').deleteRow(rows[0]);
  return {};
}

function adjustStock_(req) {
  var rows = findRows_('Products', 'id', req.productId);
  if (!rows.length) throw new Error('Product not found');
  var p = readRow_('Products', rows[0]);
  if (req.mode === 'assign-batch') return assignStockBatch_(p, req);
  if (findRows_('StockBatches', 'productId', p.id).length) throw new Error('Adjust expiry-tracked stock by batch.');
  var mode = req.mode === 'remove' || req.mode === 'set' ? req.mode : 'add';
  var qty = Number(req.quantity);
  if (!isFinite(qty) || qty < 0 || (mode !== 'set' && qty === 0)) throw new Error('Enter a valid quantity');
  var before = p.stock;
  var after = mode === 'add' ? before + qty : mode === 'remove' ? before - qty : qty;
  if (after < 0) throw new Error('Stock cannot go below zero');
  var change = r3_(after - before);
  var iso = new Date().toISOString();
  p.stock = r3_(after);
  p.updatedAt = iso;
  writeRow_('Products', p._row, p);
  if (change !== 0) {
    appendRows_('StockMovements', [movement_(lastId_('StockMovements') + 1, p, change,
      mode === 'add' ? 'restock' : 'adjustment', str_(req.reason, 80), iso)]);
  }
  return { product: pubProduct_(p) };
}

function assignStockBatch_(product, request) {
  var batch = request.batch || {};
  var id = str_(batch.id, 80), expiry = String(batch.expiryDate || '');
  var quantity = Number(batch.quantity), unitCost = Number(batch.unitCost), mrp = Number(batch.mrp);
  var date = new Date(expiry + 'T00:00:00Z');
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(expiry) || !isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== expiry ||
      !isFinite(quantity) || quantity <= 0 || !isFinite(unitCost) || unitCost < 0 || !isFinite(mrp) || mrp < 0) {
    throw new Error('Enter a valid expiry date, cost and MRP for the existing stock.');
  }
  var ledger = readTable_('StockBatches');
  var currentBatches = ledger.filter(function (row) { return row.productId === product.id; });
  var result = pubProduct_(product);
  result.expiryMode = 'batch';
  result.stockBatches = currentBatches.map(function (row) {
    return { id: row.id, expiryDate: row.expiryDate, quantity: row.quantity, unitCost: row.unitCost, mrp: row.mrp };
  });
  var match = ledger.find(function (row) { return row.id === id; });
  if (match) {
    if (match.productId !== product.id || match.expiryDate !== expiry || match.receivedQuantity !== quantity ||
        match.unitCost !== unitCost || match.mrp !== mrp || match.sourceRef !== 'opening-stock') {
      throw new Error('This batch ID is already in use.');
    }
    return { product: result, duplicate: true };
  }
  if (quantity !== r3_(product.stock) || currentBatches.length) {
    throw new Error('Stock changed since this form opened. Refresh inventory before assigning the batch.');
  }
  appendRows_('StockBatches', [{
    id: id, productId: product.id, expiryDate: expiry, receivedAt: new Date().toISOString(),
    quantity: quantity, receivedQuantity: quantity, unitCost: unitCost, mrp: mrp, sourceRef: 'opening-stock'
  }]);
  result.stockBatches.push({ id: id, expiryDate: expiry, quantity: quantity, unitCost: unitCost, mrp: mrp });
  return { product: result };
}

// Read the batch ledger once for a checkout. A product with batch rows must
// reconcile with its inventory total before any of its stock can be sold.
function checkoutBatchAllocations_(product, batches, quantity, businessDate) {
  if (!batches.length) return [];
  var recorded = r3_(batches.reduce(function (total, batch) { return total + batch.quantity; }, 0));
  if (recorded !== r3_(product.stock) || batches.some(function (batch) { return batch.quantity < 0; })) {
    throw new Error('Batch stock needs reconciliation for ' + product.name);
  }
  var eligible = batches.filter(function (batch) {
    if (batch.quantity <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(batch.expiryDate)) return false;
    var date = new Date(batch.expiryDate + 'T00:00:00Z');
    return isFinite(date.getTime()) && date.toISOString().slice(0, 10) === batch.expiryDate && batch.expiryDate >= businessDate;
  }).sort(function (a, b) {
    return a.expiryDate.localeCompare(b.expiryDate) || a.id.localeCompare(b.id);
  });
  var remaining = quantity, allocations = [];
  eligible.some(function (batch) {
    var take = Math.min(batch.quantity, remaining);
    allocations.push({ batch: batch, quantity: take });
    remaining = r3_(remaining - take);
    return remaining === 0;
  });
  if (remaining > 0) throw new Error('Not enough sellable stock for ' + product.name);
  return allocations;
}

function checkout_(req, allowSuspendedTable) {
  if (!Array.isArray(req.items) || !req.items.length) throw new Error('Cart is empty');
  if (req.items.length > MAX_CART_LINES) throw new Error('Too many lines in one bill');

  // Idempotency: a retried request (same clientRef) returns the original bill instead of charging twice.
  var ref = str_(req.clientRef, 64);
  if (ref) {
    var dup = findRows_('Sales', 'clientRef', ref);
    if (dup.length) {
      var s0 = readRow_('Sales', dup[0]);
      var prior=getSale_({id:s0.id,_actor:req._actor});
      return { sale: prior.sale, items: prior.items, products: [], duplicate: true };
    }
  }

  var wanted = {}, order = [];
  req.items.forEach(function (it) {
    var pid = Number(it.productId), q = Number(it.qty);
    if (!(pid > 0) || !isFinite(q) || !(q > 0)) throw new Error('Invalid item in cart');
    if (!(pid in wanted)) { wanted[pid] = 0; order.push(pid); }
    wanted[pid] = r3_(wanted[pid] + q);
  });

  var byId = {};
  readTable_('Products').forEach(function (p) { byId[p.id] = p; });
  var batchesByProduct = {};
  readTable_('StockBatches').forEach(function (batch) {
    if (!wanted[batch.productId]) return;
    if (!batchesByProduct[batch.productId]) batchesByProduct[batch.productId] = [];
    batchesByProduct[batch.productId].push(batch);
  });
  var now = new Date(), iso = now.toISOString();
  var businessDate = Utilities.formatDate(now, businessTz_(), 'yyyyMMdd').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  var lines = order.map(function (pid) {
    var p = byId[pid], qty = wanted[pid];
    if (!p || !p.isActive) throw new Error('A product in the cart is no longer available');
    if (p.deviceSerial && qty !== 1) throw new Error('Serialized devices must be sold one unit at a time.');
    if (p.stock < qty) throw new Error('Not enough stock for ' + p.name + ' (available: ' + p.stock + ' ' + p.unit + ')');
    return { p: p, qty: qty, allocations: checkoutBatchAllocations_(p, batchesByProduct[pid] || [], qty, businessDate) };
  });

  var dType = req.discountType === 'percent' || req.discountType === 'amount' ? req.discountType : 'none';
  var calc = calcTotals_(lines.map(function (l) { return { price: l.p.price, qty: l.qty, taxRate: l.p.taxRate }; }), dType, req.discountValue);
  var delivery = deliverySnapshot_(req.delivery, calc);
  if (delivery) { calc.subtotal=r2_(calc.subtotal+delivery.fee); calc.tax=r2_(calc.tax+delivery.tax); calc.total=r2_(calc.total+delivery.fee+delivery.tax); }
  if(req.whatsappConsent===true && waAvailable_() && !waPhone_(delivery?delivery.phone:req.customerPhone)) throw new Error('WhatsApp receipts are unavailable or the number is invalid.');
  var split = null;
  if (req.paymentMethod === 'split') {
    if (!req.tableService || delivery) throw new Error('Split billing is available for restaurant tables only.');
    split = splitCheckoutPlan_(calc.total, lines.map(function(l) {
      return {productId:l.p.id,qty:l.qty,price:l.p.price,taxRate:l.p.taxRate};
    }), req.splitSpec);
  }
  var method = split ? 'split' : (['cash', 'card', 'upi'].indexOf(req.paymentMethod) >= 0 ? req.paymentMethod : 'cash');
  var paid = method === 'cash' ? Number(req.amountPaid) : calc.total;
  if (!isFinite(paid)) paid = calc.total;
  if (paid + 0.001 < calc.total) throw new Error('Amount received is less than the total due');
  paid = r2_(paid);

  var saleId = lastId_('Sales') + 1;
  var invoiceNo = 'INV-' + Utilities.formatDate(now, businessTz_(), 'yyyyMMdd') + '-' + pad_(saleId, 5);
  var sale = {
    id: saleId, invoiceNo: invoiceNo, createdAt: iso,
    customerName: delivery ? delivery.name : str_(req.customerName, 80), customerPhone: delivery ? delivery.phone : str_(req.customerPhone, 24), customerAddress: delivery ? delivery.address : str_(req.customerAddress, 300), gstSupply: gstSupply_(req.gstSupply),
    subtotal: calc.subtotal, discount: calc.discount, tax: calc.tax, total: calc.total,
    paymentMethod: method, amountPaid: paid, changeDue: method === 'cash' ? r2_(paid - calc.total) : 0,
    deliveryData: delivery ? JSON.stringify(delivery) : '',
    splitData: split ? JSON.stringify(split) : '',
    status: 'completed', note: tableServiceNote_(req.tableService, req.note, allowSuspendedTable), voidedAt: null, clientRef: ref
  };
  appendRows_('Sales', [sale]);

  var itemId = lastId_('SaleItems');
  var items = lines.map(function (l, i) {
    return {
      id: ++itemId, saleId: saleId, invoiceNo: invoiceNo, productId: l.p.id, sku: l.p.sku, name: l.p.name,
      emoji: l.p.emoji, unit: l.p.unit, price: l.p.price, cost: l.p.cost, qty: l.qty, taxRate: l.p.taxRate, hsn: l.p.hsn || '', deviceSerial: l.p.deviceSerial || '', warrantyMonths: l.p.warrantyMonths || 0,
      lineSubtotal: calc.lines[i].lineSubtotal, lineTax: calc.lines[i].lineTax
    };
  });
  appendRows_('SaleItems', items);
  var allocationRows = [];
  lines.forEach(function (line, index) {
    line.allocations.forEach(function (allocation) {
      var batch = allocation.batch, itemId = items[index].id;
      batch.quantity = r3_(batch.quantity - allocation.quantity);
      writeRow_('StockBatches', batch._row, batch);
      allocationRows.push({ id: itemId + ':' + batch.id, saleItemId: itemId, batchId: batch.id, quantity: allocation.quantity, returnedQuantity: 0 });
    });
  });
  appendRows_('SaleBatchAllocations', allocationRows);

  var mvId = lastId_('StockMovements');
  var moves = [];
  lines.forEach(function (l) {
    l.p.stock = r3_(l.p.stock - l.qty);
    l.p.updatedAt = iso;
    writeRow_('Products', l.p._row, l.p);
    moves.push(movement_(++mvId, l.p, -l.qty, 'sale', invoiceNo, iso));
  });
  appendRows_('StockMovements', moves);
  SpreadsheetApp.flush();
  var whatsappQueued=false, whatsappWarning='';
  if(req.whatsappConsent===true && !waAvailable_()) whatsappWarning='Receipt saved. Automatic WhatsApp is disabled; share it manually.';
  if(req.whatsappConsent===true && waAvailable_()) {
    try { waQueue_('sale:'+invoiceNo,sale.customerPhone,invoiceNo,''); whatsappQueued=true; }
    catch(e) { whatsappWarning='Receipt was saved, but WhatsApp delivery could not be queued.'; }
  }

  return {
    whatsappQueued:whatsappQueued, whatsappWarning:whatsappWarning,
    sale: pubSale_(sale),
    items: items.map(pubItem_),
    products: lines.map(function (l) { return pubProduct_(l.p); })
  };
}

function voidSale_(req) {
  var rows = findRows_('Sales', 'id', req.id);
  if (!rows.length) throw new Error('Invoice not found');
  var sale = readRow_('Sales', rows[0]);
  if (sale.status === 'voided') throw new Error('This invoice is already voided');

  var items = itemsForSale_(sale.id);
  var itemById = new Map(items.map(function (item) { return [item.id, item]; }));
  var restored = new Map();
  var allocations = readTable_('SaleBatchAllocations').filter(function (row) { return itemById.has(row.saleItemId); });
  if (allocations.length) {
    var batches = new Map(readTable_('StockBatches').map(function (batch) { return [batch.id, batch]; }));
    allocations.forEach(function (allocation) {
      var item = itemById.get(allocation.saleItemId), batch = batches.get(allocation.batchId);
      if (allocation.returnedQuantity > 0) throw new Error('An invoice with a batch return cannot be voided.');
      if (!batch || batch.productId !== item.productId || !findRows_('Products', 'id', item.productId).length) {
        throw new Error('The original stock batch could not be restored.');
      }
      batch.quantity = r3_(batch.quantity + allocation.quantity);
      restored.set(batch.id, batch);
    });
  }
  var iso = new Date().toISOString();
  var mvId = lastId_('StockMovements');
  var moves = [], touched = [];
  items.forEach(function (it) {
    var prow = findRows_('Products', 'id', it.productId);
    if (!prow.length) return; // product was deleted since
    var p = readRow_('Products', prow[0]);
    p.stock = r3_(p.stock + it.qty);
    p.updatedAt = iso;
    writeRow_('Products', p._row, p);
    moves.push(movement_(++mvId, p, it.qty, 'void', sale.invoiceNo, iso));
    touched.push(p);
  });
  restored.forEach(function (batch) { writeRow_('StockBatches', batch._row, batch); });
  appendRows_('StockMovements', moves);
  sale.status = 'voided';
  sale.voidedAt = iso;
  writeRow_('Sales', sale._row, sale);
  SpreadsheetApp.flush();
  return { sale: pubSale_(sale), items: items.map(pubItem_), products: touched.map(pubProduct_) };
}

function getSale_(req) {
  var rows = req.id ? findRows_('Sales', 'id', req.id) : findRows_('Sales', 'invoiceNo', req.invoiceNo);
  if (!rows.length) return { sale: null, items: [] };
  var s = readRow_('Sales', rows[0]);
  if (req && req._actor && req._actor.role === 'cashier' &&
      Utilities.formatDate(new Date(s.createdAt), businessTz_(), 'yyyy-MM-dd') !== Utilities.formatDate(new Date(), businessTz_(), 'yyyy-MM-dd')) {
    throw new Error('Cashier access is limited to today’s invoices. Ask a Manager or Super Admin for older invoices.');
  }
  var items = itemsForSale_(s.id).map(pubItem_);
  if (req && req._actor && req._actor.role === 'cashier') items.forEach(function (item) { item.cost = 0; });
  return { sale: pubSale_(s), items: withBatchAllocations_(items) };
}

// Table references are optional and stored in the existing immutable sale note.
function tableServiceConfig_(value) {
  var raw;
  try { raw=JSON.parse(value); } catch(e) { throw new Error('Invalid table service settings.'); }
  if(!raw || typeof raw.enabled!=='boolean' || !Array.isArray(raw.tables) || raw.tables.length>50)
    throw new Error('Invalid table service settings.');
  var seen={}, tables=raw.tables.map(function(x) {
    if(typeof x!=='string') throw new Error('Invalid table name.');
    var name=x.trim();
    if(!name || Array.from(name).length>32 || /[\x00-\x1f\x7f·]/.test(name) || Object.prototype.hasOwnProperty.call(seen,'#'+name))
      throw new Error('Invalid or duplicate table name.');
    seen['#'+name]=true; return name;
  });
  if(raw.enabled && !tables.length) throw new Error('Enter table names first.');
  var cats=raw.menuCategories === undefined ? [] : raw.menuCategories;
  if(!Array.isArray(cats) || cats.length>50) throw new Error('Invalid menu categories.');
  var seenCats={};
  cats=cats.map(function(x){
    if(typeof x!=='string') throw new Error('Invalid menu category.');
    var c=x.trim();
    if(!c || c.length>60 || /[\x00-\x1f\x7f]/.test(c) || Object.prototype.hasOwnProperty.call(seenCats,'#'+c))
      throw new Error('Invalid or duplicate menu category.');
    seenCats['#'+c]=true; return c;
  });
  var result={enabled:raw.enabled,tables:tables,menuCategories:cats};
  if(JSON.stringify(result).length>3000) throw new Error('Table and menu settings are too long.');
  return result;
}
function tableServiceNote_(selection, note, allowSuspendedTable) {
  if(allowSuspendedTable==='counter') return 'Restaurant counter';
  if(selection==null) return str_(note,200);
  var cfg=tableServiceConfig_(settingsMap_().pluginTableService || '{"enabled":false,"tables":[]}');
  if((!cfg.enabled && !allowSuspendedTable) || typeof selection.table!=='string' || cfg.tables.indexOf(selection.table)<0)
    throw new Error('Choose an available table.');
  return str_('Table: '+selection.table+(note?' · '+str_(note,200):''),200);
}

function settingValue_(key,value) {
  var s=value.trim();
  if (key==='interfaceTheme') { if(['classic','studio','counter'].indexOf(s)<0) throw new Error('Invalid interface theme.'); return s; }
  if (key==='dashboardStyle') { if(['classic','contour','prism'].indexOf(s)<0) throw new Error('Invalid dashboard style.'); return s; }
  if (key === 'industryClothingEnabled' || key === 'industryComputerEnabled' || key === 'pcBuilderEnabled') {
    if (s !== 'true' && s !== 'false') throw new Error('Invalid industry tool setting.');
    return s;
  }
  if(key==='pluginDoorDelivery') return JSON.stringify(deliveryConfig_(s));
  if(key==='pluginTableService') return JSON.stringify(tableServiceConfig_(s));
  if(key==='invoiceLogoData'||key==='receiptLogoData')return s.length<=45000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)?s:'';
  return s.substring(0,300);
}
function saveSettings_(req) {
  var input = req.settings || {};
  if (typeof input.pluginTableService === 'string') {
    var nextTables=tableServiceConfig_(input.pluginTableService);
    var openOrders=restaurantRead_().filter(function(o){return o.status==='open';});
    if (openOrders.some(function(o){return nextTables.tables.indexOf(o.table)<0;}))
      throw new Error('Settle or cancel open restaurant orders before removing their tables.');
    if (readTable_('RestaurantReservations').some(function(r){
      return r.status==='booked' && new Date(r.endAt).getTime()>Date.now() &&
        nextTables.tables.indexOf(r.table)<0;
    })) throw new Error('Cancel or seat upcoming reservations before removing their tables.');
  }
  var existing = {};
  readTable_('Settings').forEach(function (r) { existing[r.key] = r._row; });
  var appendList = [];
  SETTING_KEYS.forEach(function (k) {
    if (typeof input[k] !== 'string') return;
    var v = settingValue_(k,input[k]);
    if (existing[k]) writeRow_('Settings', existing[k], { key: k, value: v });
    else appendList.push({ key: k, value: v });
  });
  appendRows_('Settings', appendList);
  SpreadsheetApp.flush();
  return { settings: settingsMap_() };
}

/* ------------------------------------------------------------------ */
/* Offline sync                                                        */
/* ------------------------------------------------------------------ */

function recentOpIds_(limit) {
  var sh = sheet_('SyncLog');
  var last = sh.getLastRow();
  if (last < 2) return [];
  var start = Math.max(2, last - limit + 1);
  return sh.getRange(start, 1, last - start + 1, 1).getValues()
    .map(function (r) { return String(r[0]); })
    .filter(function (v) { return v; });
}

function resolveProduct_(products, id, sku) {
  var n = Number(id), i;
  if (n > 0) for (i = 0; i < products.length; i++) if (products[i].id === n) return products[i];
  if (sku) {
    var k = String(sku).toLowerCase();
    for (i = 0; i < products.length; i++) if (String(products[i].sku).toLowerCase() === k) return products[i];
  }
  return null;
}

// Applies queued operations from a POS device, in order. Already-applied opIds are skipped.
function syncBatch_(req) {
  var ops = Array.isArray(req.ops) ? req.ops.slice(0, 50) : [];
  var device = str_(req.deviceCode || req.deviceId, 40);
  var seen = {};
  readTable_('SyncLog').forEach(function (r) { if (r.opId) seen[r.opId] = r; });
  var results = [];
  ops.forEach(function (op) {
    var id = str_(op && op.opId, 64);
    if (!id) { results.push({ opId: '', ok: false, error: 'Missing opId' }); return; }
    var prev = seen[id];
    if (prev) {
      results.push({ opId: id, ok: prev.ok, duplicate: true, error: prev.ok ? undefined : prev.message });
      return;
    }
    var res;
    try {
      res = applyOp_(op, req) || {};
      res.ok = true;
    } catch (e) {
      res = { ok: false, error: String((e && e.message) || e) };
    }
    res.opId = id;
    // Logged immediately after each op so a timeout mid-batch can't cause a re-apply on retry.
    appendRows_('SyncLog', [{ opId: id, appliedAt: new Date().toISOString(), deviceId: device, type: str_(op.type, 30),
      ok: res.ok, message: res.error || res.warning || '' }]);
    seen[id] = { ok: res.ok, message: res.error || '' };
    results.push(res);
  });
  SpreadsheetApp.flush();
  return { results: results };
}

function applyOp_(op, req) {
  var p = op.payload || {};
  switch (op.type) {
    case 'sale': return recordSale_(p, op.opId);
    case 'delivery.status': return updateDelivery_(p);
    case 'void': return syncVoid_(p);
    case 'product.save': return syncProduct_(p);
    case 'product.tax': authRequireRole_(req,'manager');return updateProductTax_(p);
    case 'product.delete': return syncDeleteProduct_(p);
    case 'stock': return syncStock_(p);
    case 'import':
      var r = importProducts_({ products: p.products || [] });
      return r.skipped ? { warning: r.skipped + ' product(s) skipped — SKU already on the sheet' } : {};
    case 'settings': saveSettings_({ settings: p.settings || {} }); return {};
    case 'customer.save': return saveCustomer_({ customer: p.customer || {} });
    case 'audit': return auditAppend_({ event: p.event || {}, authToken: req.authToken, deviceId: op.deviceId });
    default: throw new Error('Unknown operation: ' + op.type);
  }
}

// A sale made at the till (maybe offline) is a fact: record it as-is, even if stock goes negative.
// Preserve the original device terms through offline sync and portable recovery.
function saleDeviceSnapshot_(item) {
  var serial = str_(item.deviceSerial, 40).toUpperCase();
  if (!serial) return { deviceSerial: '', warrantyMonths: 0 };
  if (String(item.deviceSerial).trim().length > 40 || serial !== str_(item.sku, 40).toUpperCase() || Number(item.qty) !== 1)
    throw new Error('Invalid serialized sale item.');
  return { deviceSerial: serial, warrantyMonths: warrantyMonths_(item.warrantyMonths) };
}

function recordSale_(p, opId) {
  var s = p.sale || {};
  var items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) throw new Error('Sale has no items');
  if (items.length > MAX_CART_LINES) throw new Error('Too many lines in one bill');
  var ref = str_(s.clientRef, 64) || str_(opId, 64);
  if (findRows_('Sales', 'clientRef', ref).length) return { duplicate: true };

  var now = new Date(), iso = now.toISOString();
  var created = s.createdAt && !isNaN(new Date(s.createdAt).getTime()) ? new Date(s.createdAt).toISOString() : iso;
  var products = readTable_('Products');
  var batchUpdates = new Map();
  var batchRows = [];
  var batchesByProduct = new Map();
  readTable_('StockBatches').forEach(function (batch) {
    if (!batchesByProduct.has(batch.productId)) batchesByProduct.set(batch.productId, new Map());
    batchesByProduct.get(batch.productId).set(batch.id, batch);
  });
  var businessDate = Utilities.formatDate(new Date(created), businessTz_(), 'yyyyMMdd').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  var reconciledProducts = new Set();
  items.forEach(saleDeviceSnapshot_); // Validate before any sheet writes.
  var plannedLines = items.map(function (item) {
    var parts = item.batchAllocations;
    var product = parts && item.sku ? resolveProduct_(products, 0, item.sku) : resolveProduct_(products, item.productId, item.sku);
    var batches = product && batchesByProduct.get(product.id);
    if (!batches && parts == null) return { product: product, parts: [] };
    if (!batches || !Array.isArray(parts) || !parts.length || parts.length > batches.size) {
      throw new Error('The original stock batch allocations are required to sync this sale.');
    }
    if (!reconciledProducts.has(product.id)) {
      var total = 0;
      batches.forEach(function (batch) { total = r3_(total + batch.quantity); });
      if (total !== r3_(product.stock)) throw new Error('Batch stock needs reconciliation for ' + product.name);
      reconciledProducts.add(product.id);
    }
    var totalAllocated = 0;
    var used = new Set();
    parts.forEach(function (part) {
      var batch = part && batches.get(part.batchId);
      var qty = part && Number(part.quantity);
      if (!batch || used.has(batch.id) || !isFinite(qty) || qty <= 0 || r3_(qty) !== qty || batch.quantity < qty ||
          !/^\d{4}-\d{2}-\d{2}$/.test(batch.expiryDate) || batch.expiryDate < businessDate) {
        throw new Error('The original batch is unavailable for ' + product.name + '. Reconcile this sale before retrying.');
      }
      used.add(batch.id);
      totalAllocated = r3_(totalAllocated + qty);
      batch.quantity = r3_(batch.quantity - qty);
      batchUpdates.set(batch.id, batch);
    });
    if (totalAllocated !== Number(item.qty)) throw new Error('Batch allocations do not match the sale quantity for ' + product.name);
    return { product: product, parts: parts };
  });
  var invoiceNo = str_(s.invoiceNo, 40) || ('INV-' + Utilities.formatDate(now, businessTz_(), 'yyyyMMdd') + '-SYNC');
  var warnings = [];
  if (findRows_('Sales', 'invoiceNo', invoiceNo).length) {
    invoiceNo = invoiceNo + '-' + String(opId).substring(0, 4).toUpperCase();
    warnings.push('Invoice number already existed, saved as ' + invoiceNo);
  }
  var importedSplit = s.paymentMethod === 'split' ? splitStored_(s.split || s.splitData, s.total) : null;
  if (s.paymentMethod === 'split' && !importedSplit) throw new Error('Invalid split payment record.');
  var method = importedSplit ? 'split' : (['cash', 'card', 'upi'].indexOf(s.paymentMethod) >= 0 ? s.paymentMethod : 'cash');
  var saleId = lastId_('Sales') + 1;
  if (s.delivery && s.delivery.status !== 'pending') throw new Error('New delivery must be pending.');
  var sale = {
    id: saleId, invoiceNo: invoiceNo, createdAt: created,
    customerName: str_(s.customerName, 80), customerPhone: str_(s.customerPhone, 24), customerAddress: str_(s.customerAddress, 300), gstSupply: gstSupply_(s.gstSupply),
    deliveryData: s.delivery ? JSON.stringify(deliveryValidate_(s.delivery)) : '',
    subtotal: r2_(Number(s.subtotal) || 0), discount: r2_(Number(s.discount) || 0), tax: r2_(Number(s.tax) || 0),
    total: r2_(Number(s.total) || 0), splitData: importedSplit ? JSON.stringify(importedSplit) : '',
    paymentMethod: method, amountPaid: r2_(Number(s.amountPaid) || 0),
    changeDue: r2_(Number(s.changeDue) || 0), status: 'completed', note: str_(s.note, 200), voidedAt: null, clientRef: ref
  };
  appendRows_('Sales', [sale]);

  var itemId = lastId_('SaleItems'), mvId = lastId_('StockMovements');
  var rows = [], moves = [], touched = {};
  items.forEach(function (it, index) {
    var plan = plannedLines[index], prod = plan.product;
    plan.parts.forEach(function (part) {
      var lineId = itemId + 1;
      batchRows.push({ id: lineId + ':' + part.batchId, saleItemId: lineId, batchId: part.batchId, quantity: Number(part.quantity), returnedQuantity: 0 });
    });
    var qty = r3_(Number(it.qty) || 0);
    var device = saleDeviceSnapshot_(it);
    rows.push({
      deviceSerial: device.deviceSerial, warrantyMonths: device.warrantyMonths,
      id: ++itemId, saleId: saleId, invoiceNo: invoiceNo, productId: prod ? prod.id : 0, sku: str_(it.sku, 40),
      name: str_(it.name, 120), emoji: str_(it.emoji, 8), unit: str_(it.unit, 12), price: Number(it.price) || 0, cost: Number(it.cost) || 0, qty: qty,
      taxRate: Number(it.taxRate) || 0, lineSubtotal: Number(it.lineSubtotal) || 0, lineTax: Number(it.lineTax) || 0, hsn: /^(?:\d{4}|\d{6}|\d{8})$/.test(String(it.hsn == null ? '' : it.hsn)) ? String(it.hsn) : ''
    });
    if (!prod) { warnings.push('Unknown product ' + it.sku + ' — stock not updated'); return; }
    prod.stock = r3_(prod.stock - qty);
    prod.updatedAt = iso;
    touched[prod.id] = prod;
    moves.push(movement_(++mvId, prod, -qty, 'sale', invoiceNo, iso));
  });
  appendRows_('SaleItems', rows);
  batchUpdates.forEach(function (batch) { writeRow_('StockBatches', batch._row, batch); });
  appendRows_('SaleBatchAllocations', batchRows);
  Object.keys(touched).forEach(function (k) {
    var prod = touched[k];
    writeRow_('Products', prod._row, prod);
    if (prod.stock < 0) warnings.push(prod.name + ' stock is now ' + prod.stock + ' — please recount');
  });
  appendRows_('StockMovements', moves);
  if(p.whatsappConsent===true && !waAvailable_()) warnings.push('Sale saved. Automatic WhatsApp is disabled; share the receipt manually.');
  if(p.whatsappConsent===true && waAvailable_()) {
    try {
      if(!waAvailable_()||!waPhone_(sale.customerPhone))throw new Error('Unavailable');
      waQueue_('sale:'+invoiceNo,sale.customerPhone,invoiceNo,'');
    } catch(e) {warnings.push('Sale saved; WhatsApp receipt could not be queued.');}
  }
  return { saleId: saleId, invoiceNo: invoiceNo, warning: warnings.length ? warnings.join('; ') : undefined };
}

function syncVoid_(p) {
  var rows = findRows_('Sales', 'invoiceNo', p.invoiceNo);
  if (!rows.length) throw new Error('Invoice ' + p.invoiceNo + ' not found');
  var sale = readRow_('Sales', rows[0]);
  if (sale.status === 'voided') return { duplicate: true };
  voidSale_({ id: sale.id });
  return {};
}

function syncProduct_(p) {
  var data = parseProduct_(p.product || {});
  var products = readTable_('Products');
  // A product created offline must never take over an existing one (e.g. same SKU made on another counter).
  var target = p.isCreate ? null : resolveProduct_(products, p.id, p.matchSku || data.sku);
  var iso = new Date().toISOString();
  if (target) {
    assertUnique_(products, data, target.id);
    Object.keys(data).forEach(function (k) { if (k !== 'stock' && k !== 'demoSource') target[k] = data[k]; });
    target.updatedAt = iso;
    writeRow_('Products', target._row, target);
    return { productId: target.id };
  }
  if (!p.isCreate) return { warning: 'Product ' + (p.matchSku || data.sku) + ' no longer exists on the sheet — edit skipped' };
  assertUnique_(products, data, 0);
  data.demoSource = '';
  data.id = lastId_('Products') + 1;
  data.createdAt = iso;
  data.updatedAt = iso;
  appendRows_('Products', [data]);
  if (data.stock > 0) appendRows_('StockMovements', [movement_(lastId_('StockMovements') + 1, data, data.stock, 'initial', 'Opening stock', iso)]);
  return { productId: data.id };
}

function syncDeleteProduct_(p) {
  var target = resolveProduct_(readTable_('Products'), p.id, p.sku);
  if (!target) return { duplicate: true };
  sheet_('Products').deleteRow(target._row);
  return {};
}

function syncStock_(p) {
  var prod = resolveProduct_(readTable_('Products'), p.id, p.sku);
  if (!prod) throw new Error('Product ' + (p.sku || p.id) + ' not found');
  if (p.mode === 'assign-batch') return assignStockBatch_(prod, p);
  var mode = p.mode === 'remove' || p.mode === 'set' ? p.mode : 'add';
  var qty = Number(p.quantity);
  if (!isFinite(qty) || qty < 0) throw new Error('Invalid quantity');
  if (findRows_('StockBatches', 'productId', prod.id).length) throw new Error('Adjust expiry-tracked stock by batch.');
  var before = prod.stock;
  var after = mode === 'add' ? before + qty : mode === 'remove' ? before - qty : qty;
  var warning;
  if (after < 0) { warning = prod.name + ': only ' + before + ' left on the sheet, stock set to 0'; after = 0; }
  var change = r3_(after - before);
  var iso = new Date().toISOString();
  prod.stock = r3_(after);
  prod.updatedAt = iso;
  writeRow_('Products', prod._row, prod);
  if (change !== 0) {
    appendRows_('StockMovements', [movement_(lastId_('StockMovements') + 1, prod, change,
      mode === 'add' ? 'restock' : 'adjustment', str_(p.reason, 80), iso)]);
  }
  return warning ? { warning: warning } : {};
}

/* ------------------------------------------------------------------ */
/* Bulk import (data files + demo data)                               */
/* ------------------------------------------------------------------ */

function colValues_(name, colName) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, colIndex_(name, colName), last - 1, 1).getValues().map(function (r) { return String(r[0]); });
}

// Adds products (matched by SKU) and historical invoices (matched by invoice number). Existing rows are
// never changed, so importing the same file twice is harmless. Imported invoices don't change stock.
function importBulk_(req) {
  var inP = Array.isArray(req.products) ? req.products : [];
  var inS = Array.isArray(req.sales) ? req.sales : [];
  if (inS.length > 20000) throw new Error('Too many invoices in one import (max 20,000)');
  inS.forEach(function (sale) {
    if(sale && sale.paymentMethod==='split' && !splitStored_(sale.split || sale.splitData,sale.total))
      throw new Error('Invalid split payment record.');
    (Array.isArray(sale && sale.items) ? sale.items : []).forEach(saleDeviceSnapshot_);
  });
  var out = { productsAdded: 0, productsSkipped: 0, salesAdded: 0, salesSkipped: 0 };
  var iso = new Date().toISOString();

  var products = readTable_('Products');
  var bySku = {}, codes = {};
  products.forEach(function (p) {
    bySku[String(p.sku).toLowerCase()] = p;
    if (p.barcode) codes[String(p.barcode).toLowerCase()] = true;
  });
  var nextPid = lastId_('Products') + 1, mvId = lastId_('StockMovements');
  var newP = [], moves = [];
  inP.forEach(function (raw) {
    var data;
    try { data = parseProduct_(raw); } catch (e) { out.productsSkipped++; return; }
    var sk = data.sku.toLowerCase(), bc = data.barcode ? data.barcode.toLowerCase() : '';
    if (bySku[sk] || (bc && codes[bc])) { out.productsSkipped++; return; }
    data.id = nextPid++;
    data.createdAt = iso;
    data.updatedAt = iso;
    bySku[sk] = data;
    if (bc) codes[bc] = true;
    newP.push(data);
    if (data.stock > 0) moves.push(movement_(++mvId, data, data.stock, 'initial', 'Opening stock', iso));
    out.productsAdded++;
  });
  appendRows_('Products', newP);
  appendRows_('StockMovements', moves);

  var seen = {};
  colValues_('Sales', 'invoiceNo').forEach(function (v) { seen[v.toLowerCase()] = true; });
  var saleId = lastId_('Sales'), itemId = lastId_('SaleItems');
  var saleRows = [], itemRows = [];
  inS.forEach(function (s) {
    var items = Array.isArray(s && s.items) ? s.items : [];
    if (!items.length || items.length > MAX_CART_LINES) { out.salesSkipped++; return; }
    var t = s.createdAt ? new Date(s.createdAt) : new Date();
    if (isNaN(t.getTime())) t = new Date();
    var id = saleId + 1;
    var inv = req.renumber || !s.invoiceNo
      ? 'INV-' + Utilities.formatDate(t, businessTz_(), 'yyyyMMdd') + '-' + pad_(id, 5)
      : str_(s.invoiceNo, 40);
    if (seen[inv.toLowerCase()]) { out.salesSkipped++; return; }
    seen[inv.toLowerCase()] = true;
    saleId = id;
    var voided = s.status === 'voided';
    saleRows.push({
      id: id, invoiceNo: inv, createdAt: t.toISOString(),
      customerName: str_(s.customerName, 80), customerPhone: str_(s.customerPhone, 24), customerAddress: str_(s.customerAddress, 300), gstSupply: gstSupply_(s.gstSupply),
      subtotal: r2_(Number(s.subtotal) || 0), discount: r2_(Number(s.discount) || 0), tax: r2_(Number(s.tax) || 0),
      total: r2_(Number(s.total) || 0),
      paymentMethod: s.paymentMethod === 'split' && splitStored_(s.split || s.splitData, s.total) ? 'split' : (['cash', 'card', 'upi'].indexOf(s.paymentMethod) >= 0 ? s.paymentMethod : 'cash'),
      splitData: s.paymentMethod === 'split' && splitStored_(s.split || s.splitData, s.total) ? JSON.stringify(splitStored_(s.split || s.splitData, s.total)) : '',
      amountPaid: r2_(Number(s.amountPaid) || 0), changeDue: r2_(Number(s.changeDue) || 0),
      status: voided ? 'voided' : 'completed', note: str_(s.note, 200),
      voidedAt: voided ? (s.voidedAt || t.toISOString()) : null, clientRef: ''
    });
    items.forEach(function (it) {
      var prod = bySku[String(it.sku || '').toLowerCase()];
      var device = saleDeviceSnapshot_(it);
      itemRows.push({
        deviceSerial: device.deviceSerial, warrantyMonths: device.warrantyMonths,
        id: ++itemId, saleId: id, invoiceNo: inv, productId: prod ? prod.id : 0, sku: str_(it.sku, 40),
        name: str_(it.name, 120), emoji: str_(it.emoji, 8), unit: str_(it.unit, 12), price: Number(it.price) || 0,
        qty: r3_(Number(it.qty) || 0), taxRate: Number(it.taxRate) || 0,
        lineSubtotal: Number(it.lineSubtotal) || 0, lineTax: Number(it.lineTax) || 0, hsn: /^(?:\d{4}|\d{6}|\d{8})$/.test(String(it.hsn == null ? '' : it.hsn)) ? String(it.hsn) : ''
      });
    });
    out.salesAdded++;
  });
  appendRows_('Sales', saleRows);
  appendRows_('SaleItems', itemRows);
  if (req.settings && typeof req.settings === 'object') saveSettings_({ settings: req.settings });
  SpreadsheetApp.flush();
  return out;
}

/* ------------------------------------------------------------------ */
/* Product photos → Google Drive                                       */
/* ------------------------------------------------------------------ */

function imagesFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('IMAGES_FOLDER_ID');
  if (id) {
    try {
      var existingFolder = DriveApp.getFolderById(id);
      if (existingFolder.getName() !== 'Marvels POS Images') existingFolder.setName('Marvels POS Images');
      return existingFolder;
    } catch (e) { /* the stored folder was deleted; create a new one */ }
  }
  var folder = DriveApp.createFolder('Marvels POS Images');
  props.setProperty('IMAGES_FOLDER_ID', folder.getId());
  return folder;
}

function uploadImage_(req) {
  var data = String(req.dataUrl || '');
  var m = /^data:(image\/(png|jpeg|webp|gif));base64,([A-Za-z0-9+\/=]+)$/.exec(data);
  if (!m) throw new Error('Not a supported image (use JPG, PNG, WebP or GIF)');
  if (data.length > 4000000) throw new Error('Image is too large (max ~3 MB)');
  var ext = m[2] === 'jpeg' ? 'jpg' : m[2];
  var name = (str_(req.name, 60) || 'product').replace(/[^A-Za-z0-9_-]+/g, '_') + '-' + new Date().getTime() + '.' + ext;
  var file;
  try {
    file = imagesFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], name));
  } catch (e) {
    var message = String((e && e.message) || e);
    if (/authorization|permission|access denied|not have permission/i.test(message)) {
      throw new Error('Google Drive authorization is required for product photos. In the Apps Script editor, run authorize() once as the script owner, approve Drive access, then redeploy a new version.');
    }
    throw e;
  }
  var warning;
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    warning = 'Could not share the photo publicly (your Google account may block link sharing) — it may only show for you.';
  }
  return { url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w600', fileId: file.getId(), warning: warning };
}

// Run this once from the Apps Script editor if photo uploads report "authorization required".
function authorize() {
  DriveApp.getRootFolder();
  ss_().getName();
  return 'Authorised';
}


/* ------------------------------------------------------------------ */
/* Disaster recovery backups                                           */
/* ------------------------------------------------------------------ */
var BACKUP_ROOT = 'Marvels POS Backups';
var BACKUP_RETENTION = { daily: 30, weekly: 12, monthly: 12, manual: 10 };

function backupProps_() { return PropertiesService.getScriptProperties(); }

function backupRoot_() {
  var props = backupProps_();
  var id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) {
    try {
      var existingRoot = DriveApp.getFolderById(id);
      if (existingRoot.getName() !== BACKUP_ROOT) existingRoot.setName(BACKUP_ROOT);
      return existingRoot;
    } catch (e) { /* stale ID: try to reuse an existing root */ }
  }
  // Reuse an existing application-owned backup folder in place when available.
  var existing = DriveApp.getFoldersByName(BACKUP_ROOT);
  if (!existing.hasNext()) existing = DriveApp.getFoldersByName(['Fresh', 'Mart POS Backups'].join(''));
  if (existing.hasNext()) {
    var reused = existing.next();
    if (reused.getName() !== BACKUP_ROOT) reused.setName(BACKUP_ROOT);
    props.setProperty('BACKUP_FOLDER_ID', reused.getId());
    return reused;
  }
  var folder = DriveApp.createFolder(BACKUP_ROOT);
  props.setProperty('BACKUP_FOLDER_ID', folder.getId());
  return folder;
}

function backupSubfolder_(name) {
  var root = backupRoot_();
  var it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

function backupData_() {
  ensureAll_();
  var out = {
    app: 'marvels-pos', format: 2, generatedAt: new Date().toISOString(),
    spreadsheet: { id: ss_().getId(), name: ss_().getName(), url: ss_().getUrl() }, tables: {},
    extensionRegistry: extensionRead_()
  };
  Object.keys(SCHEMA).forEach(function (name) {
    if (name !== 'AuthSessions' && name !== 'InvoiceShares') out.tables[name] = readTable_(name);
  });
  // Include extension data whenever its sheet exists. A read failure must abort the backup.
  Object.keys(PROCUREMENT_SCHEMA).forEach(function (name) {
    if (ss_().getSheetByName(name)) out.tables[name] = procurementRead_(name);
  });
  Object.keys(RETURNS_SCHEMA).forEach(function (name) {
    if (ss_().getSheetByName(name)) out.tables[name] = returnsRead_(name);
  });
  var orders = ss_().getSheetByName('OnlineOrders');
  if (orders) {
    var last = orders.getLastRow();
    out.tables.OnlineOrders = last > 1 ? orders.getRange(2, 1, last - 1, 13).getValues() : [];
  }
  return out;
}

function backupHash_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var n = b < 0 ? b + 256 : b;
    return ('0' + n.toString(16)).slice(-2);
  }).join('');
}

function backupWriteJson_(kind) {
  var data = backupData_();
  var canonical = JSON.stringify(data);
  var payload = {
    app: 'marvels-pos-backup',
    format: 1,
    kind: kind,
    generatedAt: new Date().toISOString(),
    sha256: backupHash_(canonical),
    bytes: canonical.length,
    counts: {
      products: (data.tables.Products || []).length,
      sales: (data.tables.Sales || []).length,
      saleItems: (data.tables.SaleItems || []).length,
      stockMovements: (data.tables.StockMovements || []).length,
      settings: (data.tables.Settings || []).length
    },
    data: data
  };
  var folder = backupSubfolder_(kind);
  var stamp = Utilities.formatDate(new Date(), tz_(), kind === 'monthly' ? 'yyyy-MM' : 'yyyy-MM-dd');
  var prefix = kind === 'weekly' ? 'Marvels-POS-W-' : kind === 'monthly' ? 'Marvels-POS-M-' : 'Marvels-POS-';
  if (kind === 'manual') prefix = 'Marvels-POS-manual-';
  var name = prefix + stamp + '-' + new Date().getTime() + '.json';
  var file = folder.createFile(name, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);
  return { fileId: file.getId(), name: name, url: file.getUrl(), sha256: payload.sha256, counts: payload.counts, generatedAt: payload.generatedAt };
}

function backupSpreadsheetCopy_(kind) {
  var folder = backupSubfolder_(kind);
  var stamp = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  var copy = DriveApp.getFileById(ss_().getId()).makeCopy('Marvels POS - ' + kind + ' - ' + stamp, folder);
  return { fileId: copy.getId(), name: copy.getName(), url: copy.getUrl() };
}

function backupPrune_(kind) {
  var keep = BACKUP_RETENTION[kind] || 10;
  var folder = backupSubfolder_(kind);
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var file = it.next();
    files.push({ file: file, created: file.getDateCreated().getTime() });
  }
  files.sort(function (a, b) { return b.created - a.created; });
  files.slice(keep).forEach(function (x) { try { x.file.setTrashed(true); } catch (e) {} });
}

function backupRunUnlocked_(kind) {
  try {
    var json = backupWriteJson_(kind);
    var sheetCopy = backupSpreadsheetCopy_(kind);
    backupPrune_(kind);
    var props = backupProps_();
    props.setProperty('BACKUP_LAST_AT', json.generatedAt);
    props.setProperty('BACKUP_LAST_OK', 'true');
    props.deleteProperty('BACKUP_LAST_ERROR');
    props.setProperty('BACKUP_LAST_KIND', kind);
    props.setProperty('BACKUP_LAST_JSON_ID', json.fileId);
    props.setProperty('BACKUP_LAST_SHEET_ID', sheetCopy.fileId);
    return { ok: true, kind: kind, json: json, sheet: sheetCopy, message: 'Google Drive backup created successfully.' };
  } catch (e) {
    backupProps_().setProperty('BACKUP_LAST_OK', 'false');
    backupProps_().setProperty('BACKUP_LAST_ERROR', String(e && e.message || e));
    throw e;
  }
}
function backupRun_(kind) {
  return withLock_(function () { return backupRunUnlocked_(kind); });
}

function marvelsDailyBackup_() { backupRun_('daily'); }
function marvelsWeeklyBackup_() { backupRun_('weekly'); }
function marvelsMonthlyBackup_() { backupRun_('monthly'); }
function legacyBackupHandler_(suffix) { return ['fresh', 'mart', suffix].join(''); }

function backupSetup_() {
  try {
    var props = backupProps_();
    var root = backupRoot_();
    ScriptApp.getProjectTriggers().forEach(function (t) {
      var fn = t.getHandlerFunction();
      if (fn === 'marvelsDailyBackup_' || fn === 'marvelsWeeklyBackup_' || fn === 'marvelsMonthlyBackup_' || fn === legacyBackupHandler_('DailyBackup_') || fn === legacyBackupHandler_('WeeklyBackup_') || fn === legacyBackupHandler_('MonthlyBackup_')) ScriptApp.deleteTrigger(t);
    });
    var hour = 2;
    ScriptApp.newTrigger('marvelsDailyBackup_').timeBased().atHour(hour).everyDays(1).create();
    ScriptApp.newTrigger('marvelsWeeklyBackup_').timeBased().atHour(hour).everyWeeks(1).onWeekDay(ScriptApp.WeekDay.MONDAY).create();
    ScriptApp.newTrigger('marvelsMonthlyBackup_').timeBased().atHour(hour).onMonthDay(1).create();
    props.setProperty('BACKUP_FOLDER_ID', root.getId());
    props.setProperty('BACKUP_CONFIGURED', 'true');
    return { configured: true, folderUrl: root.getUrl(), message: 'Automatic daily, weekly and monthly Google Drive backups are enabled.' };
  } catch (e) {
    var message = String((e && e.message) || e);
    if (/authorization|permission|access denied|not have permission/i.test(message)) {
      throw new Error('Google Drive backup authorization is required. In the Apps Script editor, run authorize() once as the script owner, approve Drive access, then redeploy a new version.');
    }
    throw e;
  }
}

function backupStatus_() {
  var props = backupProps_();
  var folderUrl = '';
  var id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) {
    try { folderUrl = DriveApp.getFolderById(id).getUrl(); } catch (e) {}
  }
  var required = { marvelsDailyBackup_: false, marvelsWeeklyBackup_: false, marvelsMonthlyBackup_: false };
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      var fn = t.getHandlerFunction();
      if (Object.prototype.hasOwnProperty.call(required, fn)) required[fn] = true;
    });
  } catch (e) {}
  var triggersReady = Object.keys(required).every(function (fn) { return required[fn]; });
  var configured = props.getProperty('BACKUP_CONFIGURED') === 'true' && triggersReady && !!folderUrl;
  return {
    configured: configured,
    triggersReady: triggersReady,
    folderUrl: folderUrl,
    lastBackupAt: props.getProperty('BACKUP_LAST_AT') || null,
    lastBackupOk: props.getProperty('BACKUP_LAST_OK') === 'true' ? true : props.getProperty('BACKUP_LAST_OK') === 'false' ? false : null,
    lastBackupError: props.getProperty('BACKUP_LAST_ERROR') || '',
    lastBackupKind: props.getProperty('BACKUP_LAST_KIND') || '',
    retention: BACKUP_RETENTION
  };
}

function backupNow_(req) {
  return backupRun_(str_(req && req.kind, 20) || 'manual');
}

function backupVerify_() {
  var props = backupProps_();
  var id = props.getProperty('BACKUP_LAST_JSON_ID');
  if (!id) return { ok: false, message: 'No Google Drive backup has been created yet.' };
  try {
    var file = DriveApp.getFileById(id);
    var payload = JSON.parse(file.getBlob().getDataAsString());
    if (!['marvels-pos-backup', ['fresh', 'mart-pos-backup'].join('')].includes(payload.app) || !payload.data) throw new Error('Backup format is invalid.');
    var canonical = JSON.stringify(payload.data);
    var actual = backupHash_(canonical);
    var ok = actual === payload.sha256;
    if (!ok) throw new Error('Backup checksum does not match.');
    var counts = payload.counts || {};
    var actualCounts = {
      products: (payload.data.tables.Products || []).length,
      sales: (payload.data.tables.Sales || []).length,
      saleItems: (payload.data.tables.SaleItems || []).length,
      stockMovements: (payload.data.tables.StockMovements || []).length,
      settings: (payload.data.tables.Settings || []).length
    };
    Object.keys(actualCounts).forEach(function (k) { if (Number(counts[k]) !== actualCounts[k]) throw new Error('Backup record count mismatch for ' + k + '.'); });
    props.setProperty('BACKUP_LAST_OK', 'true');
    props.deleteProperty('BACKUP_LAST_ERROR');
    return { ok: true, message: 'Latest Google Drive JSON backup passed checksum and record-count verification.', generatedAt: payload.generatedAt, counts: actualCounts, fileUrl: file.getUrl() };
  } catch (e) {
    props.setProperty('BACKUP_LAST_OK', 'false');
    props.setProperty('BACKUP_LAST_ERROR', String(e && e.message || e));
    return { ok: false, message: String(e && e.message || e) };
  }
}

function auditHash_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { var n = b < 0 ? b + 256 : b; return ('0' + n.toString(16)).slice(-2); }).join('');
}

function auditAppend_(req) {
  var actor = authSession_(String(req.authToken || ''));
  if (!actor) throw new Error('Authentication required or session expired. Sign in again.');
  var e = req.event || {};
  var rows = readTable_('AuditLog');
  var prev = rows.length ? String(rows[rows.length - 1].hash || '') : 'GENESIS';
  var item = {
    id: str_(e.id, 80) || Utilities.getUuid(), at: new Date().toISOString(),
    actorId: actor.id, actorName: actor.name, role: actor.role, deviceId: str_(req.deviceId, 120),
    action: str_(e.action, 120), module: str_(e.module, 80), detail: str_(e.detail, 500), entity: str_(e.entity, 120),
    level: str_(e.level, 20) || 'info', prevHash: prev
  };
  if (!item.action) throw new Error('Audit action is required.');
  item.hash = auditHash_([item.id,item.at,item.actorId,item.actorName,item.role,item.deviceId,item.action,item.module,item.detail,item.entity,item.level,item.prevHash].join('\\n'));
  appendRows_('AuditLog', [item]);
  return { auditId: item.id, hash: item.hash };
}

function backupRestore_(req) {
  var fileId = str_(req && req.fileId, 120);
  if (!fileId) throw new Error('Choose a backup file first.');
  var payload = JSON.parse(DriveApp.getFileById(fileId).getBlob().getDataAsString());
  if (!['marvels-pos-backup', ['fresh', 'mart-pos-backup'].join('')].includes(payload.app) ||
      !payload.data || payload.data.app !== 'marvels-pos' && payload.data.app !== ['fresh', 'mart'].join('')) {
    throw new Error('Invalid Marvels POS backup.');
  }
  if (backupHash_(JSON.stringify(payload.data)) !== payload.sha256) throw new Error('Backup checksum does not match; restore aborted.');
  var tables = payload.data.tables;
  // Validate before any writes. Older backups leave extension settings unchanged.
  var extensionRegistry = Object.prototype.hasOwnProperty.call(payload.data,'extensionRegistry') ?
    extValidate(payload.data.extensionRegistry) : null;
  if (!tables || typeof tables !== 'object' || Array.isArray(tables)) throw new Error('Invalid backup tables.');
  if ('PcComponentSpecs' in tables) pcSpecRegistry(tables.PcComponentSpecs);
  var required = ['Products','Sales','SaleItems','StockMovements','Settings','Staff'];
  required.forEach(function (name) {
    if (!Array.isArray(tables[name])) throw new Error('Backup is missing ' + name + '; restore aborted.');
  });
  var schemas = {};
  Object.keys(SCHEMA).forEach(function (name) {
    if (name !== 'AuthSessions' && name !== 'InvoiceShares') schemas[name] = SCHEMA[name];
  });
  Object.keys(PROCUREMENT_SCHEMA).forEach(function (name) { schemas[name] = PROCUREMENT_SCHEMA[name]; });
  Object.keys(RETURNS_SCHEMA).forEach(function (name) { schemas[name] = RETURNS_SCHEMA[name]; });
  Object.keys(schemas).forEach(function (name) {
    if (!(name in tables)) return; // Older backups cannot replace tables they never captured.
    if (!Array.isArray(tables[name]) || tables[name].some(function (r) {
      return !r || typeof r !== 'object' || Array.isArray(r) || !schemas[name].some(function (c) { return Object.prototype.hasOwnProperty.call(r, c[0]); });
    })) throw new Error('Invalid backup table ' + name + '.');
  });
  if ('OnlineOrders' in tables && (!Array.isArray(tables.OnlineOrders) ||
      tables.OnlineOrders.some(function (r) { return !Array.isArray(r) || (r.length !== 11 && r.length !== 13); }))) {
    throw new Error('Invalid online orders backup.');
  }
  if (!tables.Staff.some(function (r) { return r.active && r.role === 'admin' && r.pinHash; })) {
    throw new Error('Backup must contain an active administrator.');
  }
  return withLock_(function () {
    // Snapshot under the same lock as the restore. A failed snapshot prevents any changes.
    var pre = backupRunUnlocked_('manual'), restored = 0;
    // Never restore bearer credentials. Invalidate current sessions and shared links.
    ['AuthSessions','InvoiceShares'].forEach(function (name) {
      readTable_(name).forEach(function (r) {
        if (!r.revoked) { r.revoked = true; writeRow_(name, r._row, r); }
      });
    });
    Object.keys(schemas).forEach(function (name) {
      if (!(name in tables)) return;
      var cols = schemas[name];
      var sh = SCHEMA[name] ? sheet_(name) : PROCUREMENT_SCHEMA[name] ? procurementSetupSheet_(name) : returnsSetupSheet_(name);
      var last = sh.getLastRow(), rows = tables[name];
      if (last > 1) sh.getRange(2, 1, last - 1, cols.length).clearContent();
      if (rows.length) {
        var need = rows.length + 1;
        if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows() + 200);
        sh.getRange(2, 1, rows.length, cols.length).setValues(rows.map(function (r) {
          return cols.map(function (c) { return toCell_(r[c[0]], c[1]); });
        }));
        restored += rows.length;
      }
    });
    if ('OnlineOrders' in tables) {
      var orders = shopOrdersSheet_(), last = orders.getLastRow(), rows = tables.OnlineOrders;
      if (last > 1) orders.getRange(2, 1, last - 1, 13).clearContent();
      if (rows.length) {
        if (orders.getMaxRows() < rows.length + 1) orders.insertRowsAfter(orders.getMaxRows(), rows.length + 201 - orders.getMaxRows());
        orders.getRange(2, 1, rows.length, 13).setValues(rows.map(function(r){return r.length===11?r.concat(['',false]):r;}));
        restored += rows.length;
      }
    }
    if(ss_().getSheetByName('PriceQuotes')) readTable_('PriceQuotes').forEach(function(q){if(q.status!=='withdrawn'){q.status='withdrawn';writeRow_('PriceQuotes',q._row,q);}});
    if (extensionRegistry) PropertiesService.getScriptProperties().setProperty('MARVELS_EXTENSIONS_V1',JSON.stringify(extensionRegistry));
    SpreadsheetApp.flush();
    return { ok: true, restoredRows: restored, preRestoreBackup: pre.json, message: 'Restore completed. All active sessions and invoice links were invalidated.' };
  });
}

const EXT_API = 1;
const EXT_CATALOG = Object.freeze([
  Object.freeze({id:"stock-overview", type:"plugin", version:"1.1.0", apiVersion:1, title:"Stock Overview", description:"A compact stock health card on the dashboard.", capabilities:Object.freeze(["inventory.summary"]), hooks:Object.freeze(["dashboard.summary"])}),
  Object.freeze({id:"ledger", type:"theme", version:"1.0.0", apiVersion:1, title:"Ledger", description:"A restrained, high-contrast workspace with crisp borders.", capabilities:Object.freeze(["ui.theme"]), hooks:Object.freeze(["theme.tokens"])})
]);
function extCheckCatalog(catalog = EXT_CATALOG) {
  const seen = new Set();
  const allowed = {"dashboard.summary":"inventory.summary","theme.tokens":"ui.theme"};
  for (const m of catalog) {
    if (!m || !/^[a-z][a-z0-9-]{1,47}$/.test(m.id) || seen.has(m.id) ||
        !["plugin","theme"].includes(m.type) || m.apiVersion !== EXT_API ||
        !/^\d+\.\d+\.\d+$/.test(m.version) || !Array.isArray(m.hooks) ||
        !m.hooks.length || !Array.isArray(m.capabilities) ||
        m.hooks.some(h => !Object.prototype.hasOwnProperty.call(allowed,h) || !m.capabilities.includes(allowed[h])) ||
        m.capabilities.some(c => !m.hooks.some(h => allowed[h] === c)) ||
        (m.type === "theme" && (m.hooks.length !== 1 || m.hooks[0] !== "theme.tokens")) ||
        (m.type === "plugin" && m.hooks.includes("theme.tokens"))) throw new Error("Invalid extension manifest.");
    seen.add(m.id);
  }
  return true;
}
extCheckCatalog();
function extManifest(id) {
  return EXT_CATALOG.find(m => m.id === id) || null;
}
function extEmpty() {
  return {schema:1, entries:{}, retained:{}, activeTheme:null};
}
function extObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function extData(id, version, data) {
  if (!extObject(data)) throw new Error("Invalid extension data.");
  const keys = Object.keys(data);
  if (id === "stock-overview" && (version === "1.1.0" || version === "1.0.0")) {
    const key = version === "1.0.0" ? "includeZero" : "showZero";
    if (keys.length !== 1 || keys[0] !== key || typeof data[key] !== "boolean") throw new Error("Invalid stock overview preferences.");
    return {[key]:data[key]};
  }
  if (id === "ledger" && version === "1.0.0" && keys.length === 0) return {};
  throw new Error("Unsupported extension version or data.");
}
function extValidate(state) {
  if (!extObject(state) || state.schema !== 1 || !extObject(state.entries) || !extObject(state.retained)) throw new Error("Unsupported extension registry.");
  const entries = {}, retained = {};
  for (const id of Object.keys(state.entries)) {
    const m = extManifest(id), e = state.entries[id];
    if (!m || !extObject(e) || typeof e.enabled !== "boolean") throw new Error("Invalid installed extension.");
    const data = extData(id, e.version, e.data);
    // An older installed version is suspended until an administrator upgrades it.
    entries[id] = {version:e.version, enabled:e.enabled && e.version === m.version, data};
  }
  for (const id of Object.keys(state.retained)) {
    const e = state.retained[id];
    if (!extManifest(id) || !extObject(e) || Object.prototype.hasOwnProperty.call(entries,id)) throw new Error("Invalid retained extension.");
    retained[id] = {version:e.version, data:extData(id,e.version,e.data)};
  }
  let theme = state.activeTheme;
  if (theme && entries[theme] && !entries[theme].enabled && entries[theme].version !== extManifest(theme)?.version) theme = null;
  if (theme !== null && (!extManifest(theme) || extManifest(theme).type !== "theme" || !entries[theme]?.enabled)) throw new Error("Invalid active theme.");
  return {schema:1, entries, retained, activeTheme:theme};
}
function extMigrate(id, version, data) {
  const m = extManifest(id);
  const clean = extData(id,version,data);
  if (version === m.version) return {version,data:clean};
  if (id === "stock-overview" && version === "1.0.0" && m.version === "1.1.0") {
    return {version:"1.1.0",data:{showZero:clean.includeZero}};
  }
  throw new Error("No supported migration.");
}
function extApply(original, request) {
  const s = extValidate(original);
  if (!extObject(request)) throw new Error("Invalid extension request.");
  const {id, operation} = request, m = extManifest(id);
  if (!m) throw new Error("Unknown extension.");
  const e = s.entries[id];
  if (operation === "install") {
    if (e) throw new Error("Extension already installed.");
    const prior = s.retained[id];
    const migrated = prior ? extMigrate(id,prior.version,prior.data) : {version:m.version,data:id === "stock-overview" ? {showZero:false} : {}};
    s.entries[id] = {...migrated, enabled:false};
    delete s.retained[id];
  } else {
    if (!e) throw new Error("Extension is not installed.");
    if (operation === "upgrade") {
      if (e.enabled) throw new Error("Disable extension before upgrading.");
      Object.assign(e,extMigrate(id,e.version,e.data));
    } else if (operation === "enable") {
      if (e.version !== m.version) throw new Error("Upgrade extension first.");
      e.enabled = true;
    } else if (operation === "disable") {
      e.enabled = false;
      if (s.activeTheme === id) s.activeTheme = null;
    } else if (operation === "activate") {
      if (m.type !== "theme" || !e.enabled) throw new Error("Enable the theme first.");
      s.activeTheme = id;
    } else if (operation === "configure") {
      if (e.version !== m.version) throw new Error("Upgrade extension first.");
      e.data = extData(id,e.version,request.data);
    } else if (operation === "uninstall") {
      if (!["keep","delete"].includes(request.retention)) throw new Error("Choose data retention.");
      if (request.retention === "keep") s.retained[id] = {version:e.version,data:e.data};
      else delete s.retained[id];
      delete s.entries[id];
      if (s.activeTheme === id) s.activeTheme = null;
    } else throw new Error("Unknown extension operation.");
  }
  return extValidate(s);
}
function extPublic(state) {
  const s = extValidate(state);
  return {enabled:Object.keys(s.entries).filter(id => s.entries[id].enabled), activeTheme:s.activeTheme,
    preferences:s.entries["stock-overview"]?.enabled ? s.entries["stock-overview"].data : null};
}
function extHookAllowed(id, hook, capability, status) {
  const m = extManifest(id);
  return !!(m && status?.enabled?.includes(id) && m.hooks.includes(hook) && m.capabilities.includes(capability));
}

// Shared validation for browser and Apps Script. No executable component data.
function pcSpecFields(slot) {
  var fields={cpu:["socket","watts"],board:["socket","memory","form"],ram:["memory"],
    gpu:["watts"],psu:["watts"],case:["form"]};
  if (!Object.prototype.hasOwnProperty.call(fields,slot)) throw new Error("Unsupported component slot.");
  return fields[slot];
}
function pcSpecNormalize(slot, input) {
  var fields=pcSpecFields(slot), result={};
  if (!input || typeof input!=="object" || Array.isArray(input) ||
      Object.keys(input).some(function(k){return fields.indexOf(k)<0;})) throw new Error("Invalid component specifications.");
  fields.forEach(function(field){
    var raw=input[field];
    if (field==="watts") {
      if ((typeof raw!=="number" && typeof raw!=="string") || !/^\d+$/.test(String(raw))) throw new Error("Invalid power value.");
      var n=Number(raw);
      if (!Number.isInteger(n) || n<1 || n>5000) throw new Error("Power must be from 1 to 5000 W.");
      result[field]=n;
    } else {
      if (typeof raw!=="string") throw new Error("Complete all component specifications.");
      var value=raw.trim().toUpperCase();
      if (field==="socket" && !/^[A-Z0-9][A-Z0-9 -]{0,23}$/.test(value)) throw new Error("Invalid socket.");
      if (field==="memory" && ["DDR4","DDR5"].indexOf(value)<0) throw new Error("Invalid memory type.");
      if (field==="form" && ["ITX","MATX","ATX","EATX"].indexOf(value)<0) throw new Error("Invalid form factor.");
      result[field]=field==="form" && value==="MATX"?"mATX":value;
    }
  });
  return result;
}
function pcSpecIdentity(request, products) {
  var id=Number(request.productId), slot=String(request.slot||"");
  pcSpecFields(slot);
  if (!Number.isSafeInteger(id) || id<1 || typeof request.sku!=="string" || !request.sku || request.sku.length>40)
    throw new Error("Invalid component identity.");
  var product=products.filter(function(p){return Number(p.id)===id && p.sku===request.sku && p.isActive===true;})[0];
  if (!product) throw new Error("Component product changed or is unavailable.");
  return {productId:id,sku:request.sku,slot:slot};
}
function pcSpecRead(rows, identity) {
  var row=rows.filter(function(r){return Number(r.productId)===identity.productId && r.slot===identity.slot;})[0];
  if (!row) return {revision:0,specs:null};
  var revision=Number(row.revision);
  if (!Number.isSafeInteger(revision) || revision<1) throw new Error("Invalid component revision.");
  if (row.sku!==identity.sku) return {revision:revision,specs:null};
  var specs=typeof row.specs==="string"?JSON.parse(row.specs):row.specs;
  return {revision:revision,specs:pcSpecNormalize(identity.slot,specs)};
}
function pcSpecNext(rows, identity, request) {
  var current=pcSpecRead(rows,identity);
  if (!Number.isSafeInteger(request.revision) || request.revision!==current.revision)
    throw new Error("Component specifications changed. Reload and review before saving.");
  return {productId:identity.productId,sku:identity.sku,slot:identity.slot,
    revision:current.revision+1,specs:JSON.stringify(pcSpecNormalize(identity.slot,request.specs))};
}
function pcSpecRegistry(rows) {
  if (!Array.isArray(rows) || rows.length>10000) throw new Error("Invalid component registry.");
  var seen={};
  return rows.map(function(r){
    if (!r || !Number.isSafeInteger(r.productId) || r.productId<1 || typeof r.sku!=="string" ||
        !r.sku || r.sku.length>40 || !Number.isSafeInteger(r.revision) || r.revision<1)
      throw new Error("Invalid component registry entry.");
    pcSpecFields(r.slot);
    var key=r.productId+":"+r.slot;
    if (seen[key]) throw new Error("Duplicate component registry entry.");
    seen[key]=true;
    var specs=typeof r.specs==="string"?JSON.parse(r.specs):r.specs;
    return {productId:r.productId,sku:r.sku,slot:r.slot,revision:r.revision,specs:JSON.stringify(pcSpecNormalize(r.slot,specs))};
  });
}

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

/** Marvels POS — returns & exchanges extension. */
var RETURNS_VERSION = '1.0.0';
var RETURNS_SCHEMA = {
  Returns: [['id','n'],['returnNo','s'],['createdAt','d'],['invoiceNo','s'],['saleId','n'],['customerName','s'],['type','s'],['settlementMethod','s'],['refundAmount','n'],['difference','n'],['status','s'],['itemCount','n'],['reason','s']],
  ReturnItems: [['id','n'],['returnId','n'],['invoiceNo','s'],['originalSaleItemId','n'],['productId','n'],['sku','s'],['name','s'],['unit','s'],['qty','n'],['unitPrice','n'],['taxRate','n'],['replacementProductId','n'],['replacementSku','s'],['replacementName','s'],['replacementQty','n'],['replacementPrice','n'],['replacementTaxRate','n'],['reason','s']],
  ReturnsSyncLog: [['opId','s'],['appliedAt','d'],['ok','b'],['message','s']]
};
if (typeof ACTIONS !== 'undefined') {
  ACTIONS.returnsBootstrap = returnsBootstrap_;
  ACTIONS.returnsCreate = function (r) { return withLock_(function () { return returnsCreate_(r); }); };
  ACTIONS.returnsSync = function (r) { return withLock_(function () { return returnsSync_(r); }); };
}
function returnsSetupSheet_(name) { var ss=ss_(),sh=ss.getSheetByName(name)||ss.insertSheet(name),cols=RETURNS_SCHEMA[name]; if(sh.getLastRow()===0){sh.getRange(1,1,1,cols.length).setValues([cols.map(function(c){return c[0];})]).setFontWeight('bold').setBackground('#2563eb').setFontColor('#ffffff');sh.setFrozenRows(1);}else{var have=sh.getRange(1,1,1,cols.length).getValues()[0];for(var i=0;i<cols.length;i++)if(!have[i])sh.getRange(1,i+1).setValue(cols[i][0]).setFontWeight('bold').setBackground('#2563eb').setFontColor('#ffffff');}return sh; }
function returnsRead_(name){var sh=returnsSetupSheet_(name),cols=RETURNS_SCHEMA[name],last=sh.getLastRow();if(last<2)return[];var vals=sh.getRange(2,1,last-1,cols.length).getValues(),out=[];vals.forEach(function(row,i){var o={_row:i+2};cols.forEach(function(c,j){var v=row[j];if(c[1]==='n')v=Number(v)||0;else if(c[1]==='b')v=v===true||String(v).toLowerCase()==='true';else if(c[1]==='d')v=v?new Date(v).toISOString():null;else v=v==null?'':String(v);o[c[0]]=v;});if(name==='ReturnsSyncLog'||o.id>0)out.push(o);});return out;}
function returnsAppend_(name,objs){if(!objs.length)return;var sh=returnsSetupSheet_(name),cols=RETURNS_SCHEMA[name];sh.getRange(sh.getLastRow()+1,1,objs.length,cols.length).setValues(objs.map(function(o){return cols.map(function(c){var v=o[c[0]];if(c[1]==='n')return Number(v)||0;if(c[1]==='b')return!!v;if(c[1]==='d')return v?new Date(v):'';return v==null?'':String(v);});}));}
function returnsStr_(v,n){return String(v==null?'':v).trim().slice(0,n||200);}
function returnsNum_(v){var n=Number(v);return isFinite(n)?n:0;}
function returnsR2_(n){return Math.round((Number(n)||0)*100)/100;}
function returnsR3_(n){return Math.round((Number(n)||0)*1000)/1000;}
function returnsBootstrap_(req){
  var records=returnsRead_('Returns'), items=returnsRead_('ReturnItems');
  if(req._actor.role==='cashier'){
    var zone=businessTz_(), today=Utilities.formatDate(new Date(),zone,'yyyy-MM-dd'), allowed=Object.create(null);
    records=records.filter(function(r){
      if(Utilities.formatDate(new Date(r.createdAt),zone,'yyyy-MM-dd')!==today)return false;
      allowed[r.id]=true;
      return true;
    });
    items=items.filter(function(i){return allowed[i.returnId];});
  }
  return {version:RETURNS_VERSION,returns:records,returnItems:items};
}
function returnsCreate_(req){
  var invoiceNo=returnsStr_(req.invoiceNo,40);if(!invoiceNo)throw new Error('Invoice number is required');
  var salesRows=findRows_('Sales','invoiceNo',invoiceNo);if(!salesRows.length)throw new Error('Invoice '+invoiceNo+' not found');
  var sale=readRow_('Sales',salesRows[0]);if(sale.status==='voided')throw new Error('A voided invoice cannot be returned');
  var input=Array.isArray(req.items)?req.items:[];if(!input.length)throw new Error('Select at least one item');if(input.length>MAX_CART_LINES)throw new Error('Too many return lines');
  var existing=returnsRead_('ReturnItems'),bySaleItem={};existing.forEach(function(x){if(String(x.invoiceNo).toLowerCase()===invoiceNo.toLowerCase())bySaleItem[x.originalSaleItemId]=(bySaleItem[x.originalSaleItemId]||0)+returnsR3_(x.qty);});
  var saleItems=itemsForSale_(sale.id),byId={};saleItems.forEach(function(x){byId[x.id]=x;});
  var iso=new Date().toISOString(),type=req.type==='exchange'?'exchange':'return',returnedValue=0,replacementValue=0,prepared=[];
  var products=readTable_('Products'), batches=readTable_('StockBatches');
  var batchesById=new Map(), trackedProducts=new Set(), allocationsByItem=new Map(), touchedBatches=new Map(), touchedAllocations=new Map();
  batches.forEach(function(batch){
    batchesById.set(batch.id,batch);
    trackedProducts.add(batch.productId);
  });
  readTable_('SaleBatchAllocations').forEach(function(allocation){
    if (!byId[allocation.saleItemId]) return;
    if (!allocationsByItem.has(allocation.saleItemId)) allocationsByItem.set(allocation.saleItemId,[]);
    allocationsByItem.get(allocation.saleItemId).push(allocation);
  });
  var replacementDemand=new Map();
  // Plan the whole transaction before writing stock or return history.
  input.forEach(function(x){
    var original=byId[Number(x.originalSaleItemId)];
    if(!original)throw new Error('Original sale item not found');
    var qty=returnsR3_(x.qty),already=Number(bySaleItem[original.id]||0),remaining=returnsR3_(Number(original.qty)-already);
    if(!(qty>0)||qty>remaining)throw new Error(original.name+': return quantity exceeds the remaining returnable quantity ('+remaining+')');
    bySaleItem[original.id]=returnsR3_(already+qty);
    var product=resolveProduct_(products,original.productId,original.sku);
    if(!product)throw new Error('Returned product '+original.name+' no longer exists');
    var allocations=allocationsByItem.get(original.id)||[];
    if(allocations.length || trackedProducts.has(product.id)){
      var needed=qty;
      allocations.forEach(function(allocation){
        if(!needed)return;
        var batch=batchesById.get(allocation.batchId);
        if(!batch||batch.productId!==product.id)throw new Error('The original stock batch could not be restored.');
        var available=returnsR3_(allocation.quantity-allocation.returnedQuantity);
        if(available<0)throw new Error('Invalid original batch allocation.');
        var take=Math.min(needed,available);
        if(!take)return;
        allocation.returnedQuantity=returnsR3_(allocation.returnedQuantity+take);
        batch.quantity=returnsR3_(batch.quantity+take);
        needed=returnsR3_(needed-take);
        touchedBatches.set(batch.id,batch);
        touchedAllocations.set(allocation.id,allocation);
      });
      if(needed)throw new Error('The original batch allocation is missing or incomplete.');
    }
    var goodsSubtotal=returnsNum_(sale.subtotal)-returnsNum_(sale.deliveryData ? (deliveryRead_(sale.deliveryData)||{}).fee : 0);
    var discountRatio=goodsSubtotal>0?Math.min(1,Math.max(0,returnsNum_(sale.discount)/goodsSubtotal)):0;
    var tax=returnsNum_(original.taxRate),unitPrice=returnsNum_(original.price)*(1-discountRatio);
    returnedValue+=qty*unitPrice*(1+tax/100);
    var replacement=null,replacementQty=returnsR3_(x.replacementQty);
    if(type==='exchange'){
      replacement=resolveProduct_(products,x.replacementProductId,x.replacementSku);
      if(!replacement)throw new Error('Replacement product not found');
      if(trackedProducts.has(replacement.id))throw new Error('Complete a return and a separate sale for expiry-tracked replacement stock.');
      if(!(replacementQty>0))throw new Error('Enter a replacement quantity for '+replacement.name);
      var demand=returnsR3_((replacementDemand.get(replacement.id)||0)+replacementQty);
      if(returnsNum_(replacement.stock)<demand)throw new Error('Not enough stock for '+replacement.name);
      replacementDemand.set(replacement.id,demand);
      replacementValue+=replacementQty*returnsNum_(replacement.price)*(1+returnsNum_(replacement.taxRate)/100);
    }
    prepared.push({original:original,qty:qty,replacement:replacement,replacementQty:replacementQty,unitPrice:unitPrice,taxRate:tax});
  });
  var difference=type==='exchange'?returnsR2_(replacementValue-returnedValue):returnsR2_(-returnedValue),settlement=['cash','card','upi'].indexOf(req.settlementMethod)>=0?req.settlementMethod:'cash';
  var returnId=returnsRead_('Returns').reduce(function(m,r){return Math.max(m,Number(r.id)||0);},0)+1,returnNo='RET-'+Utilities.formatDate(new Date(),tz_(),'yyyyMMdd')+'-'+String(returnId).padStart(5,'0');
  var rec={id:returnId,returnNo:returnNo,createdAt:iso,invoiceNo:invoiceNo,saleId:sale.id,customerName:returnsStr_(sale.customerName,80),type:type,settlementMethod:settlement,refundAmount:difference<0?Math.abs(difference):0,difference:difference,status:'Completed',itemCount:prepared.length,reason:returnsStr_(req.reason,120)};
  var nextItem=returnsRead_('ReturnItems').reduce(function(m,r){return Math.max(m,Number(r.id)||0);},0),rows=[],moves=[],nextMove=lastId_('StockMovements');
  prepared.forEach(function(x){var p=resolveProduct_(products,x.original.productId,x.original.sku);if(!p)throw new Error('Returned product '+x.original.name+' no longer exists');p.stock=returnsR3_(p.stock+x.qty);p.updatedAt=iso;moves.push(movement_(++nextMove,p,x.qty,'return',returnNo,iso));rows.push({id:++nextItem,returnId:returnId,invoiceNo:invoiceNo,originalSaleItemId:x.original.id,productId:p.id,sku:p.sku,name:p.name,unit:p.unit,qty:x.qty,unitPrice:x.unitPrice,taxRate:x.taxRate,replacementProductId:x.replacement?x.replacement.id:0,replacementSku:x.replacement?x.replacement.sku:'',replacementName:x.replacement?x.replacement.name:'',replacementQty:x.replacementQty,replacementPrice:x.replacement?x.replacement.price:0,replacementTaxRate:x.replacement?x.replacement.taxRate:0,reason:returnsStr_(req.reason,120)});writeRow_('Products',p._row,p);if(x.replacement){var rp=resolveProduct_(products,x.replacement.id,x.replacement.sku);rp.stock=returnsR3_(rp.stock-x.replacementQty);rp.updatedAt=iso;writeRow_('Products',rp._row,rp);moves.push(movement_(++nextMove,rp,-x.replacementQty,'exchange',returnNo,iso));}});
  touchedBatches.forEach(function(batch){writeRow_('StockBatches',batch._row,batch);});
  touchedAllocations.forEach(function(allocation){writeRow_('SaleBatchAllocations',allocation._row,allocation);});
  returnsAppend_('Returns',[rec]);returnsAppend_('ReturnItems',rows);appendRows_('StockMovements',moves);SpreadsheetApp.flush();return{returnRecord:rec,returnItems:rows,settlementText:difference>0?'Collect '+difference:difference<0?'Refund '+Math.abs(difference):'No balance due'};
}
function returnsSync_(req){var ops=Array.isArray(req.ops)?req.ops.slice(0,50):[],log=returnsRead_('ReturnsSyncLog'),seen={};log.forEach(function(x){seen[x.opId]=x;});var results=[];ops.forEach(function(op){var id=returnsStr_(op&&op.opId,64);if(!id){results.push({opId:'',ok:false,error:'Missing opId'});return;}if(seen[id]){results.push({opId:id,ok:seen[id].ok,duplicate:true,error:seen[id].message||undefined});return;}var res;try{res=returnsCreate_(op.payload||{})||{};res.ok=true;}catch(e){res={ok:false,error:String(e&&e.message||e)};}res.opId=id;returnsAppend_('ReturnsSyncLog',[{opId:id,appliedAt:new Date().toISOString(),ok:res.ok,message:res.error||''}]);seen[id]={ok:res.ok,message:res.error||''};results.push(res);});SpreadsheetApp.flush();return{results:results,version:RETURNS_VERSION};}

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

// Public catalog and order requests. Orders are reviewed in the POS before billing.
function shopConfig_() {
  var raw = {};
  try { raw = JSON.parse(settingsMap_().onlineStoreConfig || '{}'); } catch (_) {}
  return { enabled: raw.enabled === true, all: raw.all === true,
    ids: Array.isArray(raw.ids) ? raw.ids.map(Number) : [],
    whatsappNumber: /^\d{8,15}$/.test(String(raw.whatsappNumber||'')) ? String(raw.whatsappNumber) : '',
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
    if (stock > 0) products.push({ id:p.id, name:p.name, sku:p.sku, hsn:p.hsn, category:p.category, price:p.price, unit:p.unit,
      stock:stock, imageUrl: /^https:\/\//i.test(p.imageUrl || '') ? p.imageUrl : '' });
  });
  return { name:c.name, whatsappNumber:c.whatsappNumber, customerLogin:shopPortalEnabled_(), whatsappAvailable:waAvailable_(), products:products };
}
function shopOrdersSheet_() {
  var ss = ss_(), sh = ss.getSheetByName('OnlineOrders');
  if (!sh) {
    sh = ss.insertSheet('OnlineOrders');
    sh.appendRow(['Order ID','Request ID','Created','Customer','Phone','Address','Items JSON','Total','Status','Customer ID','Invoice','Email','Marketing consent']);
  }
  if (sh.getLastColumn()<11) sh.getRange(1,10,1,2).setValues([['Customer ID','Invoice']]);
  if (sh.getLastColumn()<13) sh.getRange(1,12,1,2).setValues([['Email','Marketing consent']]);
  return sh;
}
function shopText_(v, max) {
  var s = String(v || '').trim().slice(0,max);
  // Prevent spreadsheet formula injection.
  return /^[=+@\-\t\r]/.test(s) ? "'" + s : s;
}
function shopOrderEmail_(value, consent) {
  var email=String(value||'').trim().toLowerCase();
  if(email && (email.length>160 || !/^[a-z0-9][^\s@]*@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Enter a valid email address.');
  if(consent===true && !email) throw new Error('Enter an email address to opt in.');
  return email;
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
    var name=shopText_(customer?customer.name:r.name,80), phone=customer?String(customer.phone||'').replace(/\D/g,''):String(r.phone||'').trim(), address=shopText_(r.address,300);
    if (!name || !/^\d{7,15}$/.test(phone) || !address) throw new Error('Enter name, phone and address.');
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
    var email=shopOrderEmail_(r.email,r.marketingConsent);
    sh.appendRow([id,requestId,new Date(),name,shopText_(phone,24),address,JSON.stringify(items),Math.round(total*100)/100,'Pending',customer?customer.id:'','',email,r.marketingConsent===true]);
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
  if(r.operation==='summary') {
    var cfg=shopConfig_(), sh=ss_().getSheetByName('OnlineOrders'), rows=sh?sh.getDataRange().getValues().slice(1):[];
    return {enabled:cfg.enabled,pending:rows.filter(function(x){return x[8]==='Pending';}).length,
      quotes:rows.filter(function(x){return x[8]==='Quote requested';}).length};
  }
  return withLock_(function() {
    if (r.operation==='config') {
      var c=r.config || {};
      if (!Array.isArray(c.ids) || c.ids.length>10000) throw new Error('Invalid product selection.');
      var wa=String(c.whatsappNumber||'');
      if(wa && !/^\d{8,15}$/.test(wa)) throw new Error('Enter a WhatsApp number with country code, using digits only.');
      var value=JSON.stringify({enabled:c.enabled===true,all:c.all===true,ids:c.ids.map(Number).filter(function(n){return n>0 && Number.isInteger(n);}),name:String(c.name||'Marvels Store').slice(0,80),whatsappNumber:wa});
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
      for(var i=1;i<data.length;i++) if(String(data[i][0])===String(r.orderId) && (data[i][8]==='Pending' || data[i][8]==='Quote requested')) {
        sheet.getRange(i+1,9).setValue(r.status); data[i][8]=r.status; break;
      }
    }
    return { config:shopConfig_(), orders:data.slice(1).reverse().slice(0,200).map(function(x){
      var items=[]; try {items=JSON.parse(x[6]);} catch(_) {}
      return {id:String(x[0]),created:String(x[2]),name:String(x[3]),phone:String(x[4]),address:String(x[5]),items:items,total:Number(x[7]),status:String(x[8]),customerId:String(x[9]||''),invoiceNo:String(x[10]||''),email:String(x[11]||''),marketingConsent:x[12]===true};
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
    var cfg=requireBillConfig_(), token='gw-'+Utilities.getUuid()+Utilities.getUuid();
    appendRows_('InvoiceShares',[{tokenHash:authSha_(token),invoiceNo:invoice,kind:'receipt',
      expiresAt:new Date(Date.now()+86400000).toISOString(),revoked:false}]);
    return {token:token,merchant:cfg.merchant};
  });
}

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
  var cfg=requireBillConfig_(), token='gw-'+Utilities.getUuid()+Utilities.getUuid();
  appendRows_('InvoiceShares',[{tokenHash:authSha_(token),invoiceNo:invoice,kind:'receipt',
    expiresAt:new Date(Date.now()+86400000).toISOString(),revoked:false}]);
  return 'https://bill.marvels.pro/#'+cfg.merchant+'/'+token;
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
      requireBillConfig_();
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
      lastOp:r.lastOp || '', createdAt:r.createdAt, updatedAt:r.updatedAt,
      billingContext:restaurantJson_(r.billingContext,{}), _row:r._row};
  });
}
function restaurantPublic_(r) {
  var copy=Object.assign({},r); delete copy._row; delete copy.lastOp; return copy;
}
function restaurantWrite_(r) {
  var row={id:r.id,table:r.table,status:r.status,version:r.version,
    lines:JSON.stringify(r.lines),sent:JSON.stringify(r.sent),tickets:JSON.stringify(r.tickets),
    invoiceNo:r.invoiceNo || '',lastOp:r.lastOp || '',createdAt:r.createdAt,updatedAt:r.updatedAt,
    billingContext:JSON.stringify(r.billingContext || {})};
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
function restaurantBillingContext_(raw) {
  raw=raw || {};
  var type=raw.discountType==='percent' || raw.discountType==='amount' ? raw.discountType : 'none';
  var value=Number(raw.discountValue) || 0;
  if (!isFinite(value) || value<0 || (type==='percent' && value>100)) throw new Error('Invalid discount.');
  return {discountType:type,discountValue:type==='none'?0:r2_(value),
    customerName:str_(raw.customerName,80),customerPhone:str_(raw.customerPhone,24),
    customerAddress:str_(raw.customerAddress,300)};
}
// Queue only the preparation delta. The caller writes the order after a successful checkout.
function restaurantQueuePaid_(r, actor) {
  var changes=restaurantChanges_(r.lines,r.sent);
  if (!changes.length) return false;
  if (r.tickets.length>=30) throw new Error('Ticket limit reached for this order. Review kitchen tickets before payment.');
  var id=authSha_('auto-kitchen:'+r.id).slice(0,32);
  if (r.tickets.some(function(t){return t.id===id;})) throw new Error('Kitchen ticket already exists. Refresh the order.');
  r.tickets.push({id:id,at:new Date().toISOString(),actor:actor || '',changes:changes,
    kitchenStatus:'queued',kitchenRevision:0,kitchenEvents:[]});
  r.sent={}; r.lines.forEach(function(l){r.sent[l.productId]={qty:l.qty,name:l.name};});
  return true;
}
function restaurantManage_(req) {
  var cfg=tableServiceConfig_(settingsMap_().pluginTableService || '{"enabled":false,"tables":[]}');
  if (String(req.operation || '').indexOf('reservation.')===0) return restaurantReservation_(req,cfg);
  var op=String(req.operation || ''), orders=restaurantRead_();
  // Draft quotes never write an order. Draft settlement validates and pays under the same lock.
  var counter=op==='settleCounter';
  var draft=op==='quoteDraft' || op==='settleDraft' || counter;
  if (draft) op=op==='quoteDraft'?'quote':'settle';
  if (op==='list') {
    var open=orders.filter(function(o){return o.status==='open';});
    var recent=orders.filter(function(o){return o.status!=='open';})
      .sort(function(a,b){return String(b.updatedAt).localeCompare(String(a.updatedAt));}).slice(0,20);
    return {orders:open.concat(recent).map(restaurantPublic_)};
  }
  if (op==='kitchen.list') return kitchenList_(orders,req);
  if (op==='kitchen.update') return kitchenUpdate_(orders,req);
  var id=restaurantId_(req.id), opId=restaurantId_(req.operationId || req.id);
  var r=orders.find(function(o){return o.id===id;});
  if (counter && (!/^counter-[a-zA-Z0-9-]{20,40}$/.test(id) || (r && r.table!=='Counter')))
    throw new Error('Invalid counter order.');
  if ((op==='save' || draft) && !r) {
    if (!cfg.enabled) throw new Error('Table Service is paused. Enable it to start new orders.');
    if (Number(req.version)!==0) throw new Error('Order changed. Refresh and try again.');
    if (!counter && (/^[\s]*[=+@-]/.test(String(req.table)) || cfg.tables.indexOf(req.table)<0 || orders.some(function(o){return o.status==='open' && o.table===req.table;})))
      throw new Error('This table already has an open order or is unavailable. Refresh the table list.');
    var now=new Date().toISOString();
    r={id:id,table:counter?'Counter':req.table,status:'open',version:0,lines:[],sent:{},tickets:[],createdAt:now,updatedAt:now};
  } else if (!r) throw new Error('Order not found. Refresh the table list.');
  // Reconcile a checkout that succeeded before the order status was saved.
  if (r.status==='open') {
    var prior=findRows_('Sales','clientRef','restaurant:'+r.id);
    if (prior.length) {
      var sale=readRow_('Sales',prior[0]);
      // Recover the actual paid lines if checkout succeeded before the order write.
      r.lines=itemsForSale_(sale.id).filter(function(l){return l.productId>0;})
        .map(function(l){return {productId:l.productId,qty:l.qty,name:l.name};});
      if (!r.lines.length) throw new Error('Paid invoice items need administrator recovery.');
      var recoveredQueued=restaurantQueuePaid_(r,req._actor.name);
      r.invoiceNo=sale.invoiceNo; r.status='paid'; r.version++;
      r.updatedAt=new Date().toISOString(); restaurantWrite_(r);
      if (op==='settle') return {order:restaurantPublic_(r),invoiceNo:r.invoiceNo,kitchenQueued:recoveredQueued};
      throw new Error('This order was already settled. Refresh the table list.');
    }
  }
  if ((op==='save' || op==='cancelWithTicket') && r.lastOp===opId) return {order:restaurantPublic_(r)};
  if (op==='ticket' && r.tickets.some(function(t){return t.id===opId;})) return {order:restaurantPublic_(r)};
  if (op==='settle' && r.status==='paid') return {order:restaurantPublic_(r),invoiceNo:r.invoiceNo};
  if (r.status!=='open') throw new Error('This order is already closed.');
  if (Number(req.version)!==r.version) throw new Error('Another counter changed this order. Refresh before editing.');
  if (!counter && cfg.tables.indexOf(r.table)<0) throw new Error('This table is no longer configured.');
  if (op==='save' || draft) {
    var products=readTable_('Products'), next=restaurantLines_(req.lines,products);
    next.forEach(function(l){
      var prior=r.lines.find(function(x){return x.productId===l.productId;});
      var p=products.find(function(x){return Number(x.id)===l.productId;});
      if(l.qty>(prior ? prior.qty : 0) && cfg.menuCategories.indexOf(p.category)<0)
        throw new Error('This item is not in the restaurant menu. Refresh the menu.');
    });
    r.lines=next;
    if (req.billingContext) r.billingContext=restaurantBillingContext_(req.billingContext);
  }
  if (op==='save') {
    r.lastOp=opId;
  } else if (op==='ticket') {
    var changes=restaurantChanges_(r.lines,r.sent);
    if (!changes.length) throw new Error('There are no changes to send to the kitchen.');
    if (r.tickets.length>=30) throw new Error('Ticket limit reached for this order.');
    r.tickets.push({id:opId,at:new Date().toISOString(),actor:req._actor.name,changes:changes,kitchenStatus:'queued',kitchenRevision:0,kitchenEvents:[]});
    r.sent={}; r.lines.forEach(function(l){r.sent[l.productId]={qty:l.qty,name:l.name};});
  } else if (op==='cancelWithTicket') {
    authRequireRole_(req,'manager');
    var reversals=restaurantChanges_([],r.sent);
    if (reversals.length && r.tickets.length>=30) throw new Error('Ticket limit reached for this order.');
    if (reversals.length) r.tickets.push({id:opId,at:new Date().toISOString(),actor:req._actor.name,
      changes:reversals,kitchenStatus:'queued',kitchenRevision:0,kitchenEvents:[]});
    r.lines=[]; r.sent={}; r.status='cancelled'; r.lastOp=opId;
  } else if (op==='cancel') {
    authRequireRole_(req,'manager');
    if (r.lines.length || Object.keys(r.sent).length) throw new Error('Remove all items and send kitchen cancellations first.');
    r.status='cancelled';
  } else if (op==='quote' || op==='settle') {
    if (!r.lines.length) throw new Error('Add at least one item before payment.');
    var products=readTable_('Products'), checked=restaurantLines_(r.lines,products);
    var lines=checked.map(function(l){
      var p=products.find(function(p){return Number(p.id)===l.productId;});
      return {price:p.price,qty:l.qty,taxRate:p.taxRate};
    });
    var discountType = req.discountType === 'percent' || req.discountType === 'amount' ? req.discountType : 'none';
    var discountValue = Number(req.discountValue) || 0;
    var totals=calcTotals_(lines,discountType,discountValue);
    if (op==='quote') return {total:totals.total,subtotal:totals.subtotal,tax:totals.tax,
      splitLines:checked.map(function(l,i){return {productId:l.productId,name:l.name,qty:l.qty,price:lines[i].price,taxRate:lines[i].taxRate};})};
    if (!isFinite(Number(req.expectedTotal)) || r2_(Number(req.expectedTotal))!==r2_(totals.total))
      throw new Error('Prices changed. Review the updated total before settlement.');
    var method=String(req.paymentMethod || '');
    if (['cash','card','upi','split'].indexOf(method)<0) throw new Error('Choose a payment method.');
    // Build the ticket in memory before charging, so capacity errors cannot occur after payment.
    var kitchenQueued=restaurantQueuePaid_(r,req._actor.name);
    var result=checkout_({items:checked.map(function(l){return {productId:l.productId,qty:l.qty};}),
      paymentMethod:method,amountPaid:req.amountPaid,splitSpec:req.splitSpec,gstSupply:req.gstSupply,
      discountType:discountType,discountValue:discountValue,customerName:req.customerName,
      customerPhone:req.customerPhone,customerAddress:req.customerAddress,whatsappConsent:req.whatsappConsent===true,
      tableService:{table:r.table},clientRef:'restaurant:'+r.id,_actor:req._actor}, counter?'counter':true);
    r.status='paid'; r.invoiceNo=result.sale.invoiceNo;
  } else throw new Error('Unknown restaurant operation.');
  r.version++; r.updatedAt=new Date().toISOString();
  restaurantWrite_(r);
  return {order:restaurantPublic_(r),invoiceNo:r.invoiceNo || '',kitchenQueued:typeof kitchenQueued!=='undefined' && kitchenQueued};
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
    if (!cfg.enabled) throw new Error('Table Service is paused. Existing reservations can be cancelled.');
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


function splitPlan_(total, lines, spec) {
  const cents = Math.round((Number(total) + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 100000000000) throw Error("Invalid bill total for splitting.");
  if (!spec || !["equal","items","custom"].includes(spec.mode) || !Array.isArray(spec.parts) ||
      spec.parts.length < 2 || spec.parts.length > 10) throw Error("Choose 2 to 10 shares.");
  const parts = spec.parts.map(p => {
    if (!p || !["cash","card","upi"].includes(p.method)) throw Error("Choose a payment method for every share.");
    return {method:p.method,cents:0};
  });
  if (spec.mode === "equal") {
    const base = Math.floor(cents / parts.length), extra = cents % parts.length;
    parts.forEach((p,i) => {p.cents=base+(i<extra?1:0);});
  } else if (spec.mode === "custom") {
    parts.forEach((p,i) => {
      const n=spec.parts[i].cents;
      if (!Number.isSafeInteger(n) || n < 1) throw Error("Enter a valid amount for every share.");
      p.cents=n;
    });
  } else {
    if (!Array.isArray(lines) || !lines.length) throw Error("Missing order items.");
    const byId=new Map();
    lines.forEach(l => {
      const id=Number(l.productId), qty=Number(l.qty), price=Number(l.price), tax=Number(l.taxRate)||0;
      if (!Number.isSafeInteger(id) || id<1 || byId.has(id) || !Number.isInteger(qty) || qty<1 ||
          !Number.isFinite(price) || price<0 || !Number.isFinite(tax) || tax<0 || tax>100)
        throw Error("Invalid order item.");
      byId.set(id,{qty,used:0,weight:price*(1+tax/100)});
    });
    const weights=parts.map((p,i) => {
      const raw=spec.parts[i].items;
      if (!Array.isArray(raw) || raw.length>40) throw Error("Assign items to each share.");
      const seen=new Set(); let weight=0;
      p.items=raw.map(item => {
        const id=Number(item.productId), qty=Number(item.qty), l=byId.get(id);
        if (!l || seen.has(id) || !Number.isInteger(qty) || qty<1) throw Error("Invalid item allocation.");
        seen.add(id); l.used+=qty;
        if (l.used>l.qty) throw Error("An item was assigned more than once.");
        weight+=l.weight*qty;
        return {productId:id,qty};
      });
      return weight;
    });
    if ([...byId.values()].some(l=>l.used!==l.qty)) throw Error("Assign every item quantity exactly once.");
    const sum=weights.reduce((a,b)=>a+b,0);
    if (!(sum>0)) throw Error("Cannot split a zero-value order by item.");
    const raw=weights.map(w=>cents*w/sum);
    parts.forEach((p,i)=>{p.cents=Math.floor(raw[i]);});
    let left=cents-parts.reduce((a,p)=>a+p.cents,0);
    const rank=raw.map((v,i)=>({i,frac:v-Math.floor(v)})).sort((a,b)=>b.frac-a.frac||a.i-b.i);
    for (let j=0;j<left;j++) parts[rank[j].i].cents++;
  }
  if (parts.some(p=>p.cents<1) || parts.reduce((a,p)=>a+p.cents,0)!==cents)
    throw Error("Shares must be positive and add up to the bill total.");
  return {mode:spec.mode,parts};
}

function splitStored_(raw,total) {
  try {
    const s=typeof raw==="string"?JSON.parse(raw):raw;
    const cents=Math.round((Number(total)+Number.EPSILON)*100);
    if (!s || !["equal","items","custom"].includes(s.mode) || !Array.isArray(s.parts) ||
        s.parts.length<2 || s.parts.length>10 || !Number.isSafeInteger(cents) || cents<1) return null;
    let sum=0;
    const parts=s.parts.map(p=>{
      if (!p || !["cash","card","upi"].includes(p.method) || !Number.isSafeInteger(p.cents) || p.cents<1) throw Error();
      sum+=p.cents;
      const out={method:p.method,cents:p.cents};
      if (s.mode==="items") {
        if (!Array.isArray(p.items) || p.items.length>40) throw Error();
        out.items=p.items.map(i=>{
          if (!Number.isSafeInteger(i.productId) || i.productId<1 || !Number.isInteger(i.qty) || i.qty<1 || i.qty>99) throw Error();
          return {productId:i.productId,qty:i.qty};
        });
      }
      return out;
    });
    return sum===cents?{mode:s.mode,parts}:null;
  } catch (_) {return null;}
}

function splitCheckoutPlan_(total,lines,spec) {
  const split=splitPlan_(total,lines,spec);
  const expected=spec.expectedCents;
  if(!Array.isArray(expected) || expected.length!==split.parts.length ||
     split.parts.some((p,i)=>p.cents!==expected[i]))
    throw Error("Split amounts changed. Review the shares before recording payment.");
  return split;
}

/* Kitchen board projections use the existing order ticket history. */
function kitchenTicketView_(order,ticket) {
  var status=ticket.kitchenStatus || (order.status==='open'?'queued':'ready');
  return {orderId:order.id,table:order.table,id:ticket.id,at:ticket.at,
    changes:ticket.changes || [],status:status,revision:Number(ticket.kitchenRevision)||0,
    updatedAt:ticket.kitchenUpdatedAt || ticket.at};
}
function kitchenList_(orders,req) {
  var offset=Number(req.offset || 0);
  if (!Number.isSafeInteger(offset) || offset<0 || offset>1000000) throw new Error('Invalid kitchen page.');
  var since=Date.now()-24*60*60*1000, rows=[];
  orders.forEach(function(order){
    order.tickets.forEach(function(ticket){
      var row=kitchenTicketView_(order,ticket);
      if (row.status!=='ready' || new Date(row.updatedAt).getTime()>=since) rows.push(row);
    });
  });
  var rank={queued:0,preparing:1,ready:2};
  rows.sort(function(a,b){return (rank[a.status]-rank[b.status]) ||
    String(a.at).localeCompare(String(b.at)) || a.id.localeCompare(b.id);});
  return {tickets:rows.slice(offset,offset+100),nextOffset:offset+100<rows.length?offset+100:null};
}
function kitchenUpdate_(orders,req) {
  var orderId=restaurantId_(req.id), ticketId=restaurantId_(req.ticketId), opId=restaurantId_(req.operationId);
  var order=orders.find(function(o){return o.id===orderId;});
  if (!order) throw new Error('Kitchen order not found.');
  var ticket=order.tickets.find(function(t){return t.id===ticketId;});
  if (!ticket) throw new Error('Kitchen ticket not found.');
  var events=Array.isArray(ticket.kitchenEvents)?ticket.kitchenEvents:[];
  var previous=events.find(function(e){return e.id===opId;});
  if (previous) {
    if (previous.status!==req.status) throw new Error('Kitchen operation ID was reused.');
    return {ticket:kitchenTicketView_(order,ticket)};
  }
  var view=kitchenTicketView_(order,ticket);
  if (!Number.isSafeInteger(Number(req.revision)) || Number(req.revision)!==view.revision)
    throw new Error('This ticket changed at another station. Refresh the board.');
  var allowed={queued:'preparing',preparing:'ready'};
  if (!allowed[view.status] || allowed[view.status]!==req.status) throw new Error('Invalid kitchen status change.');
  ticket.kitchenStatus=req.status; ticket.kitchenRevision=view.revision+1;
  ticket.kitchenUpdatedAt=new Date().toISOString();
  ticket.kitchenEvents=events.concat([{id:opId,status:req.status,at:ticket.kitchenUpdatedAt,actor:req._actor.name}]);
  restaurantWrite_(order);
  return {ticket:kitchenTicketView_(order,ticket)};
}

function extensionRead_() {
  var raw = PropertiesService.getScriptProperties().getProperty('MARVELS_EXTENSIONS_V1');
  return raw ? extValidate(JSON.parse(raw)) : extEmpty();
}
function extensionStatus_() {
  return {status:extPublic(extensionRead_())};
}
function extensionManage_(req) {
  authRequireRole_(req,'admin');
  if (req.operation === 'list') return {registry:extensionRead_()};
  return withLock_(function() {
    var next = extApply(extensionRead_(),req);
    PropertiesService.getScriptProperties().setProperty('MARVELS_EXTENSIONS_V1',JSON.stringify(next));
    return {registry:next};
  });
}

function pcSpecsRead_(req) {
  var identity=pcSpecIdentity(req,readTable_('Products'));
  return pcSpecRead(readTable_('PcComponentSpecs'),identity);
}
function pcSpecsSave_(req) {
  authRequireRole_(req,'admin');
  var identity=pcSpecIdentity(req,readTable_('Products'));
  var rows=readTable_('PcComponentSpecs');
  var next=pcSpecNext(rows,identity,req);
  var prior=rows.filter(function(r){return Number(r.productId)===identity.productId && r.slot===identity.slot;})[0];
  if(prior) writeRow_('PcComponentSpecs',prior._row,next);
  else appendRows_('PcComponentSpecs',[next]);
  SpreadsheetApp.flush();
  return {revision:next.revision,specs:JSON.parse(next.specs)};
}/* Customer links: bearer tokens are hashed at rest, never accepted as staff credentials. */
function invoiceShareSale_(req) {
  var actor=authRequireRole_(req,'cashier');
  var hit=getSale_({invoiceNo:str_(req.invoiceNo,120),_actor:actor});
  if(!hit.sale || !hit.items.length) throw new Error('Invoice is not synchronized yet.');
  return hit;
}
function billConfig_(){
  var p=PropertiesService.getScriptProperties(), merchant=p.getProperty('BILL_MERCHANT'), key=p.getProperty('BILL_SIGNING_KEY');
  if(!merchant && (!key || /^[a-f0-9]{64}$/.test(key)))return null;
  if(!merchant||!/^[a-z0-9-]{2,48}$/.test(merchant)||!key||!/^[a-f0-9]{64}$/.test(key))throw new Error('Check invoice gateway configuration.');
  return {merchant:merchant,key:key};
}
function requireBillConfig_(){
  var cfg=billConfig_();
  if(!cfg)cfg=ensureBillConfig_();
  return cfg;
}
// Only a validated installation or an authenticated share request calls this.
// Persist the signing key before registration so retries preserve the identity.
// Administrative recovery for an installation whose first registration failed.
// Status never returns the signing key or the deployment URL.
function billGatewayManage_(req) {
  authRequireRole_(req,'admin');
  if (req.operation==='retry') {
    requireBillConfig_();
  } else if (req.operation!=='status') throw new Error('Unknown gateway operation.');
  return { configured:!!billConfig_() };
}
function ensureBillConfig_() {
  var existing=billConfig_();
  if(existing)return existing;
  var p=PropertiesService.getScriptProperties(), lock=LockService.getScriptLock();
  lock.waitLock(25000);
  var key;
  try {
    existing=billConfig_();
    if(existing)return existing;
    key=p.getProperty('BILL_SIGNING_KEY');
    if(!key) {
      key=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'').toLowerCase();
      if(!/^[a-f0-9]{64}$/.test(key))throw new Error('Key generation failed.');
      p.setProperty('BILL_SIGNING_KEY',key);
    }
    if(!/^[a-f0-9]{64}$/.test(key))throw new Error('Invalid gateway key.');
  } finally { lock.releaseLock(); }
  var url=ScriptApp.getService().getUrl();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(url||''))
    throw new Error('Deploy the Apps Script web app before sharing invoices.');
  try {
    var response=UrlFetchApp.fetch('https://bill.marvels.pro/register.php',{
      method:'post',contentType:'application/json',payload:JSON.stringify({deployment:url,key:key}),
      followRedirects:false,muteHttpExceptions:true
    });
    if(response.getResponseCode()!==200)throw new Error();
    var result=JSON.parse(response.getContentText());
    if(!result.ok||!/^m-[a-f0-9]{32}$/.test(result.merchant||''))throw new Error();
    lock.waitLock(25000);
    try {
      if(p.getProperty('BILL_SIGNING_KEY')!==key)throw new Error();
      var merchant=p.getProperty('BILL_MERCHANT');
      if(merchant&&merchant!==result.merchant)throw new Error();
      p.setProperty('BILL_MERCHANT',result.merchant);
      return {merchant:result.merchant,key:key};
    } finally { lock.releaseLock(); }
  } catch (_) { throw new Error('Invoice gateway setup is temporarily unavailable. Retry sharing.'); }
}
function billProvisionProof_(req) {
  if(typeof req.challenge!=='string'||!/^[a-f0-9]{64}$/.test(req.challenge))throw new Error();
  var url=ScriptApp.getService().getUrl();
  if(typeof req.deployment!=='string'||req.deployment!==url)throw new Error();
  var key=PropertiesService.getScriptProperties().getProperty('BILL_SIGNING_KEY');
  if(!key||!/^[a-f0-9]{64}$/.test(key))throw new Error();
  return authHex_(Utilities.computeHmacSha256Signature(
    ['bill-provision-v1',url,req.challenge].join('\n'),key,Utilities.Charset.UTF_8));
}
function gatewayInvoice_(r){
  var cfg=billConfig_();
  if(!cfg||r.merchant!==cfg.merchant||typeof r.timestamp!=='number'||!Number.isInteger(r.timestamp)||
    Math.abs(Date.now()/1000-r.timestamp)>60||typeof r.nonce!=='string'||!/^[a-f0-9]{32}$/.test(r.nonce)||
    typeof r.token!=='string'||!/^gw-[a-zA-Z0-9-]{32,150}$/.test(r.token)||
    typeof r.signature!=='string'||!/^[a-f0-9]{64}$/.test(r.signature))throw new Error('Invalid request');
  var body=[r.merchant,r.timestamp,r.nonce,r.token].join('\n');
  var mac=authHex_(Utilities.computeHmacSha256Signature(body,cfg.key,Utilities.Charset.UTF_8)), diff=0;
  for(var i=0;i<64;i++)diff|=mac.charCodeAt(i)^r.signature.charCodeAt(i);
  if(diff)throw new Error('Invalid request');
  withLock_(function(){
    var cache=CacheService.getScriptCache(), id='bill:'+r.nonce;
    if(cache.get(id))throw new Error('Duplicate');
    cache.put(id,'1',130);
  });
  return sharedInvoiceHtml_(r.token,true);
}
function createInvoiceShare_(req) {
  var hit=invoiceShareSale_(req);
  if(hit.sale.status!=='completed') throw new Error('Only completed invoices can be shared.');
  var hours=Number(req.hours);
  if([24,168,720].indexOf(hours)<0) throw new Error('Choose a valid expiry.');
  var kind=req.kind==='gst'?'gst':'receipt';
  authBudget_('issue:'+authSha_(String(req._actor.id)),60);
  var cfg=requireBillConfig_();
  if(req.gatewayVersion!==1)throw new Error('Refresh POS before sharing.');
  var token='gw-'+Utilities.getUuid()+Utilities.getUuid();
  var expires=new Date(Date.now()+hours*3600000).toISOString();
  appendRows_('InvoiceShares',[{tokenHash:authSha_(token),invoiceNo:hit.sale.invoiceNo,kind:kind,expiresAt:expires,revoked:false}]);
  return {token:token,expiresAt:expires,merchant:cfg?cfg.merchant:null};
}
function revokeInvoiceShares_(req) {
  var hit=invoiceShareSale_(req), count=0;
  readTable_('InvoiceShares').forEach(function(r){if(r.invoiceNo===hit.sale.invoiceNo&&!r.revoked){r.revoked=true;writeRow_('InvoiceShares',r._row,r);count++;}});
  return {revoked:count};
}
function invoiceDateTime_(value, zone) {
  var date=new Date(value);
  if(!isFinite(date.getTime()))return '—';
  zone=zone||'Asia/Kolkata';
  try{return Utilities.formatDate(date,zone,'dd MMM yyyy, hh:mm a')+' ('+zone+')';}
  catch(err){return Utilities.formatDate(date,'Asia/Kolkata','dd MMM yyyy, hh:mm a')+' (Asia/Kolkata)';}
}
function sharedInvoiceHtml_(token,signed) {
  if(!signed && /^gw-/.test(token))throw new Error('Gateway required');
  if(typeof token!=='string'||token.length<32||token.length>160||!/^[a-zA-Z0-9-]+$/.test(token))throw new Error('Invalid link');
  var hash=authSha_(token), rows=findRows_('InvoiceShares','tokenHash',hash);
  if(rows.length!==1)throw new Error('Invalid link');
  var link=readRow_('InvoiceShares',rows[0]);
  if(link.revoked||!(Date.parse(link.expiresAt)>Date.now()))throw new Error('Expired link');
  var hit=getSale_({invoiceNo:link.invoiceNo}), sale=hit.sale;
  if(!sale||sale.status!=='completed')throw new Error('Invoice unavailable');
  var settings=settingsMap_();
  var e=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var m=function(v){return e(settings.currency||'₹')+Number(v||0).toFixed(2);};
  var goodsSubtotal=Number(sale.subtotal||0)-Number(sale.delivery && sale.delivery.fee||0);
  var gst=link.kind==='gst', ratio=goodsSubtotal?sale.discount/goodsSubtotal:0;
  var theme=gst&&['classic','modern','minimal','emerald'].indexOf(settings.gstInvoiceTheme)>=0?settings.gstInvoiceTheme:'classic';
  var colors={classic:['#111827','#f3f4f6','#ffffff'],modern:['#1d4ed8','#dbeafe','#eff6ff'],minimal:['#374151','#ffffff','#ffffff'],emerald:['#065f46','#d1fae5','#ecfdf5']}[theme];
  var cg=0,sg=0,ig=0;
  var invoiceItems=hit.items.slice();
  if(sale.delivery && sale.delivery.fee) invoiceItems.push({name:'Delivery charge',qty:1,price:sale.delivery.fee,lineSubtotal:sale.delivery.fee,lineTax:sale.delivery.tax,hsn:sale.delivery.hsn,deliveryCharge:true});
  var lines=invoiceItems.map(function(i){var t=Math.round(i.lineTax*100);if(sale.gstSupply==='intra'){cg+=Math.floor(t/2);sg+=t-Math.floor(t/2);}else if(sale.gstSupply==='inter')ig+=t;
    return '<tr><td>'+e(i.name)+(gst&&i.hsn?'<br>HSN '+e(i.hsn):'')+'</td><td>'+e(i.qty)+'</td><td>'+m(i.price)+'</td><td>'+m(i.lineSubtotal*(i.deliveryCharge?1:1-ratio))+'</td><td>'+m(i.lineTax)+'</td></tr>';}).join('');
  var row=function(k,v){return '<p>'+e(k)+': <b>'+m(v)+'</b></p>';};
  var tax=(cg+sg+ig===Math.round(sale.tax*100)&&sale.gstSupply==='intra')?row('CGST',cg/100)+row('SGST',sg/100):(ig===Math.round(sale.tax*100)&&sale.gstSupply==='inter')?row('IGST',ig/100):row(settings.taxLabel||'Tax',sale.tax);
  var tracking=sale.delivery?'<section aria-label="Delivery tracking" style="border:1px solid #d1d5db;padding:12px;margin:16px 0;border-radius:8px"><h2>Delivery tracking</h2><p>Status: <b>'+e(({pending:'Pending',preparing:'Preparing',out:'Out for delivery',delivered:'Delivered'})[sale.delivery.status]||sale.delivery.status)+'</b></p>'+(sale.delivery.zoneName?'<p>Zone: '+e(sale.delivery.zoneName)+'</p>':'')+'<p>Refresh this page to see the latest status.</p></section>':'';
  return '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><style>body{font:15px Arial;color:#222;max-width:900px;margin:24px auto;padding:16px}header{border-bottom:3px solid '+colors[0]+';padding:12px;background:'+colors[2]+'}table{border-collapse:collapse;width:100%;margin-top:18px}th{background:'+colors[1]+';color:'+colors[0]+'}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}td{overflow-wrap:anywhere}h1{font-size:24px;color:'+colors[0]+'}.grand{background:'+colors[2]+';color:'+colors[0]+';padding:12px}.summary{text-align:right}.theme-minimal header{border-bottom-width:1px}.theme-emerald header{text-align:right}.theme-modern header{border-radius:4px}@media(max-width:480px){td,th{padding:5px;font-size:12px}}@media print{body{margin:0}tr{break-inside:avoid}thead{display:table-header-group}*{print-color-adjust:exact}}</style></head><body class="theme-'+theme+'"><header><h1>'+e(settings.storeName||'Store')+'</h1><p>'+e(settings.address||'')+'</p><p>'+e(settings.taxId||'')+'</p><h2>'+(gst?'GST Bill':'Receipt')+'</h2><p>'+e(sale.invoiceNo)+' · '+e(invoiceDateTime_(sale.createdAt,settings.invoiceTimezone))+'</p></header>'+tracking+'<table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Taxable value</th><th>Tax amount</th></tr></thead><tbody>'+lines+'</tbody></table><section class="summary">'+row('Subtotal',sale.subtotal)+row('Discount',sale.discount)+tax+'<h2 class="grand">Total: '+m(sale.total)+'</h2></section><p>Payment: '+e(sale.paymentMethod)+'</p>'+(sale.split ? sale.split.parts.map(function(p,i){return '<p>Share '+(i+1)+' · '+e(p.method)+': '+m(p.cents/100)+'</p>';}).join('') : '')+'<p>Use your browser print menu to save a copy.</p></body></html>';
}





// Price quotations
// Quotes never reserve stock, record payment, or create tax invoices.
function quoteTokenValid_(token) { return /^qt-[a-f0-9]{64}$/.test(String(token || '')); }
function quoteFind_(token) {
  if (!quoteTokenValid_(token)) throw new Error('Quote unavailable.');
  var rows=findRows_('PriceQuotes','tokenHash',authSha_(token));
  if (!rows.length) throw new Error('Quote unavailable.');
  var q=readRow_('PriceQuotes',rows[0]);
  if(q.status==='withdrawn' || new Date(q.expiresAt).getTime()<=Date.now()) throw new Error('Quote expired or withdrawn.');
  return q;
}
function quoteData_(q) {
  try { return JSON.parse(q.data || '{}'); } catch (_) { throw new Error('Quote unavailable.'); }
}
function quoteTotals_(lines, discountType, discountValue) {
  return calcTotals_(lines.map(function(l){return {price:l.price,qty:l.qty,taxRate:l.taxRate};}),discountType,discountValue);
}
function quotePublic_(q) {
  var d=quoteData_(q);
  var items=d.response?d.response.items:d.items;
  return {id:q.id,storeName:d.storeName,storeDetails:d.storeDetails||{},customerName:d.customerName||'',
    customerPhone:d.customerPhone||'',customerAddress:d.customerAddress||'',gstSupply:['intra','inter'].indexOf(d.gstSupply)>=0?d.gstSupply:'',createdAt:q.createdAt,
    currency:d.currency||'INR',expiresAt:q.expiresAt,status:q.status,
    items:items,discountType:d.discountType,discountValue:d.discountValue,totals:quoteTotals_(items,d.discountType,d.discountValue)};
}
// Human-readable reference only. Sharing continues to use the separate high-entropy token.
function quoteShortId_() {
  var alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  for(var attempt=0;attempt<12;attempt++) {
    var raw=Utilities.getUuid().replace(/-/g,''), n=parseInt(raw.slice(0,12)+raw.slice(13,14),16), code='';
    for(var i=0;i<10;i++) { code=alphabet.charAt(n%32)+code; n=Math.floor(n/32); }
    var id='QT-'+code.slice(0,5)+'-'+code.slice(5);
    if(!findRows_('PriceQuotes','id',id).length) return id;
  }
  throw new Error('Could not allocate a quotation reference. Please retry.');
}
function quoteManage_(r) {
  authRequireRole_(r,'cashier');
  return withLock_(function(){
    if(!ss_().getSheetByName('PriceQuotes')) ensureAll_();
    if(r.operation==='list') return {quotes:readTable_('PriceQuotes').slice(-100).reverse().map(function(q){
      var d=quoteData_(q);
      return {id:q.id,status:q.status,createdAt:q.createdAt,expiresAt:q.expiresAt,customerName:d.customerName||'',
        storeName:d.storeName,storeDetails:d.storeDetails||{},customerPhone:d.customerPhone||'',customerAddress:d.customerAddress||'',gstSupply:['intra','inter'].indexOf(d.gstSupply)>=0?d.gstSupply:'',
        items:d.items,discountType:d.discountType,discountValue:d.discountValue,response:d.response||null,
        responseTotals:d.response?quoteTotals_(d.response.items,d.discountType,d.discountValue):null,
        totals:quoteTotals_(d.items,d.discountType,d.discountValue)};
    })};
    if(r.operation==='create') {
      if(!quoteTokenValid_(r.token)) throw new Error('Invalid quote token.');
      var hash=authSha_(r.token), existing=findRows_('PriceQuotes','tokenHash',hash);
      if(existing.length) { var prior=readRow_('PriceQuotes',existing[0]); return {id:prior.id,quote:quotePublic_(prior)}; }
      if(!Array.isArray(r.items)||!r.items.length||r.items.length>50) throw new Error('Quotes support up to 50 items.');
      var products={}; readTable_('Products').forEach(function(p){products[p.id]=p;});
      var seen={}, items=r.items.map(function(l){
        var id=Number(l.id), qty=Number(l.qty), p=products[id];
        if(!p||!p.isActive||seen[id]||!isFinite(qty)||qty<=0||qty>9999||Math.abs(Math.round(qty*1000)-qty*1000)>0.000001) throw new Error('Invalid quote item.');
        seen[id]=true;
        return {id:id,sku:p.sku,name:p.name,unit:p.unit,price:Number(p.price),taxRate:Number(p.taxRate)||0,hsn:p.hsn||'',qty:qty};
      });
      var dt=['percent','amount'].indexOf(r.discountType)>=0?r.discountType:'none', dv=Number(r.discountValue)||0;
      if(!isFinite(dv)||dv<0||(dt==='percent'&&dv>100)) throw new Error('Invalid discount.');
      if(dt!=='none' && dv>0) authRequireRole_(r,'manager');
      var now=new Date(), id=quoteShortId_(), settings=settingsMap_();
      var phone=String(r.customerPhone||'').trim();
      if(!/^[0-9]{0,15}$/.test(phone)) throw new Error('Customer phone must contain digits only.');
      var data={storeName:str_(settings.storeName,80)||'Marvels POS',currency:/^[A-Z]{3}$/.test(settings.currency||'')?settings.currency:'INR',
        storeDetails:{address:str_(settings.address,300),phone:str_(settings.phone,40),taxId:str_(settings.taxId,30)},
        customerName:str_(r.customerName,80),customerPhone:phone,customerAddress:str_(r.customerAddress,300),gstSupply:['intra','inter'].indexOf(r.gstSupply)>=0?r.gstSupply:'',
        items:items,discountType:dt,discountValue:dv};
      var q={id:id,tokenHash:hash,status:'open',createdAt:now.toISOString(),
        expiresAt:new Date(now.getTime()+15*86400000).toISOString(),data:JSON.stringify(data)};
      appendRows_('PriceQuotes',[q]);
      return {id:id,quote:quotePublic_(q)};
    }
    var found=findRows_('PriceQuotes','id',str_(r.id,80));
    if(!found.length) throw new Error('Quote not found.');
    var q=readRow_('PriceQuotes',found[0]);
    if(r.operation==='withdraw') { q.status='withdrawn'; writeRow_('PriceQuotes',q._row,q); return {id:q.id}; }
    if(r.operation==='rotate') {
      if(!quoteTokenValid_(r.token)||q.status==='withdrawn'||new Date(q.expiresAt).getTime()<=Date.now()) throw new Error('Quote unavailable.');
      if(findRows_('PriceQuotes','tokenHash',authSha_(r.token)).length) throw new Error('Token already used.');
      q.tokenHash=authSha_(r.token); writeRow_('PriceQuotes',q._row,q); return {id:q.id};
    }
    throw new Error('Unknown quote operation.');
  });
}
function quoteRead_(r) { return quotePublic_(quoteFind_(r.token)); }
function quoteRespond_(r) {
  return withLock_(function(){
    var q=quoteFind_(r.token), d=quoteData_(q);
    if(!/^[a-f0-9]{32,64}$/.test(String(r.requestId||''))) throw new Error('Invalid response ID.');
    if(d.response && d.response.requestId===r.requestId) return {id:q.id};
    if(q.status!=='open') throw new Error('A response has already been sent. Contact the store.');
    if(!Array.isArray(r.items)||!r.items.length||r.items.length>d.items.length) throw new Error('Invalid selection.');
    var seen={}, selected=r.items.map(function(l){
      var id=Number(l.id), qty=Number(l.qty), p=d.items.filter(function(x){return x.id===id;})[0];
      if(!p||seen[id]||!isFinite(qty)||qty<=0||qty>9999||Math.abs(Math.round(qty*1000)-qty*1000)>0.000001) throw new Error('Invalid selection.');
      seen[id]=true; return Object.assign({},p,{qty:qty});
    });
    d.response={requestId:r.requestId,items:selected,name:str_(r.name,80),phone:str_(r.phone,24),note:str_(r.note,300),at:new Date().toISOString()};
    q.data=JSON.stringify(d);
    if(q.data.length>45000) throw new Error('Quote response is too large.');
    q.status='responded'; writeRow_('PriceQuotes',q._row,q);
    return {id:q.id};
  });
}
// Online storefront requests are leads, never sales or issued quotations.
function shopQuoteRequest_(r) {
  return withLock_(function(){
    var catalog=shopCatalog_(), sh=shopOrdersSheet_(), requestId=String(r.requestId||'');
    if(!/^[a-f0-9][a-f0-9-]{31,63}$/i.test(requestId)) throw new Error('Invalid request ID.');
    var rows=sh.getDataRange().getValues();
    for(var i=1;i<rows.length;i++) if(String(rows[i][1])===requestId) return {orderId:String(rows[i][0])};
    var name=shopText_(r.name,80), phone=String(r.phone||'').trim();
    if(!name || !/^\d{7,15}$/.test(phone)) throw new Error('Enter a name and contact phone.');
    if(!Array.isArray(r.items)||!r.items.length||r.items.length>50) throw new Error('Invalid selection.');
    var seen={}, total=0, items=r.items.map(function(l){
      var id=Number(l.id), qty=Number(l.qty), p=catalog.products.filter(function(x){return x.id===id;})[0];
      if(!p||seen[id]||!isFinite(qty)||qty<=0||qty>9999) throw new Error('An item is unavailable.');
      seen[id]=true; total=r2_(total+p.price*qty);
      return {id:id,name:p.name,qty:qty,price:p.price};
    });
    var id='WEB-Q-'+Utilities.getUuid();
    sh.appendRow([id,requestId,new Date(),name,shopText_(phone,24),shopText_(r.address,300),JSON.stringify(items),total,'Quote requested','','',shopOrderEmail_(r.email,false),false]);
    return {orderId:id};
  });
}



