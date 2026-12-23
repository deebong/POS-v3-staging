import { getConfig } from "./data/backend.js";
import { isDirectUrl } from "./data/direct-config.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";

// Private images are fetched with the operator session and kept only in memory.
const cache = new Map();
const pending = new Map();
const queue = [];
let active = 0, generation = 0;
const token = () => localStorage.getItem("marvels.auth.token") || sessionStorage.getItem("marvels.auth.token") || "";
let owner = "";
function clear() {
  generation++; cache.clear(); pending.clear(); queue.length = 0; owner = "";
  document.querySelectorAll("img[data-direct-image]").forEach(img => img.removeAttribute("src"));
}
window.addEventListener("marvels:clear-private-images", clear);
function pump() {
  while (active < 2 && queue.length) {
    const job = queue.shift(); active++;
    job().finally(() => { active--; pump(); });
  }
}
function show(img) {
  const handle = img.dataset.directImage, cfg = getConfig(), auth = token();
  if (!/^[a-f0-9]{32}$/.test(handle || "") || !auth || !isDirectUrl(cfg.url)) return;
  const scope = cfg.url + "|" + auth;
  if (owner && owner !== scope) clear();
  owner = scope;
  const key = handle, gen = generation;
  if (cache.has(key)) { img.src = cache.get(key); return; }
  if (!pending.has(key)) {
    const promise = new Promise((resolve, reject) => {
      queue.push(async () => {
        try {
          if (generation !== gen || token() !== auth) throw new Error("Session changed");
          const r = await createSheetsAdapter(cfg).request("imageRead", { handle, authToken: auth }, { retries: 0, timeoutMs: 45000 });
          if (generation !== gen || token() !== auth || typeof r.dataUrl !== "string" ||
              !r.dataUrl.startsWith("data:image/png;base64,") || !/^[A-Za-z0-9+/=]+$/.test(r.dataUrl.slice(22)))
            throw new Error("Image unavailable");
          if (cache.size >= 16) cache.delete(cache.keys().next().value);
          cache.set(key, r.dataUrl); resolve(r.dataUrl);
        } catch (e) { reject(e); }
      });
    });
    pending.set(key, promise); pump();
  }
  pending.get(key).then(src => {
    if (generation === gen && token() === auth && img.isConnected) img.src = src;
  }).catch(() => {}).finally(() => { if (generation === gen) pending.delete(key); });
}
const visible = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { visible.unobserve(e.target); show(e.target); }
}, { rootMargin: "100px" }) : null;
function watch(root) {
  if (root.nodeType !== 1) return;
  const add = img => visible ? visible.observe(img) : show(img);
  if (root.matches("img[data-direct-image]")) add(root);
  root.querySelectorAll("img[data-direct-image]").forEach(add);
}
new MutationObserver(records => {
  for (const r of records) for (const n of r.addedNodes) watch(n);
}).observe(document.documentElement, { childList: true, subtree: true });
watch(document.documentElement);
