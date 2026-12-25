import { isDirectUrl, directOperation } from "./direct-config.js";
// Google Sheets backend: talks to the Apps Script web app in apps-script/Code.gs.
// Used directly by "Google Sheets live" mode and as the sync transport of the offline-first mode.
//
// The request is a "simple" CORS request (Content-Type: text/plain) so the browser never sends a
// preflight — Apps Script web apps don't answer OPTIONS. The response is JSON.

export function createSheetsAdapter({ url, key }) {
  async function call(action, payload = {}, { timeoutMs = 45000, retries = 1 } = {}) {
    const direct = isDirectUrl(url);
    const needsId = /^(archiveDemoProducts|saveProduct|adjustStock|saveCustomer|saveSettings|voidSale|authSyncStaff|backupNow|uploadImage|returnsCreate|updateProductTax|deleteProduct|updateDelivery|auditAppend|importProducts|importBulk|createInvoiceShare|revokeInvoiceShares|backupRestore)$/.test(action) || (action === "loyaltyManage" && payload?.operation === "rate");
    const operation = direct && needsId && !payload.operationId ? await directOperation(action, payload) : null;
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const storedToken=localStorage.getItem("marvels.auth.token") || sessionStorage.getItem("marvels.auth.token") || "";
        const sentToken=payload.authToken ?? storedToken;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8", Accept: "application/json,text/plain,*/*" },
          body: JSON.stringify({ action, ...(key ? { key } : {}), ...(sentToken ? {authToken:sentToken} : {}), ...payload, ...(operation ? {operationId:operation.id} : {}) }),
          redirect: "follow",
          cache: "no-store",
          signal: ctrl.signal,
        });

        const responseText = await res.text();
        let data = null;
        try {
          data = JSON.parse(responseText);
        } catch {
          lastError = new Error(res.status === 404
            ? "Google Sheets returned a non-JSON response (HTTP 404). The saved Apps Script URL does not resolve to a deployed Web App. Open Settings > Data storage & sync, test the connection, and replace the URL with the current deployed Web App URL ending in /exec."
            : `Google Sheets returned a non-JSON response (HTTP ${res.status}). The Apps Script Web App may be unavailable or the deployment URL may be outdated.`);
          if (attempt < retries) {
            await new Promise((resolve) => setTimeout(resolve, 700));
            continue;
          }
          throw lastError;
        }

        if (!res.ok) throw new Error((data && data.error) || `Google Sheets returned HTTP ${res.status}`);
        if (!data || !data.ok) {
          const message = (data && data.error) || "Request failed";
          if (/Authentication required or session expired|Sign in again/i.test(message) &&
              !/^(authChallenge|authLogin|authLogout|authStatus|saveSettings|uploadImage|syncBatch)$/.test(action)) {
            // An old in-flight request must not revoke a newly switched operator.
            const currentToken=localStorage.getItem("marvels.auth.token") || sessionStorage.getItem("marvels.auth.token") || "";
            if(currentToken===sentToken){
              localStorage.removeItem("marvels.auth.token");
              sessionStorage.removeItem("marvels.auth.token");
              if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("auth:expired", { detail: { action, message } }));
            }
          }
          throw new Error(message);
        }
        operation?.complete();
        return data;
      } catch (e) {
        lastError = e;
        if (e && e.name === "AbortError") {
          throw new Error(`Google Sheets took too long to respond (${Math.round(timeoutMs / 1000)}s). Check the Apps Script Web App deployment.`);
        }
        const errorText = String(e && e.message);
        const retryable = !/HTTP 404/.test(errorText) && /non-JSON response|Couldn't reach Google Sheets|Failed to fetch|NetworkError|Load failed/i.test(errorText);
        if (attempt < retries && retryable) {
          await new Promise((resolve) => setTimeout(resolve, 700));
          continue;
        }
        throw e && e.message ? e : new Error("Couldn't reach Google Sheets. Check your connection and the Web App URL.");
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError || new Error("Couldn't reach Google Sheets. Check your connection and the Web App URL.");
  }

  async function importDirect(action, payload = {}) {
    const parent = await directOperation(action, payload);
    const products = Array.isArray(payload.products) ? payload.products : [];
    const sales = action === "importBulk" && Array.isArray(payload.sales) ? payload.sales : [];
    const out = { products: [], skipped: 0, productsAdded: 0, productsSkipped: 0, salesAdded: 0, salesSkipped: 0 };
    let index = 0;
    const part = async (p, s, settings) => {
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parent.id + ":" + index++));
      const operationId = [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
      const r = await call(action, { products: p, sales: s, renumber: !!payload.renumber, ...(settings ? { settings } : {}), operationId }, { timeoutMs: 180000, retries: 0 });
      out.products.push(...(r.products || []));
      for (const key of ["skipped", "productsAdded", "productsSkipped", "salesAdded", "salesSkipped"]) out[key] += Number(r[key] || 0);
    };
    for (let i = 0; i < products.length; i += 25) await part(products.slice(i, i + 25), [], null);
    for (let i = 0; i < sales.length; i += 10) await part([], sales.slice(i, i + 10), null);
    if (action === "importBulk" && payload.settings && Object.keys(payload.settings).length) await part([], [], payload.settings);
    parent.complete();
    return out;
  }

  return {
    request: (action, payload, options) => call(action, payload, options),
    loyaltyManage: (arg) => call("loyaltyManage", arg, { retries: 0 }),
    whatsappManage: (arg) => call("whatsappManage", arg, { retries: 0 }),
    shopManage: (arg) => call("shopManage", arg, { retries: 0 }),
    kind: "sheets",
    // Connectivity/auth probes must fail fast. They must never make the operator wait through
    // two 45-second attempts when the Apps Script deployment is stale or unavailable.
    ping: () => call("ping", {}, { timeoutMs: 20000, retries: 1 }),
    authChallenge: (arg) => call("authChallenge", arg, { timeoutMs: 25000, retries: 1 }),
    authLogin: (arg) => call("authLogin", arg, { timeoutMs: 25000, retries: 0 }),
    authLogout: (payload = {}) => call("authLogout", payload, { timeoutMs: 15000, retries: 0 }),
    // Staff provisioning is background work. Apps Script can be cold or briefly busy;
    // give it a real retry window instead of surfacing an 8–15s timeout to the operator.
    authSyncStaff: (arg) => call("authSyncStaff", arg, { timeoutMs: 45000, retries: 2 }),
    authStatus: () => call("authStatus", {}, { timeoutMs: 20000, retries: 1 }),
    authDirectory: () => call("authDirectory", {}, { timeoutMs: 20000, retries: 0 }),
    installationStatus: () => call("installationStatus", {}, { timeoutMs: 12000, retries: 0 }),
    initialize: (arg) => call("initialize", arg, { timeoutMs: 120000, retries: 0 }),
    authDevices: () => call("authDevices", {}, { timeoutMs: 12000, retries: 0 }),
    authRevokeDevice: (arg) => call("authRevokeDevice", arg, { timeoutMs: 12000, retries: 0 }),
    bootstrap: (opts) => call("bootstrap", opts || {}),
    procurementBootstrap: () => call("procurementBootstrap", {}, { timeoutMs: 30000, retries: 0 }),
    procurementSync: (arg) => call("procurementSync", arg, { timeoutMs: 30000, retries: 0 }),
    archiveDemoProducts: (arg) => { if(isDirectUrl(url)) throw new Error("Starter catalog management requires the Apps Script backend."); return call("archiveDemoProducts",arg,{timeoutMs:60000,retries:0}); },
    saveProduct: (arg) => call("saveProduct", arg),
    updateProductTax: (arg) => call("updateProductTax",arg,{timeoutMs:60000,retries:0}),
    deleteProduct: (arg) => call("deleteProduct", arg),
    adjustStock: (arg) => call("adjustStock", arg),
    importProducts: (arg) => isDirectUrl(url) ? importDirect("importProducts", arg) : call("importProducts", arg, { timeoutMs: 120000 }),
    checkout: (arg) => call("checkout", arg),
    restaurantManage: (arg) => {
      if (isDirectUrl(url)) throw new Error("Restaurant orders currently require the Apps Script backend.");
      return call("restaurantManage", arg, { retries: 0 });
    },
    updateDelivery: (arg) => call("updateDelivery", arg),
    voidSale: (arg) => call("voidSale", arg),
    getSale: (arg) => call("getSale", arg),
    createInvoiceShare: (arg) => call("createInvoiceShare",arg,{retries:0}),
    revokeInvoiceShares: (arg) => call("revokeInvoiceShares",arg,{retries:0}),
    saveCustomer: (arg) => call("saveCustomer", arg),
    saveSettings: (arg) => call("saveSettings", arg),
    syncBatch: (arg) => call("syncBatch", arg, { timeoutMs: 180000 }),
    importBulk: (arg) => isDirectUrl(url) ? importDirect("importBulk", arg) : call("importBulk", arg, { timeoutMs: 280000 }),
    uploadImage: (arg) => call("uploadImage", arg, { timeoutMs: 120000 }),
    backupStatus: () => call("backupStatus"),
    backupSetup: (arg) => call("backupSetup", arg),
    backupNow: (arg) => call("backupNow", arg, { timeoutMs: 180000 }),
    backupVerify: async () => {
      if (!isDirectUrl(url)) return call("backupVerify");
      const status = await call("backupStatus");
      const latest = [...(status.backups || [])].sort((a,b) => String(b.created).localeCompare(String(a.created)))[0];
      if (!latest) throw new Error("No staging backup is available to verify.");
      return call("backupVerify", { backupId: latest.id });
    },
    backupRestore: async (arg) => {
      const result = await call("backupRestore", arg, { timeoutMs: 180000, retries: 0 });
      if (isDirectUrl(url)) {
        const { clearAuthToken } = await import("../auth.js");
        clearAuthToken();
        window.dispatchEvent(new CustomEvent("auth:expired", { detail: { action: "backupRestore", message: "Sign in again after restore." } }));
      }
      return result;
    },
    auditAppend: (arg) => call("auditAppend", arg),
    status: () => ({ mode: "sheets", online: navigator.onLine, pending: 0 }),
    exportData: async () => null,
  };
}
