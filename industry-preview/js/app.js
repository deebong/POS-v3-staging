import { demoIdentity } from "./data/demo-identities.js";
// App bootstrap: hash router, shell, sync status, PWA, single-window guard, global scanner
import { backend, currentStatus, getConfig } from "./data/backend.js";
import { initFolderBackup } from "./data/folder-backup.js";
import * as dashboard from "./dashboard.js?v=layout34";
import * as inventory from "./inventory.js?visit40";
import * as labels from "./labels.js";
import * as pos from "./pos.js?visit40";
import * as restaurant from "./restaurant-ui.js";
import * as kitchen from "./restaurant-kitchen.js";
import * as reservations from "./restaurant-reservations.js";
import { tableServiceConfig } from "./data/table-service.js";
import { initPwa, promptInstall, pwa, renderInstallBar } from "./pwa.js";
import { applyTheme } from "./theme.js";
import { applyLanguage } from "./i18n.js";
import * as sales from "./sales.js";
import * as customers from "./customers.js";
import * as procurement from "./procurement.js";
import * as returns from "./returns-exchanges.js";
import * as cashDrawer from "./cash-drawer.js";
import * as eodClosing from "./eod-closing.js";
import * as auditLog from "./audit-log.js";
import * as lowStock from "./low-stock.js";
import * as reports from "./reports.js";
import * as loyalty from "./loyalty.js";
import * as staff from "./staff.js";
import { initStaff, currentStaff, loginStaff, logoutStaff, switchOperator, openOperatorMenu, can, refreshStaffSession } from "./staff.js";
import { clearAuthToken, getAuthToken } from "./auth.js";
import { openScanner } from "./scanner.js";
import * as settings from "./settings.js?v=quote32";
import { applySharedStoreConfigFromUrl, checkInstallation, showInstallationWizard } from "./installation.js";
import { findByCode, loadAll, refreshData, reloadLocal, state } from "./store.js";
import { $, $$, esc, hydrateIcons, icon, toast } from "./ui.js";

const routes = {
  dashboard: { title: "Dashboard", sub: () => state.settings.storeName, mod: dashboard },
  restaurant: { title: "Restaurant tables", sub: () => "Open tables, kitchen tickets and settlement", mod: restaurant },
  kitchen: { title: "Kitchen board", sub: () => "Prepare and track restaurant tickets", mod: kitchen },
  reservations: { title: "Table reservations", sub: () => "Plan table bookings and arrivals", mod: reservations },
  pos: { title: "POS / Billing", sub: () => "F2 search · F4 scan · F8 hold · F9 pay", mod: pos },
  inventory: { title: "Inventory", sub: () => "Products, stock levels & product codes", mod: inventory },
  labels: { title: "Product Labels", sub: () => "Print scannable product labels", mod: labels },
  sales: { title: "Invoices", sub: () => "Sales history & receipts", mod: sales },
  customers: { title: "Customers", sub: () => "Customer directory & purchase history", mod: customers },
  procurement: { title: "Suppliers & Purchases", sub: () => "Supplier directory & incoming stock", mod: procurement },
  returns: { title: "Returns & Exchanges", sub: () => "Returns, refunds & exchanges", mod: returns },
  cashDrawer: { title: "Cash Drawer", sub: () => "Open, manage & close the counter cash drawer", mod: cashDrawer },
  closing: { title: "End-of-Day Closing", sub: () => "Reconcile sales, payments & drawer", mod: eodClosing },
  audit: { title: "Audit Log", sub: () => "Operator activity & important POS actions", mod: auditLog },
  lowStock: { title: "Low Stock", sub: () => "Reorder alerts & stock exceptions", mod: lowStock },
  reports: { title: "Reports", sub: () => "Sales, payments & product performance", mod: reports },
  loyalty: { title: "Loyalty", sub: () => "Customer rewards & points", mod: loyalty },
  staff: { title: "Staff & Users", sub: () => "Operators, roles & secure PIN access", mod: staff },
  settings: { title: "Settings", sub: () => "Data, sync, offline & store profile", mod: settings },
};

const NAV_PERMISSION = {
  dashboard: "pos",
  pos: "pos",
  restaurant: "pos",
  reservations: "pos",
  kitchen: "pos",
  inventory: "inventory",
  labels: "labels",
  sales: "sales",
  customers: "customers",
  procurement: "procurement",
  returns: "returns",
  cashDrawer: "cashDrawer",
  closing: "closing",
  audit: "audit",
  lowStock: "lowStock",
  reports: "reports",
  loyalty: "loyalty",
  staff: "staff",
  settings: "settings",
};

let current = null;
let refreshPending = false;
let navigationSeq = 0;

async function navigate() {
  closeMobileNavigation(false);
  const seq = ++navigationSeq;
  const name = location.hash.replace(/^#\/?/, "").split("?")[0] || "dashboard";
  const key = routes[name] ? name : "dashboard";
  const route = routes[key];
  const requiredPermission = NAV_PERMISSION[key] || key;
  // Never leave the previous page DOM visible after logout, session expiry, or a
  // rejected server identity; that DOM may contain sensitive business data.
  if (!currentStaff()) {
    const view = $("#view");
    if (view) view.innerHTML = `<div class="empty"><div class="big">${icon("lock")}</div><h4>Sign in required</h4><p>Sign in with an active staff account to continue.</p></div>`;
    return;
  }
  // Route authorization must run before a page module is mounted. Hiding navigation
  // links alone is not an access control: users can type a route hash directly.
  if (!can(requiredPermission)) {
    toast("Access denied. Your staff role cannot open this page.", "error");
    if (location.hash !== "#/dashboard") location.hash = "#/dashboard";
    return;
  }
  if (current && current.mod.unmount) current.mod.unmount();
  const old = document.getElementById("view");
  const view = old.cloneNode(false);
  view.className = "view";
  old.replaceWith(view);

  $$("a[data-route]", document.getElementById("nav")).forEach((a) => {
    const routePermission = NAV_PERMISSION[a.dataset.route] || a.dataset.route;
    a.style.display = can(routePermission) && (!["restaurant","kitchen"].includes(a.dataset.route) || tableServiceConfig(state.settings).enabled) && (a.dataset.route !== "kitchen" || state.meta.features.includes("restaurant-kitchen-v1")) ? "" : "none";
    a.classList.toggle("active", a.dataset.route === key);
  });

  $("#pageTitle").textContent = route.title;
  $("#pageSub").textContent = route.sub();
  document.title = `${route.title} · ${state.settings.storeName}`;
  current = { name: key, mod: route.mod, view, seq };
  try {
    await route.mod.mount(view);
    applyLanguage(view, state.settings.language);
    if (seq !== navigationSeq || current?.view !== view || location.hash.replace(/^#\/?/, "").split("?")[0] !== key) return;
    auditLog.recordAudit({ action: "Viewed page", module: route.title, detail: `Opened ${route.title}` });
  } catch (e) {
    if (seq !== navigationSeq || current?.view !== view) return;
    console.error(e);
    view.innerHTML = `<div class="empty"><div class="big">⚠️</div><h4>Something went wrong</h4><p>${esc(e.message || "Unable to load this page")}</p><button class="btn btn-primary" onclick="location.reload()" style="margin-top:12px">Reload</button></div>`;
  }
}

function renderOperator() {
  const u = currentStaff();
  const name = $("#cashierName");
  const role = $("#cashierRole");
  const avatar = $("#cashierAvatar") || document.querySelector(".cashier-card .avatar");
  const displayName = u?.name || "No operator";
  if (name) name.textContent = displayName;
  if (role) role.textContent = `${u?.role ? ({ admin: "Super Admin", manager: "Manager", cashier: "Cashier" }[u.role] || u.role) : "Not signed in"} · Counter 1`;
  if (avatar) avatar.textContent = u?.name ? u.name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() : "—";
}
function applyFavicon() {
  const link = document.querySelector('link[rel="icon"]');
  if (!link) return;
  link.href = state.settings.faviconUrl || "icons/favicon-32.png";
}
function renderBrandLogo() {
  const el = $("#brandLogo");
  const wrap = el?.closest(".brand");
  if (!el || !wrap) return;
  const custom = String(state.settings.brandLogoMode || "default") === "custom" && String(state.settings.logoUrl || "").trim();
  wrap.classList.toggle("custom-logo", !!custom);
  el.innerHTML = custom
    ? '<img class="brand-logo-img" src="' + esc(state.settings.logoUrl) + '" alt="' + esc(state.settings.storeName || "Store") + '" />'
    : icon("bag");
  $("#brandName").textContent = state.settings.storeName || "Marvels POS";
  const sub = $("#brandSub");
  if (sub) {
    const tagline = window.__MARVELS_SHOWROOM__ ? demoIdentity(window.__MARVELS_SHOWROOM__.industry).tagline : String(state.settings.brandTagline ?? "").trim();
    sub.textContent = tagline;
    sub.hidden = !tagline;
  }
}
function applyBrand() {
  applyTheme(state.settings);
  renderBrandLogo();
  applyFavicon();
  $("#brandName").textContent = state.settings.storeName;
  renderOperator();
  if (current) {
    document.title = `${routes[current.name].title} · ${state.settings.storeName}`;
    $("#pageSub").textContent = routes[current.name].sub();
  }
  renderSync();
}
function tickClock() {
  const now = new Date();
  $("#clockTime").textContent = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  $("#clockDate").textContent = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
const hhmm = (d) => (d ? new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "…");
function renderSync() {
  const mode = getConfig().mode, m = state.meta, st = currentStatus() || {}, pst = procurement.getProcurementStatus(), pill = $("#syncPill"), txt = $("#syncText"), banner = $("#banner");
  // Sync rendering can be called during shell transitions; avoid dereferencing nodes
  // if the app shell is temporarily unavailable (e.g. a reload/update transition).
  if (!pill || !txt || !banner) return;
  pill.className = "sync-pill";
  let bannerHtml = "", bannerKind = "";
  if (mode === "local") {
    pill.classList.add("demo"); txt.textContent = "This PC"; pill.title = "Data is stored on this PC only (works offline). Click to connect Google Sheets.";
  } else if (mode === "hybrid") {
    const pending = (st.pending || 0) + pst.pending;
    if (st.syncing || m.syncing || pst.syncing) { pill.classList.add("busy"); txt.textContent = pending ? `Syncing ${pending}…` : "Syncing…"; }
    else if (!navigator.onLine) { pill.classList.add("offline"); txt.textContent = pending ? `Offline · ${pending} to sync` : "Offline"; bannerKind = "warn"; bannerHtml = `${icon("wifiOff")}<span><b>You’re offline.</b> Keep selling — everything is saved on this PC and will sync to Google Sheets automatically when the internet is back.</span>`; }
    else if (st.authRequired) {
      pill.classList.add("offline");
      txt.textContent = pending ? `${pending} waiting` : "Sign-in needed";
      bannerKind = "warn";
      bannerHtml = `${icon("alert")}<span><b>Google Sheets sign-in has expired.</b> Your data is safe on this PC. Sign in again to resume background sync.</span><button class="btn btn-sm btn-primary" id="bnSignIn">Sign in</button>`;
    }
    else if (st.lastError || (pst.pending && pst.error)) {
      // Transient background sync failures are deliberately quiet. The queue remains durable
      // and hybrid-adapter retries automatically; only an expired authentication session needs
      // an operator-facing banner because it requires a sign-in action.
      pill.classList.add("offline");
      txt.textContent = pending ? `${pending} waiting` : "Sync paused";
      pill.title = "Google Sheets sync is retrying in the background. Your data is safe on this PC.";
    }
    else if (pending) { pill.classList.add("busy"); txt.textContent = `${pending} to sync`; }
    else { pill.classList.add("ok"); txt.textContent = `Synced ${hhmm(st.lastSyncAt)}`; }
    pill.title = `Offline-first: saved on this PC, synced with Google Sheets.${st.lastSyncAt ? " Last sync " + new Date(st.lastSyncAt).toLocaleString() : ""} Click to sync now.`;
  } else {
    if (m.syncing || pst.syncing) { pill.classList.add("busy"); txt.textContent = "Syncing…"; }
    else if (pst.pending) { pill.classList.add("offline"); txt.textContent = `${pst.pending} procurement waiting`; }
    else if (m.error) { pill.classList.add("err"); txt.textContent = "Sync failed"; pill.title = m.error; bannerKind = "err"; bannerHtml = `${icon("alert")}<span><b>Can’t reach Google Sheets.</b> ${esc(m.error)}</span><button class="btn btn-sm btn-outline" id="bnRetry">Retry</button><a class="btn btn-sm btn-ghost" href="#/settings">Settings</a>`; }
    else { pill.classList.add("ok"); txt.textContent = `Live · ${hhmm(m.syncedAt)}`; pill.title = "Every action goes straight to Google Sheets. Click to sync now."; }
  }
  banner.className = `banner ${bannerKind ? "banner-" + bannerKind : "hidden"}`;
  banner.innerHTML = bannerHtml;
  const signIn = $("#bnSignIn");
  if (signIn) signIn.onclick = async () => {
    signIn.disabled = true;
    clearAuthToken();
    try {
      await logoutStaff();
    } catch {}
    renderOperator();
    await loginStaff();
    renderOperator();
    await refreshData();
    renderSync();
  };
  const retry = $("#bnRetry");
  if (retry) retry.onclick = async () => { await refreshData(); renderSync(); if (getConfig().mode === "sheets" && !state.meta.error) navigate(); };
}
async function onPillClick() {
  const mode = getConfig().mode;
  if (mode === "local") { location.hash = "#/settings"; return; }
  if (mode === "hybrid" && !navigator.onLine) { toast(`Offline — ${((currentStatus() || {}).pending || 0)+procurement.getProcurementStatus().pending} change(s) will sync when you're back online`, "warn"); return; }
  const changed = await refreshData();
  const procurementSynced = await procurement.resumeProcurement();
  const pst = procurement.getProcurementStatus();
  const st = currentStatus() || {};
  const err = mode === "hybrid" ? st.lastError : state.meta.error;
  if (err) toast(err, "error"); else if(pst.pending)toast(pst.error||"Procurement changes still pending; open Suppliers & Purchases to review.","warn"); else toast(changed || procurementSynced ? "Synced — new changes loaded" : "Everything is up to date");
}
function applyDataChange() {
  if (!current) return;
  if (document.querySelector(".modal-backdrop")) { refreshPending = true; return; }
  refreshPending = false;
  if (current.mod.refresh) current.mod.refresh(); else current.mod.mount(current.view);
}
function startPolling() {
  const tick = async () => {
    const mode = getConfig().mode;
    if (document.visibilityState !== "visible" || mode === "local" || !navigator.onLine) return;
    if (document.querySelector(".modal-backdrop")) return;
    await refreshData();
  };
  setInterval(() => { if (refreshPending && !document.querySelector(".modal-backdrop")) applyDataChange(); else tick(); }, 45000);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("online", () => { renderSync(); if (getConfig().mode === "sheets") refreshData(); });
  window.addEventListener("offline", renderSync);
}
function renderInstall() { $("#installBtn").classList.toggle("hidden", pwa.installed || !!window.__MARVELS_SHOWROOM__); if (!window.__MARVELS_SHOWROOM__) renderInstallBar(); }
// One shared, role-filtered navigation tree. Mobile opening never changes the
// saved desktop preference; tablets default to the compact rail.
const mobileNav = window.matchMedia("(max-width: 760px)");
const tabletNav = window.matchMedia("(max-width: 1100px)");
function desktopDocked() {
  const html = document.documentElement;
  return html.classList.contains("nav-collapsed") ||
    (!html.classList.contains("nav-expanded") && tabletNav.matches);
}
function renderDock() {
  const html = document.documentElement, btn = $("#dockBtn") || $("#dockTop");
  const sidebar = $("#sidebar"), backdrop = $("#mobileNavBackdrop"), main = $(".main");
  if (!btn || !sidebar || !backdrop || !main) return;
  const mobile = mobileNav.matches;
  if (!mobile) html.classList.remove("mobile-nav-open");
  const open = mobile && html.classList.contains("mobile-nav-open");
  sidebar.inert = mobile && !open;
  main.inert = open;
  backdrop.hidden = !open;
  if (mobile) sidebar.setAttribute("aria-hidden", String(!open));
  else sidebar.removeAttribute("aria-hidden");
  const label = mobile ? (open ? "Close navigation" : "Open navigation") :
    (desktopDocked() ? "Show the full side menu" : "Dock the side menu");
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.setAttribute("aria-expanded", String(mobile ? open : !desktopDocked()));
  btn.innerHTML = icon(mobile ? "menu" : "panelLeft");
}
function closeMobileNavigation(restoreFocus = true) {
  if (!document.documentElement.classList.contains("mobile-nav-open")) return;
  document.documentElement.classList.remove("mobile-nav-open");
  renderDock();
  if (restoreFocus) ($("#dockBtn") || $("#dockTop"))?.focus();
}
function toggleDock() {
  if (mobileNav.matches) {
    if (document.documentElement.classList.contains("mobile-nav-open")) return closeMobileNavigation();
    document.documentElement.classList.add("mobile-nav-open");
    renderDock();
    $("#mobileNavClose")?.focus();
    return;
  }
  const docked = !desktopDocked(), html = document.documentElement;
  html.classList.toggle("nav-collapsed", docked);
  html.classList.toggle("nav-expanded", !docked);
  try { localStorage.setItem("pos.navCollapsed", docked ? "1" : "0"); } catch {}
  renderDock();
}
function initResponsiveNavigation() {
  $("#mobileNavClose")?.addEventListener("click", () => closeMobileNavigation());
  $("#mobileNavBackdrop")?.addEventListener("click", () => closeMobileNavigation());
  $("#nav")?.addEventListener("click", e => {
    if (e.target.closest("a[data-route]")) closeMobileNavigation();
  });
  const onResize = () => renderDock();
  mobileNav.addEventListener("change", onResize);
  tabletNav.addEventListener("change", onResize);
  document.addEventListener("keydown", e => {
    if (!document.documentElement.classList.contains("mobile-nav-open") || document.querySelector(".modal-backdrop")) return;
    if (e.key === "Escape") { e.preventDefault(); closeMobileNavigation(); return; }
    if (e.key !== "Tab") return;
    const items = $$("#sidebar button, #sidebar a[href], #sidebar [tabindex='0']").filter(el => !el.disabled && el.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}
function holdLock(onLost) {
  return new Promise((resolve) => {
    navigator.locks.request("marvels-pos-window", { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return undefined; }
      resolve(true);
      return new Promise((release) => onLost(release));
    });
  });
}
async function singleWindowGuard() {
  if (!navigator.locks || !window.BroadcastChannel) return;
  const channel = new BroadcastChannel("marvels-pos-window");
  let releaseLock = null;
  const onLost = (release) => releaseLock = release;
  const showBlocked = (text) => {
    const o = document.createElement("div");
    o.className = "tab-lock";
    o.innerHTML = `<div class="tab-lock-card"><div class="big">🪟</div><h3>Marvels POS is open in another window</h3><p>${text}</p><button class="btn btn-primary" id="useHere">Use it in this window</button></div>`;
    document.body.appendChild(o);
    return o;
  };
  channel.onmessage = (e) => {
    if (e.data === "takeover" && releaseLock) {
      releaseLock(); releaseLock = null; document.body.innerHTML = "";
      const o = showBlocked("You switched to another window. Only one window can be used at a time so offline data stays consistent.");
      o.querySelector("#useHere").onclick = () => location.reload();
    }
  };
  if (await holdLock(onLost)) return;
  await new Promise((resolve) => {
    const o = showBlocked("To keep the offline data consistent, the POS runs in one window at a time.");
    o.querySelector("#useHere").onclick = async () => {
      o.querySelector("#useHere").disabled = true;
      channel.postMessage("takeover");
      navigator.locks.request("marvels-pos-window", () => {
        o.remove(); resolve();
        return new Promise((release) => onLost(release));
      });
    };
  });
}
async function handleGlobalCode(code) {
  if (/^INV-/i.test(code)) { const ok = await sales.openInvoiceByNo(code); return ok ? { ok: true, message: "Invoice found" } : { ok: false, message: `Invoice ${code} not found` }; }
  const p = findByCode(code);
  if (!p) return { ok: false, message: `No product for "${code}"` };
  inventory.showProductCard(p, { onSaved: () => navigate() });
  return { ok: true, message: `${p.emoji} ${p.name}` };
}
async function init() {
  hydrateIcons(document);
  const bootView = $("#view");
  if (bootView) {
    bootView.innerHTML = `<div class="boot-state"><div class="boot-card"><div class="boot-icon">${icon("sync")}</div><b>Preparing your counter</b><span>Loading products, stock and invoices. Please wait…</span></div></div>`;
    hydrateIcons(bootView);
  }
  if (!window.__MARVELS_SHOWROOM__) applySharedStoreConfigFromUrl();
  await initStaff();
  if (window.__MARVELS_SHOWROOM__) {
    await backend.bootstrap(); // Seed the isolated catalogue before the installer check.
    await staff.initShowroomStaff();
  }
  renderOperator();
  const installation = await checkInstallation();
  if (!installation.installed) {
    await showInstallationWizard(bootView);
    await new Promise((resolve) => {
      window.addEventListener("installation:complete", () => { navigate(); resolve(); }, { once: true });
    });
    renderOperator();
  }
  const cloudConfigured = getConfig().mode !== "local" && !!getConfig().url;
  if (!currentStaff()) {
    document.body.classList.add("auth-locked");
    await loginStaff();
  } else if (navigator.onLine && cloudConfigured && !getAuthToken()) {
    document.body.classList.add("auth-locked");
    await loginStaff(true);
  }
  document.body.classList.toggle("auth-locked", !currentStaff());
  renderOperator();
  let authExpiryInProgress = false;
  window.addEventListener("auth:expired", async () => {
    if (authExpiryInProgress || getConfig().mode === "local") return;
    authExpiryInProgress = true;
    document.body.classList.add("auth-locked");
    try {
      await logoutStaff();
      location.hash = "#/dashboard";
      await loginStaff(true);
    } finally {
      authExpiryInProgress = false;
    }
  });
  const dataReady = (async () => {
    try {
      await loadAll();
    } catch (e) {
      console.error(e);
      // Hybrid mode is offline-first: represent sync failures in the single status/banner state.
    }
  })();
  await dataReady;
  navigate();
  renderBrandLogo();
  if (!window.__MARVELS_SHOWROOM__) {
    initPwa();
    await singleWindowGuard();
  }
  tickClock();
  setInterval(tickClock, 20000);
  setInterval(async () => { const u = await refreshStaffSession(); if (!u) { renderOperator(); location.hash = "#/dashboard"; await loginStaff(); renderOperator(); } }, 60000);
  window.addEventListener("sync:status", renderSync);
  window.addEventListener("procurement:status", renderSync);
  // When background server authentication completes after local sign-in, immediately
  // retry the durable hybrid queue so a transient auth race cannot leave the banner stuck.
  window.addEventListener("staff:server-auth", (e) => {
    if (!e.detail?.ok || getConfig().mode === "local" || !navigator.onLine) return;
    // Re-fetch role-scoped cloud data after an operator signs in or switches roles.
    refreshData().finally(() => renderSync());
  });
  window.addEventListener("data:changed", applyDataChange);
  window.addEventListener("settings:changed", () => {
    const link = document.querySelector('a[data-route="restaurant"]');
    if (link) link.style.display = can("pos") && tableServiceConfig(state.settings).enabled ? "" : "none";
    const kitchenLink = document.querySelector('a[data-route="kitchen"]');
    if (kitchenLink) kitchenLink.style.display = can("pos") && tableServiceConfig(state.settings).enabled && state.meta.features.includes("restaurant-kitchen-v1") ? "" : "none";
    applyBrand(); applyLanguage(document, state.settings.language); });
  window.addEventListener("language:preview", (e) => applyLanguage(document, e.detail?.language || "en"));
  window.addEventListener("staff:switched", () => {
    closeMobileNavigation(false);
    renderOperator();
    document.body.classList.toggle("auth-locked", !currentStaff());
    // Always land on a newly mounted dashboard after changing operators, even when
    // the current route is already the dashboard (hashchange would not fire then).
    if (location.hash === "#/dashboard") navigate();
    else location.hash = "#/dashboard";
  });
  window.addEventListener("staff:changed", () => {
    renderOperator();
    if (!currentStaff()) {
      closeMobileNavigation(false);
      document.body.classList.add("auth-locked");
      const view = $("#view");
      if (view) view.innerHTML = `<div class="empty"><div class="big">${icon("lock")}</div><h4>Sign in required</h4><p>Sign in with an active staff account to continue.</p></div>`;
    } else {
      document.body.classList.remove("auth-locked");
      if ($("#view")?.querySelector("h4")?.textContent === "Sign in required") navigate();
    }
  });
  window.addEventListener("pos:synced", () => reloadLocal());
  window.addEventListener("pwa:status", renderInstall);
  $("#syncPill").addEventListener("click", onPillClick);
  const operatorControl = $("#cashierName")?.closest(".cashier-card");
  const showOperator = () => { closeMobileNavigation(false); openOperatorMenu(); };
  operatorControl?.addEventListener("click", showOperator);
  operatorControl?.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showOperator(); }
  });
  $("#installBtn").addEventListener("click", promptInstall);
  const dockButton = $("#dockTop");
  if (dockButton) dockButton.id = "dockBtn";
  $("#dockBtn")?.addEventListener("click", toggleDock);
  window.addEventListener("data:changed", () => applyTheme(state.settings));
  initResponsiveNavigation();
  renderDock();
  $("#globalScan").addEventListener("click", () => {
    if (current && current.name === "pos") return pos.startScan();
    openScanner({ title: "Scan code", onCode: handleGlobalCode });
  });
  initFolderBackup(() => backend.exportData()).catch(() => {});
  applyTheme(state.settings);
  applyLanguage(document, state.settings.language);
  $("#brandName").textContent = state.settings.storeName;
  renderBrandLogo();
  applyFavicon();
  renderSync();
  renderInstall();
  window.addEventListener("hashchange", navigate);
  startPolling();
  if (getConfig().mode === "hybrid") refreshData();
  procurement.resumeProcurement().catch(()=>{});
}
init();


