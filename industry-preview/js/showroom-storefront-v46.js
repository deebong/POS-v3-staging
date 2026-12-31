import { state } from "./store.js";
import { esc, openModal, toast } from "./ui.js";
import { storeThemes, offlineStoreHtml, downloadStoreHtml, embedStoreProductImages } from "./storefront-theme.js?v=quote46";

export function mountShowroomStorefront(box){
  if(!globalThis.__MARVELS_SHOWROOM__)throw Error("Showroom only.");
  box.innerHTML='<p class="muted">Configure and preview a downloadable storefront using this showroom catalog.</p><button class="btn btn-primary" type="button">Open Go Live studio</button>';
  box.querySelector("button").onclick=openShowroomStorefront;
}
export async function openShowroomStorefront(){
  if(!globalThis.__MARVELS_SHOWROOM__)throw Error("Showroom only.");
  // The toolbar can be used while the demo database is still initializing.
  for(let i=0;i<100&&!state.products.some(p=>p.isActive);i++)await new Promise(r=>setTimeout(r,100));
  if(!state.products.some(p=>p.isActive)){toast("The demo catalog could not load. Please reopen Go Live.","warn");return;}
  let saved={};try{saved=JSON.parse(localStorage.getItem("showroom.storefront")||"{}");}catch{}
  const products=state.products.filter(p=>p.isActive), valid=new Set(products.map(p=>String(p.id)));
  let chosen=new Set(Array.isArray(saved.ids)&&saved.ids.some(id=>valid.has(String(id)))?saved.ids.map(String).filter(id=>valid.has(id)):valid);
  let name=String(saved.name||state.settings.storeName||"Store").slice(0,80);
  let contact=String(saved.contact||""), email=String(saved.email||"");
  let theme=saved.theme||globalThis.__MARVELS_SHOWROOM__.industry||"grocery", html="";
  const modal=openModal({title:"Go Live · Storefront studio",sub:"Configure an export of this catalog. Orders in the exported showroom stay on the device.",size:"lg"});
  const template=()=>fetch(new URL("../../storefront-visit-v46.html",import.meta.url)).then(r=>{if(!r.ok)throw Error("Store template unavailable.");return r.text();});
  async function build(embedImages=false){
    if(!name.trim()||!chosen.size)throw Error("Enter a store name and select products.");
    const source=await template();
    let selected=products.filter(p=>chosen.has(String(p.id)));
    if(embedImages){
      const result=await embedStoreProductImages(selected);selected=result.products;
      if(result.external||result.missing)toast(result.external+" online image links; "+result.missing+" products without images.","warn");
    }
    html=offlineStoreHtml(source,{name,contact,email,industry:theme,products:selected});
    try{localStorage.setItem("showroom.storefront",JSON.stringify({name,contact,email,theme,ids:[...chosen]}));}catch{}
    return html;
  }
  function configure(){
    modal.body.innerHTML=`<form id="demoShopConfig" class="showroom-shop">
      <label>Store name<input class="input" name="name" maxlength="80" required value="${esc(name)}"></label>
      <label>Store WhatsApp number (optional)<input class="input" name="contact" type="tel" value="${esc(contact)}"></label>
      <label>Store email (optional)<input class="input" name="email" type="email" value="${esc(email)}"></label>
      <label>Storefront design<select class="select" name="theme">${Object.entries(storeThemes).map(([id,t])=>`<option value="${id}" ${id===theme?"selected":""}>${esc(t.name)}</option>`).join("")}</select></label>
      <input class="input" id="demoShopSearch" type="search" placeholder="Search name or SKU" aria-label="Search products">
      <div class="demo-shop-actions"><button type="button" class="btn btn-outline" id="allShop">Select all</button><button type="button" class="btn btn-outline" id="noneShop">Clear</button><span id="shopCount"></span></div>
      <div id="shopChoices" class="demo-shop-choices"></div></form>`;
    modal.foot.innerHTML='<button class="btn btn-outline" data-close>Close</button><button class="btn btn-primary" data-preview>Preview storefront</button>';
    const form=modal.$("#demoShopConfig"), list=modal.$("#shopChoices"), search=modal.$("#demoShopSearch");
    function draw(){
      const q=search.value.toLowerCase(), matches=products.filter(p=>(p.name+" "+p.sku).toLowerCase().includes(q));
      list.replaceChildren();
      for(const p of matches.slice(0,80)){
        const label=document.createElement("label"), input=document.createElement("input");
        input.type="checkbox";input.checked=chosen.has(String(p.id));
        input.onchange=()=>{input.checked?chosen.add(String(p.id)):chosen.delete(String(p.id));count();};
        label.append(input,document.createTextNode(" "+p.name));list.append(label);
      }
      if(matches.length>80){const note=document.createElement("p");note.textContent="Search to narrow the remaining products.";list.append(note);}
      count();
    }
    function count(){modal.$("#shopCount").textContent=chosen.size+" selected";}
    search.oninput=draw;modal.$("#allShop").onclick=()=>{chosen=new Set(valid);draw();};
    modal.$("#noneShop").onclick=()=>{chosen.clear();draw();};
    modal.$("[data-close]").onclick=()=>modal.close();
    modal.$("[data-preview]").onclick=async()=>{
      if(!form.reportValidity())return;
      name=form.elements.name.value.trim();theme=form.elements.theme.value;
      contact=form.elements.contact.value.trim();email=form.elements.email.value.trim();
      const b=modal.$("[data-preview]");b.disabled=true;
      try{await build();preview();}catch(err){toast(err.message,"error");b.disabled=false;}
    };
    draw();
  }
  function preview(){
    modal.body.innerHTML='<iframe title="Storefront preview" sandbox="allow-scripts allow-forms" style="width:100%;height:min(60vh,620px);border:1px solid var(--border);border-radius:10px;background:white"></iframe>';
    modal.body.querySelector("iframe").srcdoc=html;
    modal.foot.innerHTML='<button class="btn btn-outline" data-edit>Edit setup</button><button class="btn btn-outline" data-download>Download index.html</button><button class="btn btn-primary" data-close>Done</button>';
    modal.$("[data-edit]").onclick=configure;modal.$("[data-close]").onclick=()=>modal.close();
    modal.$("[data-download]").onclick=async()=>{
      const b=modal.$("[data-download]");b.disabled=true;b.textContent="Preparing images…";
      try{await build(true);downloadStoreHtml(html,name);}catch(err){toast(err.message,"error");}
      finally{b.disabled=false;b.textContent="Download index.html";}
    };
  }
  configure();
}

