import { getConfig } from "./data/backend.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { state } from "./store.js";
import { versionAtLeast } from "./data/logic.js";
import { esc, money, toast } from "./ui.js";

export function mountStorefront(root) {
  const box=root.querySelector("#storefrontPanel");
  if (!box) return;
  const cfg=getConfig();
  if (!cfg.url || cfg.mode==="local" || !versionAtLeast(state.meta.scriptVersion,"3.4.0")) {
    box.textContent="Connect Google Sheets and deploy Code.gs 3.4.0 to manage the online store.";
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
    box.innerHTML=`<form id="shopConfig"><label>Store name<input class="input" name="name" maxlength="80" required value="${esc(c.name)}"></label>
      <label><input type="checkbox" name="enabled" ${c.enabled?"checked":""}> Publish online store</label>
      <label><input type="checkbox" name="all" ${c.all?"checked":""}> Include all active products</label>
      <details id="productPicker"><summary>Select products <span id="selectionCount"></span></summary>
       <div style="display:grid;gap:10px;margin:12px 0">
       <input class="input" id="productSearch" type="search" placeholder="Search name or SKU" aria-label="Search products">
       <select class="input" id="productCategory" aria-label="Filter category"></select>
       <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-outline" id="selectVisible">Select filtered</button><button type="button" class="btn btn-outline" id="clearVisible">Clear filtered</button></div>
       <div id="productChoices" style="max-height:280px;overflow:auto;border:1px solid #dce7e7;border-radius:10px"></div>
       <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><button type="button" class="btn btn-outline" id="prevProducts">Previous</button><span id="productPage" class="muted"></span><button type="button" class="btn btn-outline" id="nextProducts">Next</button></div>
       </div></details>
      <button class="btn btn-primary">Save store settings</button></form>
      <p class="muted">Download the storefront and upload it as index.html to your web host. The store reads current products from your connected sheet. Orders require review and billing in POS.</p>
      <p class="muted">Customer sign-in requires running setupCustomerPortal in Apps Script and redeploying. Register a unique customer email in POS first. Invoice sharing remains available from the completed invoice’s Share dialog.</p>
      <button class="btn btn-outline" id="downloadShop">Download index.html</button>
      <h4>Online order requests</h4><button class="btn btn-outline" id="refreshShop">Refresh orders</button>
      <div>${current.orders.map(o=>`<div class="card card-pad"><b>${esc(o.id)} · ${esc(o.status)}</b>
       <p>${esc(o.name)} · ${esc(o.phone)}<br>${esc(o.address)}</p>
       ${o.customerId?`<p class="muted">Verified customer linked · ${esc(o.customerId)}</p>`:"<p class=\"muted\">Guest order</p>"}
       ${o.invoiceNo?`<p>Invoice: ${esc(o.invoiceNo)}</p>`:o.customerId?`<div style="display:flex;gap:8px"><input class="input" data-invoice="${esc(o.id)}" placeholder="Completed invoice number"><button type="button" data-link="${esc(o.id)}" class="btn btn-outline">Link invoice</button></div>`:""}
       <p>${o.items.map(i=>esc(i.name)+" × "+Number(i.qty)).join(", ")} · ${money(o.total)}</p>
       ${o.status==="Pending"?`<button data-id="${esc(o.id)}" data-status="Reviewed">Mark reviewed</button> <button data-id="${esc(o.id)}" data-status="Cancelled">Cancel request</button>`:""}</div>`).join("")||"<p>No orders yet.</p>"}</div>`;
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
      try {await load({operation:"config",config:{name:f.get("name"),enabled:f.has("enabled"),all:f.has("all"),ids:[...selected]}});toast("Online store settings saved.","success");}
      catch(err){toast(err.message,"error");}
    };
    box.querySelector("#refreshShop").onclick=()=>load().catch(err=>toast(err.message,"error"));
    box.querySelector("#downloadShop").onclick=async ()=>{
      try {
        if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(cfg.url)) throw Error("Invalid Apps Script URL.");
        const res=await fetch(new URL("../storefront.html",import.meta.url));
        if(!res.ok) throw Error("Could not load storefront template.");
        const html=(await res.text()).replace("__POS_ENDPOINT__",cfg.url);
        const url=URL.createObjectURL(new Blob([html],{type:"text/html"}));
        const a=document.createElement("a");a.href=url;a.download="index.html";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      } catch(err){toast(err.message,"error");}
    };
    box.querySelectorAll("[data-link]").forEach(b=>b.onclick=()=>{
      const input=[...box.querySelectorAll("[data-invoice]")].find(i=>i.dataset.invoice===b.dataset.link);
      if(!input?.value.trim())return toast("Enter the completed invoice number.","warn");
      b.disabled=true;
      load({operation:"linkInvoice",orderId:b.dataset.link,invoiceNo:input.value.trim()})
        .then(()=>toast("Invoice linked.","success")).catch(err=>{b.disabled=false;toast(err.message,"error");});
    });
    box.querySelectorAll("[data-status]").forEach(b=>b.onclick=()=>load({operation:"status",orderId:b.dataset.id,status:b.dataset.status}).catch(err=>toast(err.message,"error")));
  };
  box.textContent="Loading online store settings...";
  load().catch(err=>{box.textContent=err.message;});
}
