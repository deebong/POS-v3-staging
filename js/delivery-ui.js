import { backend, getConfig } from "./data/backend.js";
import { state, saveSettings } from "./store.js";
import { PLUGINS, pluginConfig, deliveryZones, DELIVERY_STATES, DELIVERY_LABELS } from "./data/plugins.js";
import { versionAtLeast } from "./data/logic.js";
import { esc, money, openModal, toast, setButtonBusy } from "./ui.js";

export function mountPluginSettings(root) {
  const cfg = pluginConfig(state.settings);
  const form = root.querySelector("#deliveryPluginForm");
  if (!form) return;
  const field = name => form.elements.namedItem(name);
  field("enabled").checked = cfg.enabled;
  for (const k of ["fee","minimum","taxRate","hsn"]) field(k).value = cfg[k];
  field("zones").value = cfg.zones.map(z => `${z.name} | ${z.fee}`).join("\n");
  const ready = getConfig().mode === "local" || versionAtLeast(state.meta.scriptVersion, "3.2.0");
  const note = root.querySelector("#deliveryPluginNotice");
  if (!ready) {
    note.textContent = "Update Code.gs to 3.2.0 and sync before enabling Door Delivery zones.";
    field("enabled").disabled = true;
    form.querySelector("button[type=submit]").disabled = true;
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!ready) return;
    const fee=Number(field("fee").value), minimum=Number(field("minimum").value), taxRate=Number(field("taxRate").value);
    const hsn=field("hsn").value.trim();
    let zones;
    try {
      zones=deliveryZones(field("zones").value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map((line,i)=>{
        const parts=line.split("|");
        if(parts.length!==2 || !parts[1].trim()) throw new Error("Enter each zone as Name | fee.");
        return {id:`zone-${i+1}`,name:parts[0].trim(),fee:Number(parts[1].trim())};
      }));
    } catch(err) { return toast(err.message, "error"); }
    const validMoney=n=>Number.isFinite(n)&&n>=0&&n<=1000000&&Math.round(n*100)===Math.round(n*100+1e-8)&&Math.abs(n*100-Math.round(n*100))<1e-6;
    if (!validMoney(fee)||!validMoney(minimum)||!Number.isFinite(taxRate)||taxRate<0||taxRate>100||
        (hsn&&!/^(?:\d{4}|\d{6}|\d{8})$/.test(hsn))) return toast("Check fee, minimum, tax rate and HSN/SAC.", "error");
    const restore=setButtonBusy(form.querySelector("button[type=submit]"),"Saving…");
    try {
      await saveSettings({ [PLUGINS.doorDelivery.key]: JSON.stringify({enabled:field("enabled").checked,fee,minimum,taxRate,hsn,zones}) });
      if (getConfig().mode==="hybrid" && navigator.onLine) await backend.sync({pull:false,throwOnError:true});
      window.dispatchEvent(new CustomEvent("settings:changed"));
      toast("Door Delivery settings saved.", "success");
    } catch (err) { toast(err.message || "Could not sync settings.", "error"); }
    finally { restore(); }
  });
}

export function openDeliveryOrders() {
  const modal=openModal({title:"Delivery orders",sub:"Recent delivery invoices",size:"lg",body:"",
    footer:'<button class="btn btn-outline" data-close>Close</button>'});
  modal.$("[data-close]").onclick=()=>modal.close();
  const render=()=>{
    const orders=state.sales.filter(s=>s.delivery && s.status!=="voided");
    modal.body.innerHTML=orders.length ? orders.map(s=>{
      const d=s.delivery, i=DELIVERY_STATES.indexOf(d.status), next=DELIVERY_STATES[i+1];
      return `<div class="card card-pad" style="margin-bottom:12px">
        <b>${esc(s.invoiceNo)}</b> · ${esc(DELIVERY_LABELS[d.status]||d.status)} · ${money(s.total)}
        <p>${esc(d.name)} · ${esc(d.phone)}<br>${esc(d.address)}</p>
        ${d.zoneName?`<p>Zone: ${esc(d.zoneName)}</p>`:""}
        ${d.instructions?`<p>${esc(d.instructions)}</p>`:""}
        <label>Assigned to <input class="input" data-assignee="${esc(s.invoiceNo)}" maxlength="80" value="${esc(d.assignee||"")}"></label>
        <div class="tools"><button class="btn btn-outline" data-delivery-save="${esc(s.invoiceNo)}" data-status="${esc(d.status)}">Save assignment</button>
        ${next?`<button class="btn btn-primary" data-delivery-save="${esc(s.invoiceNo)}" data-status="${esc(next)}">${esc(DELIVERY_LABELS[next])}</button>`:""}</div>
      </div>`;
    }).join("") : '<p class="muted">No delivery orders yet.</p>';
  };
  modal.body.addEventListener("click",async e=>{
    const btn=e.target.closest("[data-delivery-save]");
    if(!btn) return;
    const invoiceNo=btn.dataset.deliverySave;
    const input=[...modal.body.querySelectorAll("[data-assignee]")].find(x=>x.dataset.assignee===invoiceNo);
    const restore=setButtonBusy(btn,"Saving…");
    try {
      const res=await backend.updateDelivery({invoiceNo,status:btn.dataset.status,assignee:input?.value||""});
      if(!res?.sale) throw new Error("Delivery update unavailable.");
      const index=state.sales.findIndex(s=>s.invoiceNo===invoiceNo);
      if(index>=0) state.sales[index]={...state.sales[index],...res.sale};
      render(); toast("Delivery updated.", "success");
    } catch(err) { toast(err.message||"Could not update delivery.", "error"); }
    finally { restore(); }
  });
  render();
}

