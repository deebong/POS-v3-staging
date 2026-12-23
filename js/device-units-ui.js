import { industryEnabled } from "./data/industry-controls.js";
import { buildDeviceUnits } from "./data/device-units.js";
import { importProducts, refreshData, state } from "./store.js";
import { esc, openModal, setButtonBusy, toast } from "./ui.js";
import { can } from "./staff.js";

export function openDeviceUnits(onSaved) {
  if (!can("inventory") || !industryEnabled(state.settings,"computer")) return;
  const modal = openModal({
    title:"Register computer units",
    sub:"Create one stocked product per serial number.",
    size:"lg",
    body:`<form id="duForm" class="form-grid" autocomplete="off">
      <label class="field span-2">Device model<input class="input" name="name" maxlength="75" required placeholder="ThinkPad T14" /></label>
      <label class="field">Category<input class="input" name="category" maxlength="60" value="Computers" required /></label>
      <label class="field">Selling price<input class="input" name="price" type="number" min="0" step=".01" required /></label>
      <label class="field">Cost price<input class="input" name="cost" type="number" min="0" step=".01" value="0" required /></label>
      <label class="field">GST rate (%)<input class="input" name="taxRate" type="number" min="0" max="100" step=".01" value="0" required /></label>
      <label class="field">Warranty (months)<input class="input" name="warrantyMonths" type="number" min="0" max="120" step="1" value="12" required /></label>
      <label class="field">HSN (optional)<input class="input" name="hsn" maxlength="8" /></label>
      <label class="field span-2">Serial numbers<textarea class="input" name="serials" rows="4" required placeholder="One serial per line"></textarea></label>
      <p class="hint span-2">Enter up to 25 serials. Each becomes the SKU of a separate product with stock 1. Serial numbers appear on invoices.</p>
      <div class="span-2"><button class="btn btn-outline" type="submit">Preview units</button></div>
    </form><div id="duPreview" aria-live="polite"></div>`,
    footer:`<button class="btn btn-outline" data-du-cancel>Cancel</button><button class="btn btn-primary" id="duCreate" disabled>Register units</button>`,
  });
  const form=modal.$("#duForm"), preview=modal.$("#duPreview"), create=modal.$("#duCreate");
  let rows=[], saving=false;
  const invalidate=()=>{ rows=[]; preview.innerHTML=""; create.disabled=true; };
  form.addEventListener("input",invalidate);
  modal.$("[data-du-cancel]").onclick=()=>{if(!saving)modal.close();};
  form.onsubmit=e=>{
    e.preventDefault(); invalidate();
    try {
      rows=buildDeviceUnits(Object.fromEntries(new FormData(form)),state.all);
      preview.innerHTML='<h3>Review units</h3><div style="overflow:auto"><table class="table"><thead><tr><th>Device</th><th>Serial / SKU</th><th>Stock</th></tr></thead><tbody>'+
        rows.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.sku)+'</td><td>1</td></tr>').join("")+'</tbody></table></div>';
      create.disabled=false;
    } catch(err){toast(err.message,"error");}
  };
  create.onclick=async()=>{
    if(saving||!rows.length||!can("inventory"))return;
    try { buildDeviceUnits(Object.fromEntries(new FormData(form)),state.all); }
    catch(err){invalidate();toast(err.message,"error");return;}
    saving=true;
    const restore=setButtonBusy(create,"Registering…");
    try {
      const result=await importProducts(rows);
      toast((result.products?.length||0)+" units registered; "+(result.skipped||0)+" skipped.",result.skipped?"warn":"success");
      modal.close();
      if(onSaved)onSaved();
    } catch(err) {
      invalidate();
      await refreshData().catch(()=>{});
      toast("Registration could not be confirmed. Check Inventory before retrying. "+err.message,"error");
    } finally {saving=false;restore();create.disabled=!rows.length;}
  };
}
