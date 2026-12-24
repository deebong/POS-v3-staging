import { mountTableEditor } from "./pro-settings-editors.js";
import { backend, getConfig } from "./data/backend.js";
import { state, saveSettings } from "./store.js";
import { tableServiceConfig, validateTableService } from "./data/table-service.js";
import { toast, setButtonBusy } from "./ui.js";

export function mountTableService(root) {
  const form = root.querySelector("#tableServiceForm");
  if (!form) return;
  const cfg = tableServiceConfig(state.settings);
  const enabled = form.elements.namedItem("enabled"), tables = mountTableEditor(form.querySelector("#tableEditor"),cfg.tables);
  const button = form.querySelector("button[type=submit]"), notice = root.querySelector("#tableServiceNotice");
  enabled.checked = cfg.enabled;
  const stateHint=root.querySelector("#tableServiceState"), review=root.querySelector("#tableServiceReview");
  const updateState=()=>{
    stateHint.textContent=enabled.checked
      ? "Table billing is enabled. Existing orders and reservations are preserved."
      : "Counter billing stays available. Saved tables, orders and reservations are preserved.";
    review.hidden=!state.meta.features.includes("restaurant-orders-v1");
  };
  enabled.addEventListener("change",updateState); updateState();
  const menuReady=state.meta.features.includes("restaurant-menu-v1") && getConfig().mode!=="local";
  const menuBox=document.createElement("fieldset");
  menuBox.className="restaurant-menu-settings table-settings-menu";
  const legend=document.createElement("legend"); legend.textContent="Menu categories"; menuBox.append(legend);
  const help=document.createElement("p"); help.className="muted";
  help.textContent=menuReady?"Choose the categories used on your restaurant menu. Products appear when their Inventory category matches.":"Update the Apps Script backend and sync to configure menu categories.";
  menuBox.append(help);
  const checks=document.createElement("div"); checks.className="restaurant-category-checks";
  const addCheck=(c,checked=false)=>{
    const label=document.createElement("label"), box=document.createElement("input");
    box.type="checkbox";box.value=c;box.checked=checked;box.disabled=!menuReady;
    label.append(box,document.createTextNode(" "+c));checks.append(label);
  };
  const suggestions=[...new Set(["Food","Drinks","Snacks","Desserts",...cfg.menuCategories])];
  suggestions.forEach(c=>addCheck(c,cfg.menuCategories.includes(c)));
  menuBox.append(checks);
  const other=[...new Set(state.products.map(p=>p.category).filter(c=>c && !suggestions.includes(c)))].sort((a,b)=>a.localeCompare(b));
  if(other.length && menuReady) {
    const row=document.createElement("div");row.className="restaurant-category-add";
    const select=document.createElement("select");select.className="select";select.setAttribute("aria-label","Add an existing inventory category");
    select.add(new Option("Add an existing inventory category…",""));
    other.forEach(c=>select.add(new Option(c,c)));
    const add=document.createElement("button");add.type="button";add.className="btn btn-outline btn-sm";add.textContent="Add category";
    add.onclick=()=>{if(!select.value)return;addCheck(select.value,true);select.remove(select.selectedIndex);select.value="";add.disabled=select.options.length<2;};
    row.append(select,add);menuBox.append(row);
  }
  form.querySelector(".table-settings-tables").after(menuBox);
  const ready = getConfig().mode === "local" || state.meta.features.includes("table-service-v1");
  if (!ready) {
    notice.textContent = "Update the connected backend and sync before enabling Table Service.";
    enabled.disabled = button.disabled = true;
    tables.setDisabled(true);
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!ready) return;
    let value;
    try {
      value = validateTableService({ enabled: enabled.checked,
        tables: tables.values(),
        menuCategories: menuReady ? [...checks.querySelectorAll("input:checked")].map(x=>x.value) : cfg.menuCategories });
    } catch (err) { toast(err.message, "error"); return; }
    if (state.meta.features.includes("restaurant-orders-v1") && getConfig().mode !== "local") {
      if (!navigator.onLine) return toast("Connect to the internet before changing shared tables.", "warn");
      {
        try {
          const {orders} = await backend.restaurantManage({operation:"list"});
          if (orders.some(o=>o.status==="open" && !value.tables.includes(o.table)))
            return toast("Settle or cancel open orders before removing their tables.", "warn");
        } catch (err) { return toast(err.message || "Could not check open orders.", "error"); }
      }
    }
    if (cfg.enabled && !value.enabled && getConfig().mode !== "local" &&
        !state.meta.features.includes("restaurant-pause-v1"))
      return toast("Update the Apps Script backend and sync before pausing Table Service.", "warn");
    const restore = setButtonBusy(button, "Saving…");
    try {
      await saveSettings({ pluginTableService: JSON.stringify(value) });
      if (getConfig().mode === "hybrid" && navigator.onLine) await backend.sync({ pull:false, throwOnError:true });
      window.dispatchEvent(new CustomEvent("settings:changed"));
      toast("Table Service settings saved.", "success");
    } catch (err) { toast(err.message || "Could not sync settings.", "error"); }
    finally { restore(); }
  });
}
