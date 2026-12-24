import { industryEnabled } from "./data/industry-controls.js";
import { can } from "./staff.js";
import { buildClothingVariants, validateVariantRows } from "./data/clothing-variants.js";
import { importProducts, refreshData, state } from "./store.js";
import { esc, openModal, setButtonBusy, toast } from "./ui.js";

export function openClothingVariants(onSaved) {
  if (!can("inventory") || !industryEnabled(state.settings,"clothing")) return;
  const modal = openModal({
    title: "Clothing variants",
    sub: "Create individual products for each size and colour.",
    size: "lg",
    body: `<form id="cvForm" class="form-grid" autocomplete="off">
      <label class="field span-2">Product name<input class="input" name="name" maxlength="120" required placeholder="Cotton T-shirt" /></label>
      <label class="field">Category<input class="input" name="category" maxlength="60" value="Clothing" /></label>
      <label class="field">Base SKU<input class="input" name="baseSku" maxlength="20" required placeholder="TS100" /></label>
      <label class="field">Sizes<textarea class="input" name="sizes" required placeholder="S, M, L"></textarea></label>
      <label class="field">Colours<textarea class="input" name="colors" required placeholder="Black, Navy"></textarea></label>
      <div class="hint span-2">Separate sizes and colours with commas or new lines. Create up to 50 variants.</div>
      <label class="field">Selling price<input class="input" name="price" type="number" min="0" step="0.01" required /></label>
      <label class="field">Cost price<input class="input" name="cost" type="number" min="0" step="0.01" value="0" required /></label>
      <label class="field">GST rate (%)<input class="input" name="taxRate" type="number" min="0" max="100" step="0.01" value="0" required /></label>
      <label class="field">HSN (optional)<input class="input" name="hsn" maxlength="8" /></label>
      <label class="field">Opening stock per variant<input class="input" name="stock" type="number" min="0" step="1" value="0" required /></label>
      <label class="field">Reorder level<input class="input" name="reorderLevel" type="number" min="0" step="1" value="10" required /></label>
      <div class="span-2"><button class="btn btn-outline" type="submit">Preview variants</button></div>
    </form><div id="cvPreview" aria-live="polite"></div>`,
    footer: `<button class="btn btn-outline" data-cv-cancel>Cancel</button><button class="btn btn-primary" id="cvCreate" disabled>Create variants</button>`,
  });
  const form = modal.$("#cvForm"), preview = modal.$("#cvPreview"), create = modal.$("#cvCreate");
  let rows = [], saving = false;
  const invalidate = () => { rows = []; preview.innerHTML = ""; create.disabled = true; };
  form.addEventListener("input", invalidate);
  modal.$("[data-cv-cancel]").onclick = () => { if (!saving) modal.close(); };
  form.onsubmit = e => {
    e.preventDefault();
    invalidate();
    try {
      rows = buildClothingVariants(Object.fromEntries(new FormData(form)));
      validateVariantRows(rows, state.all);
      preview.innerHTML = '<h3>Review variants</h3><p class="hint">Each row becomes a separate product. Adjust its price or stock before creating.</p>' +
        '<div style="overflow:auto"><table class="table"><thead><tr><th>Product / SKU</th><th>Price</th><th>Stock</th></tr></thead><tbody>' +
        rows.map((r,i) => '<tr><td>' + esc(r.name) + '<br><small>' + esc(r.sku) + '</small></td>' +
          '<td><input class="input" aria-label="Price for ' + esc(r.sku) + '" data-price="' + i + '" type="number" min="0" step="0.01" value="' + r.price + '"></td>' +
          '<td><input class="input" aria-label="Stock for ' + esc(r.sku) + '" data-stock="' + i + '" type="number" min="0" step="1" value="' + r.stock + '"></td></tr>').join("") +
        '</tbody></table></div>';
      create.disabled = false;
    } catch (err) { rows = []; toast(err.message, "error"); }
  };
  create.onclick = async () => {
    if (saving || !rows.length) return;
    try {
      preview.querySelectorAll("[data-price]").forEach(el => { rows[Number(el.dataset.price)].price = el.value; });
      preview.querySelectorAll("[data-stock]").forEach(el => { rows[Number(el.dataset.stock)].stock = el.value; });
      validateVariantRows(rows, state.all);
    } catch (err) { toast(err.message, "error"); return; }
    saving = true;
    const restore = setButtonBusy(create, "Creating variants…");
    try {
      const result = await importProducts(rows);
      const count = result.products?.length || 0;
      toast(count + " variants created; " + (result.skipped || 0) + " skipped.", result.skipped ? "warn" : "success");
      modal.close();
      if (onSaved) onSaved();
    } catch (err) {
      invalidate();
      await refreshData().catch(() => {});
      toast("Import could not be confirmed. Check Inventory before retrying. " + err.message, "error");
    } finally { saving = false; restore(); create.disabled = !rows.length; }
  };
}
