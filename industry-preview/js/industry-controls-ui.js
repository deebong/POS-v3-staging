import { can } from "./staff.js";
import { state, saveSettings } from "./store.js";
import { openModal, setButtonBusy, toast } from "./ui.js";
import { industryEnabled } from "./data/industry-controls.js";

export function openIndustryControls() {
  if (!can("settings")) return;
  const m=openModal({
    title:"Industry tool access",
    sub:"Choose which optional builders are available on this POS.",
    body:`<form id="industryControls" class="form-grid">
      <label class="field span-2"><span><input type="checkbox" name="clothing"> Clothing Variant Builder</span><small class="hint">Create size and colour variants.</small></label>
      <label class="field span-2"><span><input type="checkbox" name="computer"> Computer Device Registration</span><small class="hint">Register serialized devices with warranty terms.</small></label>
      <p class="hint span-2">Existing products, sales, returns and warranty lookups remain available. Restaurant tables are configured on the catalog card.</p>
    </form>`,
    footer:`<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-primary" data-save>Save controls</button>`
  });
  const f=m.$("#industryControls"), btn=m.$("[data-save]");
  f.elements.clothing.checked=industryEnabled(state.settings,"clothing");
  f.elements.computer.checked=industryEnabled(state.settings,"computer");
  m.$("[data-cancel]").onclick=()=>m.close();
  btn.onclick=async()=>{
    if(btn.disabled || !can("settings"))return;
    const restore=setButtonBusy(btn,"Saving…");
    try{
      await saveSettings({industryClothingEnabled:String(f.elements.clothing.checked),industryComputerEnabled:String(f.elements.computer.checked)});
      window.dispatchEvent(new CustomEvent("settings:changed"));
      m.close(); toast("Industry controls saved","success");
    }catch(err){toast(err.message,"error");}
    finally{restore();}
  };
}
