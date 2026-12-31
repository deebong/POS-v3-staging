// Fixed, reviewed design presets. No user CSS or executable code is accepted.
export const storeThemes={
  grocery:{name:"Market",brand:"#19734d",ink:"#173c2d",bg:"#f2f6e9",layout:"market"},
  oil:{name:"Mill",brand:"#90601d",ink:"#3d2b15",bg:"#f8efdb",layout:"editorial"},
  cosmetics:{name:"Atelier",brand:"#9c4878",ink:"#43283b",bg:"#faedf3",layout:"gallery"},
  clothing:{name:"Runway",brand:"#574581",ink:"#241d38",bg:"#f1edf7",layout:"gallery"},
  drone:{name:"Flight",brand:"#2460ae",ink:"#152c48",bg:"#eaf2fa",layout:"technical"},
  computer:{name:"Hardware",brand:"#3155a4",ink:"#182843",bg:"#edf1fa",layout:"technical"},
  wholesale:{name:"Trade",brand:"#176c73",ink:"#183b3e",bg:"#e7f3f1",layout:"technical"},
  refurbished:{name:"Systems",brand:"#41536b",ink:"#202c3a",bg:"#e9eef3",layout:"technical"},
  restaurant:{name:"Table",brand:"#a64a32",ink:"#47291e",bg:"#faeee2",layout:"editorial"},
  dailymart:{name:"DailyMart",brand:"#19734d",ink:"#173c2d",bg:"#f2f6e9",layout:"market"},
  villagefresh:{name:"VillageFresh",brand:"#88602d",ink:"#3d2d19",bg:"#f6eddb",layout:"editorial"}
};
const layoutFix="<style id=\"storefront-layout-v42\">\n.layout{align-items:start;grid-template-columns:minmax(180px,220px) minmax(0,1fr) minmax(245px,310px)}\n.layout>main{min-width:0;padding:24px clamp(16px,2.2vw,32px)}\n.layout>.categories{box-sizing:border-box;align-self:start;position:sticky;top:76px;max-height:calc(100dvh - 76px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:#b7c8c0 transparent;scrollbar-gutter:stable;padding:24px 14px 24px 20px;border-top:0}\n.layout>.cart{top:76px;max-height:calc(100dvh - 76px);padding:24px 18px}\n#categoryList button{min-width:0;align-items:center}#categoryList button span:first-child{overflow-wrap:anywhere}\n.toolbar{align-items:stretch;gap:12px}.toolbar .search-wrap{min-width:0}\n.card .photo{background:#f5f7f4}.card .photo img{object-fit:contain}\n.photo-placeholder{font-size:11px;line-height:1.3;color:var(--muted);text-align:center;padding:8px}\n.product-details{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin:2px 0 4px}\n.product-price{font-size:1rem;font-variant-numeric:tabular-nums}\n.product-stock{border-radius:20px;background:#e6f1e9;color:#245b3d;font-size:11px;font-weight:650;padding:4px 8px;white-space:nowrap}\n#moreProducts:not([hidden]){display:block}\n@media(min-width:761px) and (max-width:1000px){\n .layout{grid-template-columns:165px minmax(0,1fr) 245px}\n .layout>.categories{padding:16px 8px 16px 12px}\n .layout>main{padding:16px 12px}.layout>.cart{padding:16px 12px}\n .toolbar{flex-wrap:wrap}\n}\n@media(max-width:760px){\n .layout{display:block}.layout>main{padding:14px 12px 24px}\n .layout>.categories{top:60px;max-height:none;overflow:visible;scrollbar-gutter:auto;padding:8px 12px;border:0}\n .layout>.cart{top:0;max-height:100dvh;padding:18px 14px}\n .toolbar{gap:8px}.toolbar select{max-width:120px}\n}\n</style>";
export function applyStoreTheme(html,id="grocery"){
  const t=Object.hasOwn(storeThemes,id)?storeThemes[id]:storeThemes.grocery;
  const layouts={
    market:".grid{grid-template-columns:repeat(auto-fill,minmax(145px,1fr))}.card{border-radius:8px}.categories{border-top:4px solid var(--brand)}",
    editorial:".grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}.card{border-radius:22px}.photo{height:180px}header h1,.card h3{font-family:Georgia,serif}.categories{background:var(--bg)}",
    gallery:".grid{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}.card{border:0;border-radius:2px}.photo{height:210px;border-radius:2px}.card h3{font-family:Georgia,serif;font-weight:500}",
    technical:".grid{grid-template-columns:repeat(auto-fill,minmax(165px,1fr))}.card{border-radius:5px;border-top:3px solid var(--brand)}header h1,.count{font-family:Consolas,monospace}"
  };
  const designs={
    grocery:["Everyday essentials","Browse the aisles","--shape:8px"],
    oil:["Oils and mill products","Explore oils by variety","--shape:18px"],
    cosmetics:["Beauty collection","Explore the collection","--shape:2px"],
    clothing:["Clothing collection","Browse styles","--shape:0px"],
    drone:["Drone parts and accessories","Browse flight components","--shape:4px"],
    computer:["Computer hardware","Explore components","--shape:6px"],
    wholesale:["Trade catalogue","Browse trade products","--shape:3px"],
    refurbished:["Refurbished systems","Browse systems and parts","--shape:5px"],
    restaurant:["Restaurant menu","Browse the menu","--shape:20px"],
    dailymart:["DailyMart catalogue","Browse supermarket aisles","--shape:9px"],
    villagefresh:["Dry fruits and nuts","Explore the pantry","--shape:16px"]
  };
  const key=Object.hasOwn(designs,id)?id:"grocery", [heading,sub,shape]=designs[key];
  const css=`<style id="store-design">:root{--brand:${t.brand};--dark:${t.ink};--bg:${t.bg};--line:color-mix(in srgb,var(--brand) 23%,white);--muted:color-mix(in srgb,var(--dark) 72%,white);${shape}}header{border-bottom:3px solid var(--brand)}.primary{background:var(--brand);border-color:var(--brand)}#categoryList button.active{background:var(--bg);color:var(--brand)}${layouts[t.layout]}
  .store-intro{padding:24px clamp(18px,4vw,64px);background:var(--dark);color:white;display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .store-intro h2{font-size:clamp(22px,3vw,38px);letter-spacing:-.04em}.store-intro p{opacity:.8}
  .card,.photo{border-radius:var(--shape)}
  [data-store-design="cosmetics"] .store-intro,[data-store-design="clothing"] .store-intro{font-family:Georgia,serif;padding-block:36px}
  [data-store-design="clothing"] .card{border-bottom:1px solid var(--brand)}
  [data-store-design="restaurant"] .grid{grid-template-columns:1fr}
  [data-store-design="restaurant"] .card{display:grid;grid-template-columns:90px 1fr auto;align-items:center}
  [data-store-design="restaurant"] .photo{height:76px}
  [data-store-design="oil"] .store-intro,[data-store-design="villagefresh"] .store-intro{background:var(--bg);color:var(--dark);border-bottom:2px solid var(--brand);font-family:Georgia,serif}
  [data-store-design="drone"] .store-intro,[data-store-design="computer"] .store-intro,[data-store-design="wholesale"] .store-intro,[data-store-design="refurbished"] .store-intro{font-family:Consolas,monospace;background:var(--dark);border-left:8px solid var(--brand)}
  [data-store-design="wholesale"] .grid{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
  [data-store-design="refurbished"] .card{border-left:4px solid var(--brand)}
  [data-store-design="drone"] .photo{background:var(--bg);border:1px dashed var(--brand)}
  [data-store-design="computer"] .card{box-shadow:0 3px 0 var(--line)}
  [data-store-design="dailymart"] .store-intro{background:var(--brand)}
  @media(max-width:760px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.photo{height:120px}.store-intro{padding:16px}[data-store-design="restaurant"] .grid{grid-template-columns:1fr}}</style>`;
  const finish=`<style id="storefront-finish">
  .shop-header{height:76px;display:flex;justify-content:space-between;gap:16px;padding:0 clamp(16px,4vw,64px);background:#fff;border:0;box-shadow:0 1px 0 var(--line)}
  .shop-brand,.shop-header-actions{display:flex;align-items:center;gap:12px;min-width:0}
  .shop-brand h1{font-size:clamp(19px,2vw,27px);letter-spacing:-.055em;overflow-wrap:anywhere;line-height:1.1}
  .shop-mark{width:35px;height:35px;flex:0 0 35px;background:var(--brand);border-radius:11px;position:relative;box-shadow:inset 0 0 0 1px #0001}
  .shop-mark:after{content:"";position:absolute;inset:9px;border:2px solid white;border-radius:3px;transform:rotate(-12deg)}
  .shop-header-actions button{border-radius:999px;font-size:13px;font-weight:650;padding:9px 15px}
  .store-intro{position:relative;isolation:isolate;overflow:hidden;min-height:clamp(145px,19vw,250px);padding:clamp(22px,4vw,60px);display:grid;align-content:center;justify-content:stretch;gap:7px;background:var(--dark);color:#fff;border:0}
  .store-intro .hero-copy{position:relative;z-index:1;max-width:68%;display:grid;gap:7px}
  .store-intro .hero-kicker{font:700 10px/1.3 system-ui,sans-serif;letter-spacing:.17em;text-transform:uppercase;opacity:.8}
  .store-intro h2{font-size:clamp(27px,4.2vw,60px);letter-spacing:-.055em;line-height:1.04;margin:0;font-weight:650}
  .store-intro p{font:400 clamp(13px,1.5vw,19px)/1.4 system-ui,sans-serif;margin:0;opacity:.85}
  .hero-art{position:absolute;z-index:0;right:3%;top:-40%;height:180%;width:33%;border-radius:50%;border:clamp(18px,3vw,48px) solid currentColor;opacity:.16;transform:rotate(-25deg)}
  .hero-art:after,.hero-art:before{content:"";position:absolute;border:2px solid currentColor;inset:12%;border-radius:inherit}
  .hero-art:after{inset:25%}
  [data-store-design="oil"] .store-intro,[data-store-design="villagefresh"] .store-intro{background:var(--bg);color:var(--dark);border-bottom:1px solid var(--line)}
  [data-store-design="oil"] .hero-art,[data-store-design="villagefresh"] .hero-art{color:var(--brand);border-radius:48% 52% 60% 40%}
  [data-store-design="cosmetics"] .store-intro{background:linear-gradient(110deg,var(--dark),var(--brand));font-family:Georgia,serif}
  [data-store-design="clothing"] .store-intro{background:var(--dark);font-family:Georgia,serif}
  [data-store-design="clothing"] .hero-art{border-radius:0;transform:rotate(35deg)}
  [data-store-design="grocery"] .store-intro,[data-store-design="dailymart"] .store-intro{background:var(--brand);color:white}
  [data-store-design="restaurant"] .store-intro{background:var(--dark);font-family:Georgia,serif}
  [data-store-design="drone"] .hero-art,[data-store-design="computer"] .hero-art,[data-store-design="wholesale"] .hero-art,[data-store-design="refurbished"] .hero-art{border-radius:4px;transform:rotate(20deg)}
  [data-store-design="drone"] .store-intro,[data-store-design="computer"] .store-intro,[data-store-design="wholesale"] .store-intro,[data-store-design="refurbished"] .store-intro{background:linear-gradient(115deg,var(--dark),var(--brand));font-family:Consolas,monospace}
  .checkout-actions{display:flex;gap:8px;flex-wrap:wrap}.checkout-actions>*{flex:1 1 140px}
  .check-label{display:flex;align-items:center;gap:9px;font-size:13px}.check-label input{width:auto}
  .wa-link{display:inline-block;margin-top:14px;color:var(--brand);font-weight:700}
  @media(max-width:760px){.shop-header{height:60px;padding:0 12px}.shop-mark{width:29px;height:29px;flex-basis:29px}.shop-mark:after{inset:7px}.store-intro{min-height:135px;padding:20px}.store-intro .hero-copy{max-width:79%}.hero-art{right:-8%;width:32%}}
  </style>`;
  return html.replace("</head>",css+finish+layoutFix+"</head>").replace("<body>",`<body data-store-design="${key}">`)
    .replace("</header>",`</header><section class="store-intro"><div class="hero-copy"><span class="hero-kicker">Store collection</span><h2>${heading}</h2><p>${sub}</p></div><div class="hero-art" aria-hidden="true"></div></section>`);
}
const safeJson=value=>JSON.stringify(value).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
export function offlineStoreHtml(template,{name,products,industry,contact="",email=""}){
  const catalog=preparePublicProducts(products).map((p,index)=>({...p,id:index+1}));
  const data=safeJson({name:String(name).slice(0,80),products:catalog,contact:String(contact).replace(/[^0-9]/g,"").slice(0,15),
    email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?String(email).slice(0,160):"",key:"marvels.store."+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("")});
  const adapter=`const OFFLINE_STORE=${data};
let offlineRequests=[];
function showRequestSlip(row){
  const host=document.getElementById(row.kind==="shopOrder"?"confirmation":"quoteRequestForm");
  if(!host)return;
  document.getElementById("requestSlip")?.remove();
  const section=document.createElement("section");section.id="requestSlip";
  const label=document.createElement("label");label.textContent="Request details";
  const field=document.createElement("textarea");field.readOnly=true;field.rows=6;
  const lines=row.items.map(l=>{const p=OFFLINE_STORE.products.find(x=>x.id===Number(l.id));return p.name+" x "+l.qty+" @ "+p.price;});
  field.value=[OFFLINE_STORE.name,row.kind==="shopOrder"?"Order request":"Quote request","Reference: "+row.id,
    row.name,row.phone,row.email,row.address,...lines].filter(Boolean).join(String.fromCharCode(10));
  label.append(field);section.append(label);
  const save=document.createElement("button");save.type="button";save.textContent="Download request";
  save.onclick=()=>{const url=URL.createObjectURL(new Blob([field.value],{type:"text/plain;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=row.id+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);};
  section.append(save);
  for(const [title,url] of [
    ["WhatsApp",OFFLINE_STORE.contact?"https://wa.me/"+OFFLINE_STORE.contact+"?text="+encodeURIComponent(field.value):""],
    ["Email",OFFLINE_STORE.email?"mailto:"+OFFLINE_STORE.email+"?subject="+encodeURIComponent("Store request "+row.id)+"&body="+encodeURIComponent(field.value):""]]){
    if(!url)continue;const a=document.createElement("a");a.href=url;a.textContent=title;a.style.marginLeft="12px";
    a.target="_blank";a.rel="noopener noreferrer";section.append(a);
  }
  host.append(section);
}
async function api(action,data={}){
  if(action==="shopCatalog")return {name:OFFLINE_STORE.name,products:OFFLINE_STORE.products,whatsappNumber:OFFLINE_STORE.contact,customerLogin:false,whatsappAvailable:false};
  if(action!=="shopOrder"&&action!=="shopQuoteRequest")throw Error("This feature requires a connected store.");
  if(!Array.isArray(data.items)||!data.items.length)throw Error("Select a product.");
  for(const l of data.items){const p=OFFLINE_STORE.products.find(x=>x.id===Number(l.id));
    if(!p||!Number.isFinite(Number(l.qty))||Number(l.qty)<=0||Number(l.qty)>p.stock)throw Error("Invalid quantity.");}
  let rows=offlineRequests;try{rows=JSON.parse(localStorage.getItem(OFFLINE_STORE.key)||"[]");}catch{}
  const prior=rows.find(r=>r.requestId===data.requestId);if(prior)return {orderId:prior.id};
  const id="LOCAL-"+Array.from(crypto.getRandomValues(new Uint8Array(4)),n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
  const row={id,requestId:data.requestId,kind:action,name:String(data.name||"").slice(0,80),phone:String(data.phone||"").slice(0,24),
    address:String(data.address||"").slice(0,300),email:String(data.email||"").slice(0,160),items:data.items,at:new Date().toISOString()};
  rows.push(row);setTimeout(()=>showRequestSlip(row),0);
  offlineRequests=rows;try{localStorage.setItem(OFFLINE_STORE.key,JSON.stringify(rows));}catch{/* Sandboxed preview keeps requests in memory. */}
  return {orderId:id};
}
`;
  const start=template.indexOf("async function api("), end=template.indexOf("const money=",start);
  if(start<0||end<0)throw Error("Storefront template is incompatible.");
  const content=(template.slice(0,start)+adapter+template.slice(end))
    .replace("Order request received","Order request prepared")
    .replace("Quote request received. Reference ","Quote request prepared. Reference ")
    .replace("The store will review your request and confirm availability and payment.","Share the request with the store to confirm availability and payment.");
  return applyStoreTheme(content,industry);
}
export function downloadStoreHtml(html,name="store"){
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="index.html";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}


export function preparePublicProducts(products) {
 return products.filter(p=>p && p.isActive!==false && p.isActive!==0 && p.isActive!=="false").map(p=>({
  id:Number(p.id),name:String(p.name||"").slice(0,120),category:String(p.category||"Other").slice(0,100),
  price:Number(p.price)||0,stock:Math.max(0,Number(p.stock)||0),unit:String(p.unit||"pc").slice(0,20),
  imageUrl:/^https:\/\//i.test(p.imageUrl||"")||/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(p.imageUrl||"")?p.imageUrl:""
 })).filter(p=>Number.isFinite(p.id)&&p.name);
}
export async function embedStoreProductImages(products) {
 const result=preparePublicProducts(products), cache=new Map();let cursor=0,embedded=0,bytes=0;
 async function loadImage(url){
  if(!url||url.startsWith("data:"))return url;
  let u;try{u=new URL(url);}catch{return url;}
  const approved=u.protocol==="https:" && u.hostname==="deebong.github.io" &&
    u.pathname.startsWith("/POS-v3-staging/industry-preview/assets/");
  if(!approved)return url;
  try{
   const response=await fetch(u.href,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
   if(!response.ok || !/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(response.headers.get("content-type")||""))return url;
   if(Number(response.headers.get("content-length"))>512000)return url;
   const blob=await response.blob();if(blob.size>512000||bytes+blob.size>32*1024*1024)return url;
   bytes+=blob.size;
   return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
  }catch{return url;}
 }
 async function worker(){
  while(cursor<result.length){
   const i=cursor++,url=result[i].imageUrl;if(!url)continue;
   if(!cache.has(url))cache.set(url,loadImage(url));
   result[i].imageUrl=await cache.get(url);
   if(result[i].imageUrl.startsWith("data:"))embedded++;
  }
 }
 await Promise.all(Array.from({length:6},worker));
 return {products:result,embedded,external:result.filter(p=>p.imageUrl.startsWith("https:")).length,missing:result.filter(p=>!p.imageUrl).length};
}
export function withStoreSnapshot(html,{name,products}) {
 const safeJson=value=>JSON.stringify(value).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
 const snapshot=safeJson({name:String(name||"Store").slice(0,80),products:preparePublicProducts(products)});
 const start=html.indexOf("async function api("),end=html.indexOf("const money=",start);
 if(start<0||end<0)throw Error("Storefront template is incompatible.");
 const api=`const STORE_SNAPSHOT=${snapshot};
async function api(action,data={}){
 if(!/^https:\\/\\/script\\.google\\.com\\/macros\\/s\\/[A-Za-z0-9_-]+\\/exec$/.test(ENDPOINT))throw Error('Store connection is not configured.');
 let body;
 try{
  const res=await fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,...data}),redirect:'follow',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('Connection unavailable.');
  body=await res.json();
 }catch(err){
  if(action==='shopCatalog'&&STORE_SNAPSHOT.products.length){catalogOffline=true;return {...STORE_SNAPSHOT,customerLogin:false,whatsappAvailable:false};}
  throw Error('Store connection unavailable. Please try again.');
 }
 if(!body.ok)throw Error(body.error||'Store unavailable');
 if(action==='shopCatalog')catalogOffline=false;
 return body;
}
`;
 return html.slice(0,start)+api+html.slice(end);
}
