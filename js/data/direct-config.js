// Direct Sheets is deliberately restricted to the staging service.
export function isDirectUrl(value) {
  try {
    const u = new URL(String(value || ""));
    return u.protocol === "https:" && u.hostname === "onboarding-staging.marvels.pro" &&
      !u.port && !u.username && !u.password && !u.hash &&
      /^\/(?:[A-Za-z0-9_-]+\/)*pos-api\.php$/.test(u.pathname) &&
      [...u.searchParams.keys()].length === 1 && /^[a-f0-9]{64}$/.test(u.searchParams.get("store") || "");
  } catch { return false; }
}
export function isAppsScriptUrl(value) {
  return /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[^/]+\/exec$/.test(String(value || ""));
}
export const isCloudUrl = value => isAppsScriptUrl(value) || isDirectUrl(value);

// Keep an idempotency key across a lost response in this tab. Store only a
// digest of the request, never the PIN verifier or customer data itself.
export async function directOperation(action, payload) {
  const clean = { ...(payload || {}) };
  delete clean.authToken; delete clean.key; delete clean.action; delete clean.operationId;
  const bytes = new TextEncoder().encode(JSON.stringify([action, clean]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const key = "marvels.direct.pending." + [...digest].map(x => x.toString(16).padStart(2, "0")).join("");
  let id;
  try { id = sessionStorage.getItem(key); } catch { throw new Error("Session storage is required for safe staging writes."); }
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
    try { sessionStorage.setItem(key, id); } catch { throw new Error("Session storage is required for safe staging writes."); }
  }
  return { id, complete() { try { sessionStorage.removeItem(key); } catch { /* keep safe retry key */ } } };
}
