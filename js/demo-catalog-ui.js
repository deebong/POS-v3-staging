import { DEMO_LABELS, demoProducts } from "./data/demo-catalog.js";
import { backend, getConfig } from "./data/backend.js";
import { archiveDemoProducts, importProducts, loadAll, saveSettings, state } from "./store.js";
import { currentStaff } from "./staff.js";
import { confirmDialog, esc, toast } from "./ui.js";

export async function importDemoCatalog(industry,{includePhotos=false}={}) {
  if(currentStaff()?.role!=="admin") throw new Error("Super Admin access is required.");
  const mode=getConfig().mode;
  if(mode!=="local") {
    if(!navigator.onLine) throw new Error("Connect online before importing a starter catalog.");
    await loadAll();
    if(!state.meta.features.includes("demo-catalog-v1"))
      throw new Error("Update Code.gs, sign in and sync before importing a starter catalog.");
    if(mode==="hybrid") await backend.sync({pull:true,throwOnError:true});
  }
  const products=demoProducts(industry).map(p=>includePhotos?p:{...p,imageUrl:""});
  const result=await importProducts(products);
  if(mode==="hybrid") await backend.sync({pull:true,throwOnError:true});
  if(includePhotos) await saveSettings({productImageMode:"photo"});
  return result;
}

export function mountDemoCatalog(host) {
  if(!host || currentStaff()?.role!=="admin") return;
  const options=Object.entries(DEMO_LABELS).map(([id,label])=>'<option value="'+id+'">'+esc(label)+'</option>').join("");
  host.innerHTML='<section class="card" style="margin-top:20px"><div class="card-body" style="display:grid;gap:14px">'+
    '<div><h3 style="margin:0">Starter product catalogs</h3><p class="muted">Import optional sample products and photo links. Prices are examples, stock starts at zero, and no sales are created.</p></div>'+
    '<label class="field">Industry<select class="select" data-industry>'+options+'</select></label>'+
    '<label><input type="checkbox" data-photos> Include hosted product photos</label>'+
    '<label data-rights-row hidden><input type="checkbox" data-rights> I have permission to use the included product photos.</label>'+
    '<div><button class="btn btn-primary" data-import>Import starter catalog</button></div>'+
    '<hr><div><h4 style="margin:0">Manage imported products</h4><p class="muted">Archiving hides starter products from billing. Existing invoices and stock history remain intact.</p></div>'+
    '<div data-list style="display:grid;gap:8px"></div><div><button class="btn btn-outline" data-archive-all>Archive all active starter products</button></div></div></section>';
  const list=host.querySelector("[data-list]");
  const archived=new Set();
  const activeRows=()=>state.all.filter(p=>p.demoSource && p.isActive && !archived.has(p.sku));
  const render=()=>{
    const rows=activeRows();
    list.innerHTML=rows.length ? rows.map(p=>'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span>'+esc(p.name)+'</span><button class="btn btn-outline btn-sm" data-archive="'+esc(p.sku)+'">Archive</button></div>').join("") : '<p class="muted">No active starter products.</p>';
    host.querySelector("[data-archive-all]").disabled=!rows.length;
  };
  const archive=async skus=>{
    if(!skus.length) return;
    if(!await confirmDialog({title:"Archive starter products?",message:"This hides "+skus.length+" imported products from billing. Stock and past invoices are retained. Review any products you have since adopted before continuing.",confirmText:"Archive"}))return;
    try{for(let i=0;i<skus.length;i+=200){const batch=skus.slice(i,i+200);await archiveDemoProducts(batch);batch.forEach(s=>archived.add(s));render();}render();toast("Starter products archived");}
    catch(e){toast(e.message,"error");render();}
  };
  const photos=host.querySelector("[data-photos]"), rights=host.querySelector("[data-rights]");
  photos.onchange=()=>{host.querySelector("[data-rights-row]").hidden=!photos.checked;if(!photos.checked)rights.checked=false;};
  host.querySelector("[data-import]").onclick=async e=>{
    if(photos.checked && !rights.checked){toast("Confirm photo usage permission first.","error");return;}
    const btn=e.currentTarget;btn.disabled=true;
    try{const r=await importDemoCatalog(host.querySelector("[data-industry]").value,{includePhotos:photos.checked});r.products.forEach(p=>archived.delete(p.sku));toast(r.products.length+" products imported; "+r.skipped+" duplicates skipped.");render();}
    catch(err){toast(err.message,"error");}
    finally{btn.disabled=false;}
  };
  list.onclick=e=>{const b=e.target.closest("[data-archive]");if(b)archive([b.dataset.archive]);};
  host.querySelector("[data-archive-all]").onclick=()=>archive(activeRows().map(p=>p.sku));
  render();
}
