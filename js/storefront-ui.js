import { storeThemes, applyStoreTheme, downloadStoreHtml, embedStoreProductImages, withStoreSnapshot } from "./storefront-theme.js?v=quote42";
import { getConfig } from "./data/backend.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { state, lookupInvoice } from "./store.js";
import { openInvoiceShare } from "./invoice-share.js";
import { versionAtLeast } from "./data/logic.js";
import { esc, money, toast } from "./ui.js";

export function mountStorefront(root) {
  const box=root.querySelector("#storefrontPanel");
  if (!box) return;
  if (globalThis.__MARVELS_SHOWROOM__) {
    import('./showroom-storefront.js?v=quote32').then(m=>m.mountShowroomStorefront(box)).catch(()=>{box.textContent='Demo storefront could not load.';});
    return;
  }
  const cfg=getConfig();
  if (!cfg.url || cfg.mode==="local" || !versionAtLeast(state.meta.scriptVersion,"3.5.3")) {
    box.textContent="Connect Google Sheets and deploy Code.gs 3.5.3 to manage the online store.";
    return;
  }
  const api=createSheetsAdapter(cfg);
  let current;
  const load=async (op={})=> {
    current=await api.shopManage(op);
    render();
  };
  const render=()=>{
    const c=current.config;
    box.innerHTML=`<form id="shopConfig" class="pro-store-form"><label>Store name<input class="input" name="name" maxlength="80" required value="${esc(c.name)}"></label>
      <label>Public WhatsApp number (optional)<input class="input" name="whatsappNumber" type="tel" inputmode="numeric" pattern="[0-9]{8,15}" maxlength="15" value="${esc(c.whatsappNumber||"")}" placeholder="Country code and number"></label>
      <p class="muted">Customers can see this number and use it to share a saved order through WhatsApp.</p>
      <label><input type="checkbox" name="enabled" ${c.enabled?"checked":""}> Publish online store</label>
      <label><input type="checkbox" name="all" ${c.all?"checked":""}> Include all active products</label>
      <details id="productPicker" class="pro-picker"><summary>Select products <span id="selectionCount"></span></summary>
       <div style="display:grid;gap:10px;margin:12px 0">
       <input class="input" id="productSearch" type="search" placeholder="Search name or SKU" aria-label="Search products">
       <select class="input" id="productCategory" aria-label="Filter category"></select>
       <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-outline" id="selectVisible">Select filtered</button><button type="button" class="btn btn-outline" id="clearVisible">Clear filtered</button></div>
       <div id="productChoices" style="max-height:280px;overflow:auto;border:1px solid #dce7e7;border-radius:10px"></div>
       <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><button type="button" class="btn btn-outline" id="prevProducts">Previous</button><span id="productPage" class="muted"></span><button type="button" class="btn btn-outline" id="nextProducts">Next</button></div>
       </div></details>
      <button class="btn btn-primary">Save store settings</button></form>
      <p class="muted">Download the storefront and upload it as index.html to your web host. The store reads current products from your connected sheet. Orders require review and billing in POS.</p>
      <p class="muted">Customer sign-in requires running setupCustomerPortal in Apps Script and redeploying. Register a unique customer email in POS first. Link the completed POS invoice to a verified online order to update its receipt and loyalty balance.</p>
      <label>Storefront design <select class="select" id="storeDesign"><option value="grocery">Market</option><option value="oil">Mill</option><option value="cosmetics">Atelier</option><option value="clothing">Runway</option><option value="drone">Flight</option><option value="computer">Hardware</option><option value="wholesale">Trade</option><option value="refurbished">Systems</option><option value="restaurant">Table</option><option value="dailymart">DailyMart</option><option value="villagefresh">VillageFresh</option></select></label><div class="actions"><button class="btn btn-outline" id="previewShop">Preview storefront</button> <button class="btn btn-outline" id="downloadShop">Download index.html</button></div>
      <h4>Online order requests</h4><button class="btn btn-outline" id="refreshShop">Refresh orders</button>
      <div class="pro-orders">${current.orders.map(o=>`<div class="pro-order"><b>${esc(o.id)} · ${esc(o.status)}</b>
       <p>${esc(o.name)} · ${esc(o.phone)}<br>${esc(o.address)}</p>
       ${o.email?`<p class="muted">${esc(o.email)}${o.marketingConsent?" · Offers opted in":""}</p>`:""}
       ${o.customerId?`<p class="muted">Verified customer linked · ${esc(o.customerId)}</p>`:"<p class=\"muted\">Guest order</p>"}
       ${o.invoiceNo?`<p>Invoice: ${esc(o.invoiceNo)}</p><button type="button" class="btn btn-outline" data-share-invoice="${esc(o.invoiceNo)}">Share receipt on WhatsApp</button>`:o.customerId?`<div style="display:flex;gap:8px"><input class="input" data-invoice="${esc(o.id)}" placeholder="Completed invoice number"><button type="button" data-link="${esc(o.id)}" class="btn btn-outline">Link invoice</button></div>`:""}
       <p>${o.items.map(i=>esc(i.name)+" × "+Number(i.qty)).join(", ")} · ${money(o.total)}</p>
       ${o.status==="Quote requested"?`<button class="btn btn-outline" data-prepare-quote="${esc(o.id)}">Prepare quotation in billing</button>`:""}
       ${["Pending","Quote requested"].includes(o.status)?`<button data-id="${esc(o.id)}" data-status="Reviewed">Mark reviewed</button> <button data-id="${esc(o.id)}" data-status="Cancelled">Cancel request</button>`:""}</div>`).join("")||"<p>No orders yet.</p>"}</div>`;
    const form=box.querySelector("form"), picker=box.querySelector("#productPicker");
    const selected=new Set(c.ids.map(Number));
    const products=state.products.filter(p=>p.isActive);
    const search=box.querySelector("#productSearch"), category=box.querySelector("#productCategory");
    const choices=box.querySelector("#productChoices");
    let page=0, filtered=[];
    const pageSize=30;
    const categories=[...new Set(products.map(p=>p.category||"Other"))].sort();
    category.add(new Option("All categories",""));
    categories.forEach(v=>category.add(new Option(v,v)));
    function drawProducts() {
      const q=search.value.trim().toLowerCase();
      filtered=products.filter(p=>(!category.value||(p.category||"Other")===category.value)&&
        ((p.name||"")+" "+(p.sku||"")).toLowerCase().includes(q));
      const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
      page=Math.min(page,pages-1);
      choices.replaceChildren();
      filtered.slice(page*pageSize,(page+1)*pageSize).forEach(p=>{
        const label=document.createElement("label");
        label.style.cssText="display:flex;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid #e3ebeb";
        const input=document.createElement("input");
        input.type="checkbox";input.checked=selected.has(Number(p.id));
        input.onchange=()=>{if(input.checked)selected.add(Number(p.id));else selected.delete(Number(p.id));updateCount();};
        const text=document.createElement("span");
        text.textContent=p.name+" · "+money(p.price);
        label.append(input,text);choices.append(label);
      });
      if(!filtered.length) choices.textContent="No matching products.";
      box.querySelector("#productPage").textContent=(page+1)+" / "+pages+" · "+filtered.length+" products";
      box.querySelector("#prevProducts").disabled=page===0;
      box.querySelector("#nextProducts").disabled=page>=pages-1;
      updateCount();
    }
    function updateCount(){
      box.querySelector("#selectionCount").textContent="("+selected.size+" selected)";
    }
    function syncMode(){picker.hidden=form.elements.all.checked;}
    form.elements.all.onchange=syncMode;
    search.oninput=()=>{page=0;drawProducts();};
    category.onchange=()=>{page=0;drawProducts();};
    box.querySelector("#prevProducts").onclick=()=>{page--;drawProducts();};
    box.querySelector("#nextProducts").onclick=()=>{page++;drawProducts();};
    box.querySelector("#selectVisible").onclick=()=>{filtered.forEach(p=>selected.add(Number(p.id)));drawProducts();};
    box.querySelector("#clearVisible").onclick=()=>{filtered.forEach(p=>selected.delete(Number(p.id)));drawProducts();};
    syncMode();drawProducts();
    form.onsubmit=async e=>{
      e.preventDefault(); const f=new FormData(e.target);
      try {await load({operation:"config",config:{name:f.get("name"),whatsappNumber:f.get("whatsappNumber"),enabled:f.has("enabled"),all:f.has("all"),ids:[...selected]}});toast("Online store settings saved.","success");}
      catch(err){toast(err.message,"error");}
    };
    box.querySelector("#refreshShop").onclick=()=>load().catch(err=>toast(err.message,"error"));
    const design=box.querySelector("#storeDesign");
    try{design.value=localStorage.getItem("storefront.design")||"grocery";}catch{}
    design.onchange=()=>{try{localStorage.setItem("storefront.design",design.value);}catch{}};
    async function storefrontHtml(embedImages=false){
      if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(cfg.url))throw Error("Invalid Apps Script URL.");
      const res=await fetch(new URL("../storefront.html",import.meta.url));
      if(!res.ok)throw Error("Could not load storefront template.");
      const config=current.config;
      let selected=config.enabled?state.products.filter(p=>p.isActive&&(config.all||config.ids.map(Number).includes(Number(p.id)))):[];
      if(embedImages){
        const result=await embedStoreProductImages(selected);selected=result.products;
        if(result.external||result.missing)toast(result.external+" online image links; "+result.missing+" products without images.","warn");
      }
      const source=(await res.text()).replace("__POS_ENDPOINT__",cfg.url);
      return applyStoreTheme(withStoreSnapshot(source,{name:config.name,products:selected}),design.value);
    }
    box.querySelector("#downloadShop").onclick=async()=>{
      const b=box.querySelector("#downloadShop");b.disabled=true;
      try{downloadStoreHtml(await storefrontHtml(true));}catch(err){toast(err.message,"error");}finally{b.disabled=false;}
    };
    box.querySelector("#previewShop").onclick=async()=>{
      const win=window.open("about:blank","_blank");
      if(!win)return toast("Allow pop-ups to preview the storefront.","warn");
      win.opener=null;
      try{const url=URL.createObjectURL(new Blob([await storefrontHtml()],{type:"text/html"}));
        win.location.href=url;setTimeout(()=>URL.revokeObjectURL(url),60000);
      }catch(err){win.close();toast(err.message,"error");}
    };
    box.querySelectorAll("[data-prepare-quote]").forEach(b=>b.onclick=()=>{
      const order=current.orders.find(o=>o.id===b.dataset.prepareQuote);
      if(!order)return;
      try {
        sessionStorage.setItem("marvels.quoteRequest",JSON.stringify({items:order.items,name:order.name,phone:order.phone,at:Date.now()}));
        location.hash="#/pos";
      } catch {toast("Could not open billing.","error");}
    });
    box.querySelectorAll("[data-link]").forEach(b=>b.onclick=()=>{
      const input=[...box.querySelectorAll("[data-invoice]")].find(i=>i.dataset.invoice===b.dataset.link);
      if(!input?.value.trim())return toast("Enter the completed invoice number.","warn");
      b.disabled=true;
      load({operation:"linkInvoice",orderId:b.dataset.link,invoiceNo:input.value.trim()})
        .then(()=>toast("Invoice linked.","success")).catch(err=>{b.disabled=false;toast(err.message,"error");});
    });
    box.querySelectorAll("[data-share-invoice]").forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      try {const hit=await lookupInvoice(b.dataset.shareInvoice);if(!hit)throw Error("Invoice not found. Sync the completed invoice first.");openInvoiceShare(hit.sale,hit.items);}
      catch(err){toast(err.message,"error");}finally{b.disabled=false;}
    });
    box.querySelectorAll("[data-status]").forEach(b=>b.onclick=()=>load({operation:"status",orderId:b.dataset.id,status:b.dataset.status}).catch(err=>toast(err.message,"error")));
  };
  box.textContent="Loading online store settings...";
  load().catch(err=>{box.textContent=err.message;});
}

export function mountWhatsAppPanel(root) {
  const box=root.querySelector("#whatsappPanel"); if(!box)return;
  const cfg=getConfig();
  if(!cfg.url||cfg.mode==="local"||!versionAtLeast(state.meta.scriptVersion,"3.5.1")) {
    box.textContent="Manual sharing is available from a synchronized invoice. Connect Google Sheets and deploy Code.gs 3.5.1 to configure automatic delivery.";return;
  }
  const api=createSheetsAdapter(cfg);
  async function load() {
    const result=await api.whatsappManage({operation:"list"});
    if(!box.isConnected)return;
    box.innerHTML=`<div class="field"><label for="waMode">Receipt delivery mode</label><select id="waMode" class="select">
      <option value="manual" ${result.mode==="manual"?"selected":""}>Manual WhatsApp (default)</option>
      <option value="automatic" ${result.mode==="automatic"?"selected":""} ${result.configured?"":"disabled"}>Automatic WhatsApp Business</option>
      </select></div><p class="muted">Manual mode opens a prefilled message in WhatsApp or WhatsApp Web. Staff review it and press Send. No Business API is required.</p>
      <p class="muted">${result.configured?"Automatic mode requires customer consent and queues receipts after billing.":"To enable automatic mode, configure WhatsApp Business and run setupWhatsAppReceipts in Apps Script."}</p>
      <p class="muted">Online orders receive an automatic receipt after the store links a completed invoice. Accepted means the provider accepted the message, and delivery remains unconfirmed.</p>
      <button type="button" class="btn btn-outline" id="refreshWa">Refresh queue</button>
      <div class="pro-orders">${result.jobs.map(j=>`<div class="pro-order"><b>${esc(j.invoiceNo||"Awaiting invoice")} · ${esc(j.status)}</b><p class="muted">${esc(j.detail||"")}</p>${j.status==="Failed"?`<button type="button" class="btn btn-outline" data-wa-retry="${esc(j.id)}">Retry</button>`:""}</div>`).join("")||'<p class="muted">No receipt requests yet.</p>'}</div>`;
    box.querySelector("#waMode").onchange=async e=>{
      const select=e.target;select.disabled=true;
      try{const saved=await api.whatsappManage({operation:"setMode",mode:select.value});state.meta.whatsappAvailable=saved.enabled===true;await load();toast("WhatsApp receipt mode saved. Other counters should sync before checkout.","success");}
      catch(err){select.disabled=false;select.value=result.mode;toast(err.message,"error");}
    };
    box.querySelector("#refreshWa").onclick=()=>load().catch(e=>toast(e.message,"error"));
    box.querySelectorAll("[data-wa-retry]").forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      try{await api.whatsappManage({operation:"retry",id:b.dataset.waRetry});await load();}
      catch(e){b.disabled=false;toast(e.message,"error");}
    });
  }
  box.textContent="Loading WhatsApp receipt queue…";
  load().catch(e=>{box.textContent=e.message;});
}


