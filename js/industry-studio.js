import { industryEnabled } from "./data/industry-controls.js";
import { openIndustryControls } from "./industry-controls-ui.js";
import { can } from "./staff.js";
import { state } from "./store.js";
import { tableServiceConfig } from "./data/table-service.js";
import { openWarrantyLookup } from "./device-warranty-ui.js";
import { openDeviceUnits } from "./device-units-ui.js";
import { openClothingVariants } from "./clothing-ui.js";

const icons = {
  restaurant: '<path d="M4 11h16M6 11a6 6 0 0 1 12 0M3 15h18M6 19h12M12 3v2"/>',
  clothing: '<path d="m8 3 4 2 4-2 5 4-3 5-2-1v10H8V11l-2 1-3-5 5-4Z"/>',
  computer: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
};
function glyph(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}

const catalog = [
  { id:"restaurant", title:"Restaurant", feature:"Table Service", description:"Attach a table reference to paid invoices for dine-in service.", action:"Configure", detail:"Table references" },
  { id:"clothing", title:"Clothing retail", feature:"Variant Builder", description:"Create size and colour combinations with unique SKUs and opening stock.", action:"Open builder", detail:"Size & colour variants" },
  { id:"computer", title:"Computer stores", feature:"Device Units", description:"Register individually stocked devices using unique serial numbers.", action:"Register units", detail:"Serialized inventory" },
];

export function mountIndustryStudio(root) {
  const host = root.querySelector("#industryCatalog");
  const form = root.querySelector("#tableServiceForm");
  if (!host || !form) return () => {};
  host.innerHTML = '<div class="industry-intro"><div><span class="industry-eyebrow">INDUSTRY CATALOG</span><h4>Tools for your business</h4><p>Explore industry tools and configure the ones that fit your store.</p></div><button type="button" class="btn btn-outline btn-sm" data-industry-controls>Manage tools</button></div>' +
    '<div class="industry-grid">' + catalog.map(item =>
      '<article class="industry-card industry-' + item.id + '">' +
      '<div class="industry-card-top"><span class="industry-icon">' + glyph(item.id) + '</span><span class="industry-status" data-status="' + item.id + '"></span></div>' +
      '<div class="industry-card-body"><span class="industry-kicker">' + item.detail + '</span><h5>' + item.title + '</h5><p>' + item.description + '</p></div>' +
      '<button type="button" class="industry-action" data-industry="' + item.id + '"' +
      (item.id === "restaurant" ? ' aria-controls="tableServiceForm" aria-expanded="false"' : '') +
      '>' + item.action + glyph("arrow") + '</button>' + (item.id === "computer" ? '<button type="button" class="industry-action" data-warranty>Warranty lookup</button>' : '') + '</article>'
    ).join("") + '</div>';
  host.insertAdjacentHTML("afterbegin", '<div class="card card-pad" style="margin-bottom:14px"><b>Industry demo studio</b><p class="muted">Explore isolated sample stores and the computer PC builder without changing inventory.</p><a class="btn btn-outline" href="./demos.html#computer" target="_blank" rel="noopener">Open demo studio</a></div>');
  const restaurant = host.querySelector('[data-industry="restaurant"]');
  const clothing = host.querySelector('[data-industry="clothing"]');
  const computer = host.querySelector('[data-industry="computer"]');
  host.querySelector("[data-industry-controls]").onclick = openIndustryControls;
  const updateStatus = () => {
    const enabled = tableServiceConfig(state.settings).enabled;
    const status = host.querySelector('[data-status="restaurant"]');
    status.textContent = enabled ? "Enabled" : "Available";
    status.dataset.tone = enabled ? "active" : "available";
    for (const [id,button] of [["clothing",clothing],["computer",computer]]) {
      const enabled=industryEnabled(state.settings,id), badge=host.querySelector('[data-status="'+id+'"]');
      badge.textContent=enabled?"Enabled":"Disabled";
      badge.dataset.tone=enabled?"active":"planned";
      button.disabled=!enabled || !can("inventory");
    }
  };
  form.hidden = true;
  restaurant.addEventListener("click", () => {
    if (!can("settings")) return;
    form.hidden = !form.hidden;
    restaurant.setAttribute("aria-expanded", String(!form.hidden));
    restaurant.firstChild.textContent = form.hidden ? "Configure" : "Close settings";
    if (!form.hidden) form.querySelector("input")?.focus();
  });
  clothing.addEventListener("click", () => {
    if (can("inventory")) openClothingVariants();
  });

  host.querySelector("[data-warranty]").addEventListener("click", openWarrantyLookup);

  computer.addEventListener("click", () => { if (can("inventory")) openDeviceUnits(); });
  window.addEventListener("settings:changed", updateStatus);
  updateStatus();
  return () => window.removeEventListener("settings:changed", updateStatus);
}
