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
  help.textContent=menuReady?"Select restaurant categories. Food and Drinks are suggestions. Assign products the same category in Inventory to show them on the menu.":"Update the Apps Script backend and sync to configure menu categories.";
  menuBox.append(help);
  const categories=[...new Set(["Food","Drinks",...state.products.map(p=>p.category),...cfg.menuCategories].filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  const checks=document.createElement("div"); checks.className="restaurant-category-checks";
  categories.forEach(c=>{
    const label=document.createElement("label"), box=document.createElement("input");
    box.type="checkbox";box.value=c;box.checked=cfg.menuCategories.includes(c);box.disabled=!menuReady;
    label.append(box,document.createTextNode(" "+c));checks.append(label);
  });
  if(!categories.length)checks.textContent="Add products with categories in Inventory first.";
  menuBox.append(checks);form.querySelector(".table-settings-tables").after(menuBox);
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
