/* Marvels POS service worker — makes the app installable and lets it start with no internet.
 * App files are pre-cached ("app shell"); your data lives in IndexedDB, not here.
 * Bump VERSION whenever any app-shell file changes. Updates are activated automatically. */
const VERSION = "marvels-storefront-v46";
const CACHE = `marvels-pos-${VERSION}`;
const FONT_CACHE = "marvels-pos-fonts";
const IMG_CACHE = "marvels-pos-images";
const ASSETS = [
  "css/dashboard-responsive-v35.css",
  "js/quote-document.js", "js/digits.js", "js/storefront-theme.js", "js/data/showroom-quotes.js", "quote.html", "js/quote-public.js",
  "js/data/demo-catalog.js", "js/demo-catalog-ui.js",
  "js/kitchen-print.js", "css/kitchen-print.css",
  "js/pro-settings-editors.js", "css/pro-settings-editors.css",
  "js/restaurant-kitchen.js", "css/restaurant-kitchen.css",
  "js/data/split-billing.js", "js/split-payment-ui.js",
  "js/data/pos-table-orders.js",
  "js/restaurant-reservations.js", "js/restaurant-ui.js", "css/restaurant.css",
  "js/pin-input.js",
  "js/data/industry-controls.js", "js/industry-controls-ui.js", "js/data/industry-reports.js", "js/industry-report-ui.js", "js/device-warranty-ui.js", "js/data/device-warranty.js", "js/device-units-ui.js", "js/data/device-units.js", "js/industry-studio.js", "css/industry-studio.css",
  "js/clothing-ui.js", "js/data/clothing-variants.js", "js/data/table-service.js", "js/table-service-ui.js",
  "index.html", "manifest.webmanifest", "css/styles.css", "css/pos-fixes.css", "css/custom-select.css", "css/procurement.css", "css/returns.css", "css/cash-drawer.css", "css/eod-closing.css", "css/audit-log.css", "css/low-stock.css", "css/reports.css", "css/loyalty.css", "css/staff.css",
  "storefront.html", "js/storefront-ui.js", "storefront-visit-v42.html", "storefront-visit-v43.html", "storefront-visit-v46.html", "industry-preview/js/showroom-storefront-v46.js", "industry-preview/js/showroom-boot-v46.js", "industry-preview/js/showroom-storefront-v44.js", "industry-preview/js/showroom-boot-v44.js", "industry-preview/js/showroom-storefront-v43.js", "industry-preview/js/showroom-boot-v43.js", "industry-preview/js/showroom-storefront-v42.js", "industry-preview/js/showroom-boot-v42.js", "js/data/plugins.js", "js/delivery-ui.js", "vendor/jsQR.js", "vendor/qrcode.js", "apps-script/Code.gs",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png",
  "js/app.js", "js/approval.js", "js/analytics.js", "js/barcode.js", "js/custom-select.js", "js/procurement-router.js", "js/procurement.js", "js/returns-exchanges.js", "js/cash-drawer.js", "js/eod-closing.js", "js/audit-log.js", "js/low-stock.js", "js/reports.js", "js/loyalty.js", "js/staff.js", "js/customers.js", "js/ux-standards.js", "js/installation.js", "js/i18n.js", "js/performance.js",
  "js/dashboard.js", "js/inventory.js", "js/labels.js", "js/media.js", "js/pos.js", "js/pwa.js", "js/qr.js", "js/receipt.js", "js/invoice-share.js", "js/invoice-docx.js", "js/invoice-logo.js", "js/invoice-pdf.js", "js/gst-bill.js", "js/sales.js", "js/scanner.js", "js/settings.js", "js/bill-gateway-settings.js", "js/store.js", "js/theme.js", "js/transfer.js", "js/ui.js",
  "js/data/stock-batches.mjs", "js/data/backend.js", "js/data/engine.js", "js/data/folder-backup.js", "js/data/hybrid-adapter.js", "js/data/idb.js", "js/data/logic.js", "js/data/tax-master.js", "js/data/tax-catalogue.js", "js/data/local-adapter.js", "js/data/sample.js", "js/data/sheets-adapter.js",
];
const scopeUrl = new URL(self.registration.scope);
const INDEX_URL = new URL("index.html", scopeUrl).href;
self.addEventListener("install", (event) => { self.skipWaiting(); event.waitUntil((async () => { const cache=await caches.open(CACHE); const results=await Promise.allSettled(ASSETS.map(async a=>{const req=new Request(new URL(a,scopeUrl),{cache:"reload"});const res=await fetch(req);if(!res.ok)throw new Error(`${a} → HTTP ${res.status}`);await cache.put(req,res);}));try{const req=new Request(new URL("data/marvels-hsn-catalogue.json",scopeUrl),{cache:"reload"});const res=await fetch(req);if(res.ok)await cache.put(req,res);}catch{}const failed=results.filter(r=>r.status==="rejected").map(r=>r.reason&&r.reason.message);if(failed.length)console.warn("[Marvels POS] not available offline:",failed);if(!(await cache.match(INDEX_URL)))throw new Error("index.html could not be cached"); })()); });
const LEGACY_CACHE_PREFIX = ["fresh", "mart-pos-"].join("");
self.addEventListener("activate",(event)=>{event.waitUntil((async()=>{const keys=await caches.keys();const hadPreviousAppCache=keys.some(k=>k.startsWith(LEGACY_CACHE_PREFIX)&&!k.endsWith("-fonts")&&!k.endsWith("-images"));await Promise.all(keys.filter(k=>k.startsWith(LEGACY_CACHE_PREFIX)).map(k=>caches.delete(k)));await Promise.all(keys.filter(k=>k.startsWith("marvels-pos-")&&k!==CACHE&&k!==FONT_CACHE&&k!==IMG_CACHE).map(k=>caches.delete(k)));await self.clients.claim();if(hadPreviousAppCache){const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});await Promise.all(windows.filter(client=>client.url.startsWith(scopeUrl.href)).map(client=>(typeof client.navigate==="function"?client.navigate(client.url).catch(()=>null):null)));}})());});
self.addEventListener("message",event=>{if(event.data&&event.data.type==="SKIP_WAITING")self.skipWaiting();if(event.data&&event.data.type==="VERSION"&&event.ports[0])event.ports[0].postMessage(VERSION);});
self.addEventListener("fetch",event=>{const req=event.request;if(req.method!=="GET")return;const url=new URL(req.url);if(url.origin===self.location.origin&&(url.pathname===new URL("showroom.html",scopeUrl).pathname||url.pathname.startsWith(new URL("industry-preview/",scopeUrl).pathname)))return;if(url.origin===self.location.origin&&url.pathname.startsWith(scopeUrl.pathname)){if(req.mode==="navigate" && url.pathname===new URL("storefront-visit-v39.html",scopeUrl).pathname){return;}if(req.mode==="navigate"){event.respondWith(caches.open(CACHE).then(cache=>cache.match(INDEX_URL)).then(hit=>hit||fetch(req)));return;}event.respondWith(caches.open(CACHE).then(cache=>cache.match(req,{ignoreSearch:true})).then(hit=>hit||fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));}return res;})));return;}if(req.destination==="image"&&url.origin!==self.location.origin){event.respondWith(caches.open(IMG_CACHE).then(async cache=>{const hit=await cache.match(req);if(hit)return hit;try{const res=await fetch(req);if(res.ok||res.type==="opaque")cache.put(req,res.clone());return res;}catch(e){return Response.error();}}));return;}if(url.hostname==="fonts.googleapis.com"||url.hostname==="fonts.gstatic.com"){event.respondWith(caches.open(FONT_CACHE).then(async cache=>{const hit=await cache.match(req);const refresh=fetch(req).then(res=>{if(res.ok||res.type==="opaque")cache.put(req,res.clone());return res;}).catch(()=>hit);return hit||refresh;}));}});

