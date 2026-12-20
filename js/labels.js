// Product QR / barcode label generator and printer.
import { barcodeUrl } from "./barcode.js";
import { qrUrl } from "./qr.js";
import { catTint, categoryCounts, state } from "./store.js";
import { labelOverride } from "./data/logic.js";
import { $, $$, debounce, esc, hydrateIcons, icon, money, num, printHtml, toast } from "./ui.js";

export const LABEL_SIZES = {
  sm: "Compact · 46 × 22 mm",
  md: "Standard · 62 × 32 mm",
  lg: "Large · 90 × 50 mm",
};

const labelBasePt = { sm: {name:8,sku:6.5,price:11},md:{name:10,sku:7.5,price:15},lg:{name:14,sku:9,price:22} };
const fontPct = (product,key) => labelOverride(product[key]) || labelOverride(state.settings[key]) || 100;

/** items: [{ product, copies }] — labelName is a display-only override, never an inventory rename. */
export function labelSheetHtml(items, { size = "md", showPrice = true, showName = true, showSku = true } = {}) {
  const type = state.settings.productLabelCode === "barcode" ? "barcode" : "qr";
  const cells = [];
  for (const { product: p, copies, batch } of items) {
    const expiry = batch?.expiryDate || "";
    const labelName = String(p.labelName ?? p.name ?? "");
    const nameLength = Array.from(labelName).length;
    const fitClass = nameLength > (size === "sm" ? 27 : size === "md" ? 42 : 60)
      ? "name-fit-tight"
      : nameLength > (size === "sm" ? 18 : size === "md" ? 28 : 40)
        ? "name-fit-compact"
        : "";
    const base=labelBasePt[size] || labelBasePt.md;
    const nameFit=fitClass==="name-fit-tight"?.76:fitClass==="name-fit-compact"?.88:1;
    const namePt=(base.name*fontPct(p,"labelNamePct")/100*nameFit).toFixed(2);
    const skuPt=(base.sku*fontPct(p,"labelSkuPct")/100).toFixed(2);
    const pricePt=(base.price*fontPct(p,"labelPricePct")/100).toFixed(2);
    for (let i = 0; i < copies; i++) {
      cells.push(`
      <div class="plabel sz-${size} type-${type} ${!showName&&!showSku&&!showPrice&&!expiry?"code-only":""}" style="--label-name-size:${namePt}pt;--label-sku-size:${skuPt}pt;--label-price-size:${pricePt}pt">
        <img class="${type === "barcode" ? "barcode-img" : "qr-img"}" alt="${type === "barcode" ? "Barcode" : "QR"} ${esc(type === "barcode" ? (p.barcode || p.sku) : p.sku)}" src="${type === "barcode" ? barcodeUrl(p.barcode || p.sku) : qrUrl(p.sku, { format: "svg" })}" />
        ${showName || showSku || showPrice || expiry ? `<div class="txt">
          ${showName ? `<div class="n ${fitClass}">${esc(labelName)}${p.nameTa && p.labelName == null ? `<small class="secondary-name" lang="ta">${esc(p.nameTa)}</small>` : ""}</div>` : ""}
          ${showSku ? `<div class="s">${esc(p.sku)}</div>` : ""}
          ${showPrice ? `<div class="p">${money(p.price)}<span style="font-size:.55em;font-weight:600"> /${esc(p.unit)}</span></div>` : ""}
          ${expiry ? `<div class="s">Expiry ${esc(expiry)}</div>` : ""}
        </div>` : ""}
      </div>`);
    }
  }
  return `<div class="label-sheet">${cells.join("")}</div>`;
}

export function printLabels(items, opts) {
  const total = items.reduce((s, i) => s + i.copies, 0);
  if (!total) return toast("Select at least one product", "warn");
  printHtml(labelSheetHtml(items, opts));
}

export function refresh() {
  /* keep the current selection during background syncs */
}

export async function mount(el) {
  const F = { search: "", category: "all", size: "md", copies: 1, showName: true, showSku: true, showPrice: true };
  const selected = new Set();
  const batchChoices = new Map();
  const displayNames = new Map(); // Unsaved, print-session-only names; never alter Inventory records

  el.innerHTML = `
  <div class="view-enter">
    <div class="page-head">
      <div><h2>Product Labels</h2><p id="labelSub"></p></div>
      <div class="actions"><button class="btn btn-primary" id="lPrint">${icon("printer")} <span id="lPrintText">Print labels</span></button></div>
    </div>
    <div class="card">
      <div class="label-toolbar">
        <div class="label-filter-row">
        <div class="field" style="flex:1;min-width:200px"><label>Search</label>
          <div class="search-box"><span data-icon="search"></span><input class="input" id="lSearch" placeholder="Name or SKU…" /></div></div>
        <div class="field"><label>Category</label><select class="select" id="lCat"></select></div>
        <div class="field"><label>Label size</label><select class="select" id="lSize">${Object.entries(LABEL_SIZES)
          .map(([k, v]) => `<option value="${k}" ${k === "md" ? "selected" : ""}>${v}</option>`)
          .join("")}</select></div>
        <div class="field" style="width:96px"><label>Copies</label><input class="input" id="lCopies" type="number" min="1" max="50" value="1" /></div>
        </div>
        <div class="label-action-row">
          <div class="label-visibility" role="group" aria-label="Label content">
            <label><input type="checkbox" id="lName" checked /> Product name</label>
            <label><input type="checkbox" id="lSku" checked /> SKU</label>
            <label><input type="checkbox" id="lPrice" checked /> Price</label>
          </div>
          <div class="label-selection-actions" role="group" aria-label="Label selection">
            <button class="btn btn-outline" id="lAll">Select all</button>
            <button class="btn btn-ghost" id="lNone">Clear</button>
          </div>
        </div>
      </div>
      <div class="label-layout-hint muted">Every product below previews the selected print size. Click a label to select it; use Edit name to shorten the printed name for this session only.</div>

      <div class="label-grid" id="lGrid"></div>
    </div>
  </div>`;
  hydrateIcons(el);

  const cat = $("#lCat", el);
  cat.innerHTML =
    `<option value="all">All categories</option>` + categoryCounts().map(([c]) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

  const visible = () => {
    const q = F.search.toLowerCase();
    return state.products.filter(
      (p) => (F.category === "all" || p.category === F.category) && (!q || p.name.toLowerCase().includes(q) || (p.nameTa || "").toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode || "").toLowerCase().includes(q)),
    );
  };

  const labelType = () => state.settings.productLabelCode === "barcode" ? "barcode" : "qr";
  const labelDescription = () =>
    labelType() === "barcode"
      ? "Print shelf & package labels using product barcodes. Products without a barcode use their SKU as a Code 128 fallback."
      : "Print shelf & package labels. Each QR encodes the product SKU — scan it at the POS to add the item instantly.";

  function updatePrintBtn() {
    const n = selected.size * F.copies;
    $("#lPrintText", el).textContent = selected.size ? `Print ${n} label${n > 1 ? "s" : ""}` : "Print labels";
  }

  const labelOptions = () => ({size:F.size,showName:F.showName,showSku:F.showSku,showPrice:F.showPrice});
  const displayedProduct = product => displayNames.has(product.id) ? {...product,labelName:displayNames.get(product.id)} : product;
  const labelBatches = p => (p.stockBatches || []).filter(batch => batch.quantity > 0 && batch.expiryDate);
  const labelItem = (p, copies) => ({ product: displayedProduct(p), copies, batch: labelBatches(p).find(batch => batch.id === batchChoices.get(p.id)) });
  const selectedItems = () => state.products.filter(p => selected.has(p.id)).map(p => labelItem(p, F.copies));
  const selectClass = () => "label-card "+F.size;

  function render() {
    const list = visible();
    $("#lGrid", el).innerHTML = list.length
      ? list.map(p => `
      <div class="${selectClass()} ${selected.has(p.id) ? "selected" : ""}" data-id="${p.id}">
        <button type="button" class="label-select" data-select="${p.id}" aria-pressed="${selected.has(p.id)}" aria-label="${selected.has(p.id)?"Deselect":"Select"} label ${esc(p.name)}">${icon(selected.has(p.id)?"check":"plus")}</button>
        <div class="label-print-preview">${labelSheetHtml([labelItem(p, 1)],labelOptions())}</div>
        <div class="label-card-actions">
          <span class="label-product-hint" title="${esc(p.name)}">${esc(p.name)}</span>
          <button type="button" class="btn btn-sm btn-outline" data-edit-name="${p.id}">${icon("edit")} Edit name</button>
        </div>
        ${labelBatches(p).length ? `<label>Expiry batch
          <select class="select" data-label-batch="${p.id}">
            <option value="">No expiry on label</option>
            ${labelBatches(p).map(batch => `<option value="${esc(batch.id)}" ${batchChoices.get(p.id) === batch.id ? "selected" : ""}>${esc(batch.expiryDate)} · ${num(batch.quantity)} ${esc(p.unit)}</option>`).join("")}
          </select></label>` : ""}
        ${displayNames.has(p.id)?'<span class="label-temp-note">Print-only name</span>':""}
      </div>`).join("")
      : `<div class="empty" style="grid-column:1/-1"><h4>No products match</h4></div>`;
    updatePrintBtn();
    hydrateIcons($("#lGrid",el));
  }

  $("#lGrid", el).addEventListener("click", e => {
    const card = e.target.closest(".label-card");
    if (!card) return;
    const id = Number(card.dataset.id);
    const p = state.products.find(item=>item.id===id);
    if (!p) return;
    if (e.target.closest("[data-edit-name]")) {
      if (card.querySelector(".label-name-editor")) return;
      const panel = document.createElement("div");
      panel.className="label-name-editor";
      panel.innerHTML = `<label>Printed product name</label><input class="input" maxlength="120" aria-label="Printed product name" value="${esc(displayNames.get(id)??p.name)}"><div class="label-name-buttons"><button type="button" class="btn btn-sm btn-primary" data-save-name>Apply</button><button type="button" class="btn btn-sm btn-outline" data-reset-name>Use original</button><button type="button" class="btn btn-sm btn-ghost" data-cancel-name>Cancel</button></div>`;
      card.append(panel);
      panel.querySelector("input").focus();
      return;
    }
    const editor=card.querySelector(".label-name-editor");
    if (editor && e.target.closest("[data-save-name],[data-reset-name],[data-cancel-name]")) {
      if (e.target.closest("[data-save-name]")) {
        const v=editor.querySelector("input").value.trim();
        if (!v) return toast("Printed label name cannot be empty.","warn");
        if (v===p.name) displayNames.delete(id); else displayNames.set(id,v);
      }
      if (e.target.closest("[data-reset-name]")) displayNames.delete(id);
      if (!e.target.closest("[data-cancel-name]") && !selected.has(id)) selected.add(id);
      render();
      return;
    }
    if (e.target.closest("[data-select]")) {
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      render();
      return;
    }
    if (e.target.closest("input,button,select,label")) return;
    if (selected.has(id)) selected.delete(id); else selected.add(id);
    render();
  });
  $("#lGrid", el).addEventListener("change", event => {
    const select = event.target.closest("[data-label-batch]");
    if (!select) return;
    if (select.value) batchChoices.set(Number(select.dataset.labelBatch), select.value);
    else batchChoices.delete(Number(select.dataset.labelBatch));
    render();
  });
  $("#lGrid", el).addEventListener("keydown",e=>{if(e.key==="Enter" && e.target.matches(".label-name-editor input")){e.preventDefault();e.target.closest(".label-name-editor").querySelector("[data-save-name]").click();}});
  $("#lSearch", el).addEventListener("input", debounce((e) => { F.search = e.target.value.trim(); render(); }, 150));
  cat.onchange = () => { F.category = cat.value; render(); };
  $("#lSize", el).onchange = e => { F.size=e.target.value; render(); };
  $("#lCopies", el).oninput = (e) => {
    F.copies = Math.min(Math.max(parseInt(e.target.value, 10) || 1, 1), 50);
    updatePrintBtn();
    render();
  };
  for (const [id,key] of [["lName","showName"],["lSku","showSku"],["lPrice","showPrice"]]) $("#"+id,el).onchange=e=>{F[key]=e.target.checked;render();};
  $("#lAll", el).onclick = () => { visible().forEach((p) => selected.add(p.id)); render(); };
  $("#lNone", el).onclick = () => { selected.clear(); render(); };
  $("#lPrint", el).onclick = () => {
    printLabels(selectedItems(),labelOptions());
  };
  render();
}
