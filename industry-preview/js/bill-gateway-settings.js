import { getConfig } from "./data/backend.js";
import { isDirectUrl } from "./data/direct-config.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { currentStaff, ensureOnlineStaffAuth } from "./staff.js";

// Explicit checks avoid contacting the gateway on every Settings navigation.
export function mountBillGatewaySettings(root) {
  const cfg = getConfig();
  if (currentStaff()?.role !== "admin" || cfg.mode === "local" ||
      !cfg.url || isDirectUrl(cfg.url)) return;
  const card = root.querySelector("#dsCard");
  if (!card || card.querySelector("[data-bill-gateway]")) return;
  const section = document.createElement("section");
  section.dataset.billGateway = "";
  section.className = "gateway-settings";
  section.style.cssText = "margin-top:24px;padding-top:20px;border-top:1px solid var(--border,#dce4e7)";
  section.innerHTML = '<h4 style="margin:0 0 6px">Branded invoice gateway</h4>' +
    '<p class="muted" style="margin:0 0 12px">Manage invoice links at bill.marvels.pro. Your signing key stays on the server.</p>' +
    '<p role="status" aria-live="polite" class="muted">Connection status has not been checked.</p>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-check>Check setup</button>' +
    '<button type="button" class="btn" data-retry hidden style="display:none">Retry setup</button></div>';
  card.appendChild(section);
  const status = section.querySelector('[role="status"]');
  const check = section.querySelector("[data-check]");
  const retry = section.querySelector("[data-retry]");
  let busy = false;
  async function run(operation) {
    if (busy) return;
    busy = true; check.disabled = retry.disabled = true;
    status.textContent = operation === "retry" ? "Setting up gateway…" : "Checking setup…";
    try {
      if (!navigator.onLine) throw new Error("Connect to the internet and try again.");
      if (!await ensureOnlineStaffAuth()) throw new Error("Sign in again to manage the gateway.");
      const result = await createSheetsAdapter(cfg).request("billGatewayManage", { operation },
        { timeoutMs: 90000, retries: 0 });
      status.textContent = result.configured
        ? "Gateway is configured. Generate a link from a completed invoice to verify delivery."
        : "Gateway is not configured. Retry setup to register this store.";
      retry.hidden = !!result.configured;
      retry.style.display = result.configured ? "none" : "";
    } catch (error) {
      const message = String(error?.message || "Gateway setup failed.");
      status.textContent = /Unknown action|authorization policy/i.test(message)
        ? "Update Code.gs and deploy a new Apps Script version first." : message;
      retry.hidden = false;
      retry.style.display = "";
    } finally {
      busy = false; check.disabled = retry.disabled = false;
    }
  }
  check.onclick = () => run("status");
  retry.onclick = () => run("retry");
}
