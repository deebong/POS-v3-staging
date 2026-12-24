import { backend } from "./data/backend.js";
import { state } from "./store.js";
import { esc, openModal, setButtonBusy, toast } from "./ui.js";
import { can } from "./staff.js";
import { warrantyForItem } from "./data/device-warranty.js";

export function openWarrantyLookup() {
  if (!can("inventory")) return;
  const m = openModal({
    title:"Warranty lookup", sub:"Find the original warranty terms by invoice.",
    body:`<form id="warrantyLookup"><label class="field">Invoice number<input class="input" name="invoice" maxlength="80" required /></label>
      <label class="field">Serial number (optional)<input class="input" name="serial" maxlength="40" /></label>
      <button class="btn btn-primary" type="submit">Find warranty</button></form><div id="warrantyResult" aria-live="polite"></div>`
  });
  const form=m.$("#warrantyLookup"), result=m.$("#warrantyResult");
  let busy=false;
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    const invoice=form.elements.invoice.value.trim(), serial=form.elements.serial.value.trim().toUpperCase();
    if(!invoice)return;
    busy=true; result.textContent="Looking up invoice…";
    const restore=setButtonBusy(form.querySelector("button"),"Searching…");
    try {
      const data=await backend.getSale({invoiceNo:invoice});
      if(!data?.sale){result.textContent="Invoice not found or unavailable.";return;}
      const rows=(data.items||[]).filter(i=>i.deviceSerial && (!serial||i.deviceSerial.toUpperCase()===serial));
      if(!rows.length){result.textContent="No matching serialized devices on this invoice.";return;}
      result.innerHTML=rows.map(i=>{
        const w=warrantyForItem(i,data.sale,new Date(),state.settings.invoiceTimezone);
        return '<div class="list-row"><div><b>'+esc(i.name)+'</b><br><small>'+esc(i.deviceSerial)+'</small></div><div>'+
          (w?esc(w.status)+'<br><small>Until '+esc(w.end)+' (exclusive)</small>':"No warranty recorded")+'</div></div>';
      }).join("");
    } catch(err){result.textContent="Lookup failed. "+err.message;toast(err.message,"error");}
    finally{busy=false;restore();}
  };
}
