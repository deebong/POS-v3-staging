import { importDemoCatalog } from "./demo-catalog-ui.js";
import { DEMO_LABELS } from "./data/demo-catalog.js";
// First-run POS installation/onboarding. Backend installation state is authoritative for cloud modes.
import { exportLogoData } from "./invoice-logo.js";
import { backend, getConfig, saveConfig } from "./data/backend.js";
import { uid } from "./data/logic.js";
import { isCloudUrl, isDirectUrl } from "./data/direct-config.js";
import { peekLocalDb } from "./data/local-adapter.js";
import { provisionInitialAdmin } from "./staff.js";
import { saveSettings, state } from "./store.js";
import { LANGUAGE_OPTIONS } from "./i18n.js";
import { $, esc, hydrateIcons, icon, toast, setButtonBusy } from "./ui.js";

const MARKER = "pos.installation.v2";
const DEFAULT_MODE = "hybrid";
const DEFAULT_INSTALL = {
  storeName: "", address: "", phoneNumbers: [{ number: "", type: "voice", label: "" }],
  taxId: "", currency: "₹", taxLabel: "GST", upiId: "", upiQrUrl: "",
  themeColor: "#0f9d58", themeMode: "light", sidebarTheme: "light", productImageMode: "emoji", productLabelCode: "qr",
  language: "ta-en", logoUrl: "", brandLogoMode: "default", brandTagline: "Grocery POS", faviconUrl: "", receiptLogoUrl: "", receiptFooter: "Thank you for shopping with us! Please visit again.",
  mode: DEFAULT_MODE, url: "", key: "",
};

function getMarker() {
  try { return JSON.parse(localStorage.getItem(MARKER) || "null"); } catch { return null; }
}
function setMarker(data = {}) {
  const value = { version: 2, installed: true, installationId: data.installationId || uid(), installedAt: data.installedAt || new Date().toISOString(), mode: data.mode || getConfig().mode };
  localStorage.setItem(MARKER, JSON.stringify(value));
  return value;
}
export function installationMarker() { return getMarker(); }

function encodeStoreConfig(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function decodeStoreConfig(value) {
  try {
    const b64 = String(value || "").replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(value || "").length + 3) % 4);
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}
export function applySharedStoreConfigFromUrl() {
  const token = new URLSearchParams(location.search).get("store");
  if (!token) return false;
  const data = decodeStoreConfig(token);
  if (!data || !isCloudUrl(data.url)) return false;
  if (isDirectUrl(data.url) && getMarker()?.installed && getConfig().url !== data.url) return false;
  saveConfig({ mode: ["hybrid","sheets"].includes(data.mode) ? data.mode : "hybrid", url: data.url, key: String(data.key || "") });
  localStorage.setItem("pos.store.link.v1", location.href.split("?")[0] + "?store=" + token);
  return true;
}
export function clearInstallationMarker() { localStorage.removeItem(MARKER); }

function parsePhones(v) {
  if (Array.isArray(v)) return v;
  try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function cleanPhoneRows(rows) {
  return rows.map((x) => ({ number: String(x.number || "").trim().slice(0, 40), type: ["voice","whatsapp","both"].includes(x.type) ? x.type : "voice", label: String(x.label || "").trim().slice(0, 40) })).filter((x) => x.number);
}
async function readLogo(file, mode, name = "store-logo", defaultsForExport = {}) {
  if (!file) return "";
  if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) throw new Error("Logo must be PNG, JPG, WebP or GIF.");
  if (file.size > 3 * 1024 * 1024) throw new Error("Logo is too large. Maximum size is 3 MB.");
  const data = await new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(String(r.result || "")); r.onerror = reject; r.readAsDataURL(file);
  });
  if (name === "store-logo") defaultsForExport.invoiceLogoData = await exportLogoData(data);
  if (name === "receipt-logo") defaultsForExport.receiptLogoData = await exportLogoData(data);
  if (mode === "local") return data;
  const res = await backend.uploadImage({ dataUrl: data, name });
  return res.url || data;
}

function css() {
  return `
  <style>
    .install-wrap{min-height:calc(100vh - 90px);display:grid;place-items:center;padding:24px}
    .install-card{width:min(980px,100%);background:var(--surface);border:1px solid var(--border);border-radius:24px;box-shadow:0 18px 60px rgba(15,27,45,.12);overflow:hidden}
    .install-head{padding:26px 30px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:20px;align-items:center}
    .install-head h2{margin:0;font-size:24px}.install-head p{margin:6px 0 0;color:var(--muted)}
    .install-progress{height:5px;background:var(--surface-2)}.install-progress>i{display:block;height:100%;background:var(--primary);transition:width .2s}
    .install-body{padding:28px 30px}.install-step{display:none}.install-step.active{display:block}
    .install-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.install-grid .span-2{grid-column:1/-1}
    .install-phone-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) 42px;gap:8px;align-items:end;margin-bottom:8px}.install-phone-row>*{min-width:0;max-width:100%}.install-phone-row .icon-btn{width:42px;height:42px}
    .install-footer{padding:18px 30px;border-top:1px solid var(--border);display:flex;justify-content:space-between;gap:10px}
    .install-choice{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.install-choice label{cursor:pointer}
    .install-choice input{position:absolute;opacity:0}.install-choice .choice-card{height:100%;border:1px solid var(--border);border-radius:14px;padding:16px;background:var(--surface)}
    .install-choice input:checked+.choice-card{border-color:var(--primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--primary) 20%,transparent)}
    .install-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.install-summary .card{padding:14px}
    .install-success{text-align:center;max-width:760px;margin:0 auto;padding:46px 56px 54px}.install-success .big{font-size:48px;margin-bottom:14px}.install-success h2{margin-bottom:8px}.install-next-steps{margin:24px auto;max-width:560px;text-align:left;padding:18px 22px}
    .install-existing-notice{margin-top:14px;padding:14px 16px;border:1px solid var(--border);border-radius:14px;background:var(--surface-2);color:var(--text-2)}
    .install-review-summary{margin-top:18px}.install-review-summary .card{min-height:68px}
    .install-file{height:54px;padding:6px 10px;line-height:40px}.install-file::file-selector-button{height:40px;margin-right:10px;border:1px solid var(--border);border-radius:9px;background:var(--surface-2);font-weight:650;color:var(--text);vertical-align:middle}
    .install-segmented button{min-height:44px}.install-segmented button.active{background:var(--surface);color:var(--text);box-shadow:0 1px 4px rgba(15,27,45,.12)}
    @media(max-width:700px){.install-grid,.install-choice,.install-summary{grid-template-columns:1fr}.install-phone-row{grid-template-columns:minmax(0,1fr) 44px}.install-phone-row>.field:first-child{grid-column:1;grid-row:1}.install-phone-row>.icon-btn{grid-column:2;grid-row:1;align-self:end}.install-phone-row>.field:nth-child(2),.install-phone-row>.field:nth-child(3){grid-column:1/-1}.install-head,.install-body,.install-footer{padding:16px}.install-footer{flex-wrap:wrap}.install-footer .btn{flex:1 1 auto;min-width:0}.install-wrap{padding:10px}}
.setup-ui { --primary: #06b6d4; --primary-light: #ecfeff; --text-main: #0f172a; --text-muted: #64748b; --border-color: #cbd5e1; --border-light: #e2e8f0; --bg-body: #f8fafc; --bg-panel: #ffffff; --sidebar-bg: #f8fafc; --success: #06b6d4; --error: #ef4444; --focus-ring: rgba(6, 182, 212, 0.2); }
.setup-ui { background-color: #0891b2; display: flex; justify-content: center; align-items: center; min-height: 100vh; padding: 2rem; color: var(--text-main); }
.setup-ui #welcome-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: #ffffff; color: var(--text-main); z-index: 1000; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; transition: opacity 0.5s ease, visibility 0.5s ease; }
.setup-ui #welcome-overlay.hidden-overlay { opacity: 0; visibility: hidden; pointer-events: none; }
.setup-ui .welcome-content { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; max-width: 900px; padding: 20px; }
.setup-ui .welcome-content h1 { font-size: 3.5rem; font-weight: 700; margin-bottom: 1.2rem; letter-spacing: -0.02em; color: var(--text-main); text-align: center; white-space: nowrap; }
.setup-ui .welcome-content p { font-size: 1.25rem; color: var(--text-muted); margin: 0 auto 3rem auto; max-width: 550px; text-align: center; line-height: 1.5; }
.setup-ui .btn-start { background: var(--primary); color: white; border: none; padding: 16px 36px; font-size: 1.1rem; font-weight: 600; border-radius: 8px; cursor: pointer; box-shadow: 0 10px 25px rgba(6, 182, 212, 0.3); transition: transform 0.2s, box-shadow 0.2s; display: inline-flex; align-items: center; justify-content: center; gap: 10px; }
.setup-ui .btn-start:hover { transform: translateY(-2px); box-shadow: 0 15px 30px rgba(6, 182, 212, 0.4); }
.setup-ui .installer-container { display: flex; background: var(--bg-panel); width: 100%; max-width: 1100px; height: 700px; max-height: calc(100vh - 4rem); border-radius: 16px; box-shadow: 0 20px 40px rgba(0,0,0,0.08); overflow: hidden; position: relative; }
.setup-ui  .setup-rail { width: 320px; background: var(--sidebar-bg); padding: 50px 40px; border-right: 1px solid var(--border-light); z-index: 10; display: flex; flex-direction: column; }
.setup-ui .setup-brand { display: flex; align-items: center; gap: 12px; font-size: 22px; font-weight: 700; color: var(--text-main); margin-bottom: 60px; }
.setup-ui .setup-brand i { color: var(--primary); font-size: 32px; }
.setup-ui .steps-list { list-style: none; }
.setup-ui .step-item { display: flex; align-items: center; gap: 16px; margin-bottom: 28px; color: var(--text-muted); font-weight: 500; transition: all 0.3s ease; position: relative; }
.setup-ui .step-circle { width: 34px; height: 34px; border-radius: 50%; border: 2px solid var(--border-color); display: flex; justify-content: center; align-items: center; font-size: 14px; background: #fff; transition: all 0.3s; z-index: 2; }
.setup-ui .step-item.active { color: var(--text-main); font-weight: 600; }
.setup-ui .step-item.active .step-circle { border-color: var(--primary); color: var(--primary); background: var(--primary-light); }
.setup-ui .step-item.completed { color: var(--text-main); }
.setup-ui .step-item.completed .step-circle { background: var(--success); border-color: var(--success); color: #fff; }
.setup-ui  .setup-rail-footer { margin-top: auto; height: 48px; display: flex; align-items: center; }
.setup-ui .main-content { flex: 1; padding: 50px 70px 0 70px; display: flex; flex-direction: column; position: relative; overflow-y: auto; }
.setup-ui .mobile-header-wrapper { display: none; }
.setup-ui .header-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; position: relative; z-index: 10; }
.setup-ui .header-text h2 { font-size: 28px; color: var(--text-main); margin-bottom: 8px; font-weight: 700; }
.setup-ui .header-text p { color: var(--text-muted); font-size: 15px; }
.setup-ui .help-link { color: var(--text-muted); text-decoration: none; font-size: 14px; white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
.setup-ui .help-link-mobile { display: none; }
.setup-ui .help-link strong { color: var(--primary); }
.setup-ui .cards-vertical { display: flex; flex-direction: column; gap: 20px; max-width: 500px; }
.setup-ui .selection-card { border: 2px solid var(--border-light); border-radius: 12px; padding: 24px; display: flex; align-items: flex-start; gap: 20px; cursor: pointer; transition: all 0.2s; background: #fff; }
.setup-ui .selection-card:hover { border-color: #94a3b8; }
.setup-ui .selection-card.selected { border-color: var(--primary); background: var(--primary-light); box-shadow: 0 0 0 4px var(--focus-ring); }
.setup-ui .selection-card i { font-size: 48px; color: var(--primary); margin-top: 2px; }
.setup-ui .card-text h3 { font-size: 18px; color: var(--text-main); margin-bottom: 6px; font-weight: 600; }
.setup-ui .card-text p { font-size: 14px; color: var(--text-muted); line-height: 1.5; }
.setup-ui .footer-nav { margin-top: auto; padding-top: 30px; padding-bottom: 50px; display: flex; justify-content: space-between; position: sticky; bottom: 0; background: var(--bg-panel); z-index: 100; }
.setup-ui .footer-nav-inner { display: flex; justify-content: space-between; width: 100%; }
.setup-ui .btn { padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 15px; cursor: pointer; transition: all 0.2s; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: none; }
.setup-ui .btn-outline { background: #fff; border: 1px solid var(--border-color); color: var(--text-main); }
.setup-ui .btn-outline:hover { background: var(--bg-body); }
.setup-ui .btn-primary { background: var(--primary); color: #fff; }
.setup-ui .btn-primary:hover { background: #0891b2; box-shadow: 0 4px 12px rgba(6, 182, 212, 0.2); }
@media(max-width:768px){
.setup-ui { padding: 0; background: #fff; }
.setup-ui .installer-container { flex-direction: column; height: auto; max-height: none; min-height: 100vh; border-radius: 0; box-shadow: none; }
.setup-ui  .setup-rail { display: none; }
.setup-ui .welcome-content h1 { white-space: normal; font-size: 2.25rem; }
.setup-ui .welcome-content p { font-size: 1.1rem; padding: 0 10px; }
.setup-ui .main-content { padding: 24px; padding-top: 0; padding-bottom: 0; }
.setup-ui .mobile-header-wrapper { display: block; background: #fff; position: sticky; top: 0; z-index: 50; padding-top: 24px; margin-bottom: 24px; }
.setup-ui .mobile-nav { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.setup-ui .mobile-back-btn { background: none; border: none; font-size: 15px; font-weight: 500; color: var(--text-main); display: flex; align-items: center; gap: 4px; cursor: pointer; }
.setup-ui .mobile-steps-indicator { background: var(--bg-body); border: none; padding: 6px 12px; border-radius: 20px; font-size: 13px; font-weight: 600; color: var(--text-muted); cursor: pointer; }
.setup-ui .mobile-progress-bar { height: 4px; background: var(--border-light); width: 100%; border-radius: 2px; overflow: hidden; }
.setup-ui .mobile-progress-fill { height: 100%; background: var(--primary); width: 0%; transition: width 0.3s ease; border-radius: 2px; }
.setup-ui .header-top { margin-bottom: 24px; }
.setup-ui .header-text h2 { font-size: 24px; }
.setup-ui .footer-nav { padding-top: 16px; padding-bottom: 24px; flex-direction: column; gap: 16px; }
.setup-ui .footer-nav .btn { width: 100%; }
.setup-ui .help-link-mobile { display: inline-flex; }
}
.setup-ui {position:fixed; inset:0; min-height:0; z-index:220; font:16px/1.4 Inter,system-ui,sans-serif; --surface:#fff;--surface-2:#f8fafc;--text:#0f172a;--muted:#64748b;--border:#cbd5e1;--primary-rgb:6,182,212;color-scheme:light}
.setup-ui [hidden]{display:none!important}
.setup-ui :is(h1,h2,h3,p,ol){margin:0;padding:0}
.setup-ui .setup-rail{flex-shrink:0;overflow:auto}
.setup-ui .setup-brand svg,.setup-ui .selection-card svg{color:var(--primary);flex:none}
.setup-ui .main-content{min-width:0;overflow:hidden}
.setup-ui .install-body{padding:5px; margin:0 -5px;overflow:auto;min-height:0;scrollbar-width:thin;flex:1}
.setup-ui .install-step>h3,.setup-ui .install-step>p:first-of-type.muted{display:none}
.setup-ui .field{min-width:0}
.setup-ui .field>label{font-size:14px;font-weight:600;color:#0f172a}
.setup-ui :is(.input,.textarea,.select){background:white;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;min-height:44px;width:100%;font-size:15px}
.setup-ui :is(.input,.textarea,.select):focus,.setup-ui .selection-card:focus-within{border-color:var(--primary);box-shadow:0 0 0 4px var(--focus-ring)}
.setup-ui .selection-card{position:relative;align-items:center}
.setup-ui .selection-card input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.setup-ui .selection-card:has(input:checked){border-color:var(--primary);background:var(--primary-light);box-shadow:0 0 0 4px var(--focus-ring)}
.setup-ui .footer-nav{flex:none;gap:12px}
.setup-ui #iNext{margin-left:auto}
.setup-ui button{font-family:inherit;cursor:pointer}
.setup-ui .help-link{border:0;background:none;padding:0}
.setup-ui .setup-drawer{margin:auto;border:0;box-shadow:0 15px 55px #0f172a33;border-radius:18px;color:#0f172a;background:white;padding:26px;width:min(440px,96%);line-height:1.6}
.setup-ui .setup-drawer::backdrop{background:#0f172a66}
.setup-ui .setup-drawer button{float:right}
.setup-ui .setup-drawer h3{margin-bottom:24px}
.setup-ui .setup-drawer p{margin-bottom:18px}
.setup-ui .setup-done{text-align:center;padding:36px 0}
.setup-ui .setup-check{margin:0 auto 22px;width:84px;height:84px;border-radius:50%;color:#0891b2;background:#ecfeff;font-size:54px}
.setup-ui .setup-done p{color:#64748b;margin:14px 0 32px}
.setup-ui #welcome-overlay{overflow:auto}
.setup-ui .welcome-content{margin:auto}
.setup-ui #setupTitle:focus,.setup-ui #welcomeTitle:focus,.setup-ui #iDone:focus{outline:none}
.setup-ui #iStart:focus-visible{outline:3px solid #0e7490;outline-offset:4px}
.setup-ui .setup-confetti{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;opacity:.8}
.setup-ui .install-summary{overflow-wrap:anywhere}
@media(min-width:769px) and (max-width:1060px){
.setup-ui .setup-rail{width:245px;padding:36px 22px}
.setup-ui .main-content{padding:36px 30px 0}
.setup-ui .install-phone-row{grid-template-columns:1fr 1fr}
.setup-ui .welcome-content h1{font-size:2.8rem}
}
@media(max-height:710px){
.setup-ui .setup-brand{margin-bottom:24px}
.setup-ui .step-item{margin-bottom:14px}
.setup-ui .header-top{margin-bottom:16px}
.setup-ui .footer-nav{padding:14px 0}
}
@media(max-width:768px){
.setup-ui .installer-container{min-height:0;height:100%;max-height:100%}
.setup-ui .main-content{min-height:0}
.setup-ui .mobile-header-wrapper{flex:none}
.setup-ui .selection-card{padding:18px;gap:14px}
.setup-ui .selection-card svg{width:38px}
.setup-ui #iBack{display:none}
.setup-ui .footer-nav{align-items:center;padding-bottom:max(18px,env(safe-area-inset-bottom))}
.setup-ui .setup-drawer{margin:auto auto 0;width:100%;max-width:100%;border-radius:20px 20px 0 0}
.setup-ui .install-grid,.setup-ui .install-summary{grid-template-columns:minmax(0,1fr)}
.setup-ui .btn-start{font-size:16px;padding:16px 24px}
}
@media(prefers-reduced-motion:reduce){.setup-ui *{transition:none!important;animation:none!important}}
.setup-ui .setup-guide{margin:15px 0;border:1px solid #bae6fd;background:#f0f9ff;border-radius:10px;padding:14px 16px;font-size:14px}
.setup-ui .setup-guide summary{cursor:pointer;font-weight:600;color:#0e7490}
.setup-ui .setup-guide ol{padding-left:20px}
.setup-ui .setup-guide li{margin-top:10px;line-height:1.55}
.setup-ui .setup-guide .btn,.setup-ui #checkStore{font-size:13px;padding:9px 13px;margin-top:10px}
.setup-ui #connectionResult{margin-top:10px;color:#0e7490;font-size:14px}
.setup-ui .footer-nav .btn{height:48px}
.setup-ui .install-body:focus-within{scroll-padding-block:10px}
  </style>`;
}

async function readInstallationStatusWithRetry() {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await backend.installationStatus();
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
  throw lastError || new Error("Unable to check installation status.");
}

export async function checkInstallation() {
  const cfg = getConfig();
  const marker = getMarker();
  if (marker?.installed) return { installed: true, marker };
  if (cfg.mode === "local") {
    const db = await peekLocalDb();
    if (db && ((db.products || []).length || (db.sales || []).length || db.settings?.storeName)) return { installed: true, marker: setMarker({ mode: "local" }) };
    return { installed: false };
  }
  try {
    const status = await readInstallationStatusWithRetry();
    if (status?.installed) return { installed: true, marker: setMarker({ installationId: status.installationId, installedAt: status.installedAt, mode: cfg.mode }) };
  } catch (e) {
    return { installed: false, error: e.message || "Unable to check installation status." };
  }
  return { installed: false };
}

// Match the theme's 120 falling ribbons, scoped to the success panel.
function celebrateSetup(panel) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches) return;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "setup-confetti";
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  panel.append(canvas);
  const colors = ["#2575fc", "#10b981", "#f43f5e", "#eab308", "#8b5cf6", "#0ea5e9"];
  let frame, last, width, height, particles;
  function stop() {
    cancelAnimationFrame(frame);
    canvas.remove();
  }
  function draw(now) {
    if (!canvas.isConnected || reduced.matches) return stop();
    const dt = last == null ? 1 : Math.min(3, (now - last) * 0.06);
    last = now;
    if (width !== panel.clientWidth || height !== panel.clientHeight) {
      width = panel.clientWidth;
      height = panel.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      particles = Array.from({length: 120}, () => ({
        x: Math.random() * width, y: -Math.random() * height,
        r: Math.random() * 5 + 3, dy: Math.random() * 4 + 2,
        color: colors[Math.floor(Math.random() * colors.length)],
        tilt: Math.floor(Math.random() * 10) - 10,
        speed: Math.random() * 0.07 + 0.05, angle: 0
      }));
    }
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      p.angle += p.speed * dt;
      p.y += (Math.cos(p.angle) + p.dy + p.r / 2) * dt / 2;
      p.x += Math.sin(p.angle) * 2 * dt;
      ctx.beginPath();
      ctx.lineWidth = p.r;
      ctx.strokeStyle = p.color;
      ctx.moveTo(p.x + p.tilt + p.r, p.y);
      ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r);
      ctx.stroke();
      if (p.y > height + 12) {
        p.x = Math.random() * width;
        p.y = -15;
      }
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return stop;
}

export async function showInstallationWizard(root = document.getElementById("view")) {
  const cfg = getConfig();
  let step = -2, busy = false, existingBackend = false, existingStatus = null;
  const data = { ...DEFAULT_INSTALL, ...state.settings, mode: cfg.url ? cfg.mode : DEFAULT_MODE, url: cfg.url || "", key: cfg.key || "", adminId: uid() };
  data.phoneNumbers = parsePhones(data.phoneNumbers);
  if (!data.phoneNumbers.length) data.phoneNumbers = [{ number: "", type: "voice", label: "" }];

  root.innerHTML = css() + `
    <div class="setup-ui">
      <div id="welcome-overlay"><div class="welcome-content">
        <h1 id="welcomeTitle" tabindex="-1">Welcome to Marvels POS.</h1>
        <p>The future of your retail starts here. Set up your store in minutes with our intelligent offline-first architecture.</p>
        <button class="btn-start" id="iStart">Let's get you started! <span aria-hidden="true">→</span></button>
      </div></div>
      <div class="installer-container" hidden>
        <aside class="setup-rail">
          <div class="setup-brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 1 29 8.5v15L16 31 3 23.5v-15Z"/></svg> Marvels POS</div>
          <ol class="steps-list" id="setupList"></ol>
          <div class="setup-rail-footer"><button class="help-link" data-help>ⓘ Having trouble? <strong>Get Help</strong></button></div>
        </aside>
        <div class="main-content">
          <div class="mobile-header-wrapper">
            <div class="mobile-nav"><button class="mobile-back-btn" id="iMobileBack">‹ Back</button><button class="mobile-steps-indicator" id="iSteps"></button></div>
            <div class="mobile-progress-bar"><div class="mobile-progress-fill" id="installProgress"></div></div>
          </div>
          <div class="header-top"><div class="header-text"><h2 id="setupTitle" tabindex="-1"></h2><p id="installSubtitle"></p></div></div>
          <div class="install-body">
            <section class="install-step" data-step="-2">
              <div class="cards-vertical">
                <label class="selection-card"><input type="radio" name="iSetupMode" value="auto" checked>
                  <div class="card-text"><h3>Automatic setup</h3><p>Recommended. Create a new Sheet and Apps Script with Google sign-in, or connect an existing store.</p></div>
                </label>
                <label class="selection-card"><input type="radio" name="iSetupMode" value="manual">
                  <div class="card-text"><h3>Manual installer</h3><p>Configure Google Sheets yourself or use this PC only. Choose this if Google authorization is restricted.</p></div>
                </label>
              </div>
            </section>
            <section class="install-step" data-step="-1">
              <div class="cards-vertical">
                <label class="selection-card"><input type="radio" name="iInstallKind" value="new" checked>
                  <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true"><path d="M8 21v20h32V21M19 41V28h10v13"/><path fill="#cffafe" d="M8 7h32l5 12a7 7 0 0 1-14 0 7 7 0 0 1-14 0 7 7 0 0 1-14 0Z"/><path d="m17 19 2-12m12 12L29 7"/></svg>
                  <div class="card-text"><h3>New Store</h3><p>Create a new store and its first Super Admin.</p></div>
                </label>
                <label class="selection-card"><input type="radio" name="iInstallKind" value="existing">
                  <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="36" height="26" rx="3" fill="#cffafe"/><path d="M21 33v7M11 40h16"/><rect x="29" y="16" width="16" height="27" rx="3" fill="white"/><path d="M35 38h4"/></svg>
                  <div class="card-text"><h3>Existing Store / New Device</h3><p>Reconnect this device to a store already installed.</p></div>
                </label>
              </div>
            </section>
        <section class="install-step active" data-step="0"><h3>1. Store</h3><p class="muted">Store identity, contact lines and language.</p>
          <div class="install-grid">
            <div class="field span-2"><label>Store name</label><input class="input" id="iStore" required value="${esc(data.storeName)}"></div>
            <div class="field span-2"><label>Address</label><textarea class="textarea" id="iAddress" rows="2">${esc(data.address)}</textarea></div>
            <div class="field span-2"><label>Phone numbers</label><div id="iPhones"></div><button class="btn btn-ghost" id="addPhone" type="button">${icon("plus")} Add another number</button><span class="hint">Voice calls, WhatsApp, or both.</span></div>
            <div class="field"><label>Primary language</label><select class="select" id="iLanguage">${LANGUAGE_OPTIONS.map(x=>`<option value="${x.id}" ${data.language===x.id?"selected":""}>${esc(x.native)} — ${esc(x.label)}</option>`).join("")}</select></div>
            <div class="field"><label>Currency</label><input class="input" id="iCurrency" maxlength="4" value="${esc(data.currency || "₹")}"></div>
            <div class="field span-2"><label>Business industry (optional starter catalog)</label>
              <select class="select" id="iDemoIndustry"><option value="">Start with an empty catalog</option>${Object.entries(DEMO_LABELS).map(([id,label])=>'<option value="'+id+'">'+esc(label)+'</option>').join("")}</select>
              <span class="hint">Optionally import example products and hosted photo links after setup. Stock starts at zero. You can also import later in PRO settings.</span>
              <label><input type="checkbox" id="iDemoPhotos"> Include hosted product photos</label>
              <label id="iDemoRightsRow" hidden><input type="checkbox" id="iDemoRights"> I have permission to use the included product photos.</label>
            </div>
          </div>
        </section>

        <section class="install-step" data-step="1"><h3>2. Store access</h3><p class="muted">Choose whether this is a brand-new store backend or a device joining an existing store.</p>
          <div class="field" style="margin-top:18px"><label>Storage mode</label><select class="select" id="iMode"><option value="hybrid" ${data.mode==="hybrid"?"selected":""}>This PC + Google Sheets (recommended)</option><option value="sheets" ${data.mode==="sheets"?"selected":""}>Google Sheets only</option><option value="local" ${data.mode==="local"?"selected":""}>This PC only</option></select><span class="hint">Hybrid is recommended for a client counter because billing remains usable during internet outages.</span></div>
          <div id="iCloudFields">
          <details class="setup-guide" id="setupGuide">
            <summary>How to set up the Google Sheet</summary>
            <ol><li>Create a new Google Sheet and open <b>Extensions → Apps Script</b>.</li>
            <li>Replace the sample code in the new project with the combined POS script. Save it once. It includes purchases and returns.
              <div><button type="button" class="btn btn-outline" id="copyScript">Copy Code.gs</button> <button type="button" class="btn btn-outline" id="downloadScript">Download</button></div>
            </li>
            <li>Choose <b>Deploy → New deployment → Web app</b>. Run as yourself, allow access to Anyone and authorize the deployment.</li>
            <li>Paste the web app URL below. In the editor, run <b>getAuthSetupCode()</b> and enter the code from the execution log within 15 minutes.</li></ol>
          </details><div class="field" style="margin-top:18px"><label>Store connection URL</label><input class="input" id="iUrl" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(data.url)}"><span class="hint">Use the existing Apps Script URL or the staging Direct Sheets store link.</span></div>
          <div class="field" style="margin-top:12px"><label>Optional API key</label><input class="input" id="iKey" type="password" value="${esc(data.key)}"><span class="hint">Only required if the Apps Script deployment uses an API key.</span></div>
          <div class="field" id="iSetupCodeWrap" style="margin-top:12px"><label>One-time setup code</label><input class="input" id="iSetupCode" type="password" autocomplete="off" value="${esc(data.setupCode || "")}" placeholder="Code from getAuthSetupCode()"><span class="hint">Only needed when creating a brand-new cloud store. Existing stores do not need a new code.</span></div>
          </div>
          <button type="button" class="btn btn-outline" id="checkStore">Check Connection</button>
          <div id="connectionResult" role="status"></div>
          <div id="iExistingNotice" class="install-existing-notice" hidden></div>
        </section>

        <section class="install-step" data-step="2"><h3>3. Super Admin</h3><p id="adminStepText" class="muted">For a new store, create the first Super Admin. For an existing store, existing staff credentials are retained.</p>
          <div id="returnLogin" class="install-grid" hidden>
            <div class="field"><label for="returnUser">Staff username</label><input class="input" id="returnUser" autocomplete="username"></div>
            <div class="field"><label for="returnPin">PIN</label><input class="input" type="password" id="returnPin" inputmode="numeric" autocomplete="current-password" maxlength="12"></div>
          </div>
          <div id="newAdminFields" class="install-grid">
            <div class="field"><label>Full name</label><input class="input" id="iAdminName" value=""></div>
            <div class="field"><label>Username</label><input class="input" id="iAdminUser" value="admin" autocomplete="username"></div>
            <div class="field"><label>PIN</label><input class="input" id="iAdminPin" type="password" value="${esc(data.adminPin || "")}" inputmode="numeric" maxlength="12" autocomplete="new-password"></div>
            <div class="field"><label>Confirm PIN</label><input class="input" id="iAdminPin2" type="password" value="${esc(data.adminPin2 || "")}" inputmode="numeric" maxlength="12" autocomplete="new-password"></div>
          </div>
          <div id="existingAdminNotice" class="install-existing-notice" hidden></div>
        </section>

        <section class="install-step" data-step="3"><h3>4. Payments, branding &amp; review</h3><p class="muted">Configure the client-facing appearance and receipt settings. These can be changed later by Super Admin.</p>
          <div class="install-grid">
            <div class="field"><label>Tax / GST / VAT ID</label><input class="input" id="iTaxId" value="${esc(data.taxId || "")}"></div>
            <div class="field"><label>Tax label</label><input class="input" id="iTaxLabel" value="${esc(data.taxLabel || "GST")}"></div>
            <div class="field span-2"><label>UPI ID</label><input class="input" id="iUpi" value="${esc(data.upiId || "")}" placeholder="store@bank"></div>
            <div class="field"><label>Brand name / tagline</label><input class="input" id="iBrandTagline" value="${esc(data.brandTagline || "Grocery POS")}" placeholder="Grocery POS"></div>
            <div class="field"><label>Brand colour</label><div class="install-color-row"><input class="input" id="iColorHex" value="${esc(data.themeColor || "#0f9d58")}" maxlength="7"><input id="iColor" type="color" value="${/^#[0-9a-f]{6}$/i.test(data.themeColor||"")?data.themeColor:"#0f9d58"}"></div></div>
            <div class="field"><label>Branding style</label><div class="segmented full install-segmented" id="brandModeChoices"><button type="button" data-radio-group="iBrandLogoMode" data-value="default">Default icon + text</button><button type="button" data-radio-group="iBrandLogoMode" data-value="custom">Custom logo</button></div></div>
            <div class="field"><label>Overall appearance</label><div class="segmented full install-segmented" id="themeChoices"><button type="button" data-radio-group="iThemeMode" data-value="light">Light</button><button type="button" data-radio-group="iThemeMode" data-value="dark">Dark</button><button type="button" data-radio-group="iThemeMode" data-value="system">System</button></div></div>
            <div class="field"><label>Side menu style</label><div class="segmented full install-segmented" id="sidebarChoices"><button type="button" data-radio-group="iSidebarTheme" data-value="light">Light</button><button type="button" data-radio-group="iSidebarTheme" data-value="brand">Brand colour</button><button type="button" data-radio-group="iSidebarTheme" data-value="dark">Dark</button></div></div>
            <div class="field"><label>POS logo</label><input class="input install-file" id="iLogo" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><span class="hint">Used in the POS sidebar. Max 3 MB.</span></div>
            <div class="field"><label>Invoice / receipt logo</label><input class="input install-file" id="iReceiptLogo" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><span class="hint">Optional separate receipt logo.</span></div>
            <div class="field"><label>Favicon</label><input class="input install-file" id="iFavicon" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><span class="hint">Browser tab and shortcut icon.</span></div>
            <div class="field"><label>Product pictures</label><select class="select" id="iImages"><option value="emoji" ${data.productImageMode==="photo"?"":"selected"}>Emoji</option><option value="photo" ${data.productImageMode==="photo"?"selected":""}>Photos</option></select></div>
            <div class="field"><label>Product code labels</label><select class="select" id="iLabelCode"><option value="qr" ${data.productLabelCode==="barcode"?"":"selected"}>QR code</option><option value="barcode" ${data.productLabelCode==="barcode"?"selected":""}>Barcode</option></select></div>
            <div class="field span-2"><label>Receipt footer</label><textarea class="textarea" id="iFooter" rows="2">${esc(data.receiptFooter || "")}</textarea></div>
          </div>
          <div id="iSummary" class="install-summary install-review-summary"></div>
        </section>
              <section class="install-step setup-done" data-step="4"><div class="setup-check" aria-hidden="true">✓</div><h2 id="iDone" tabindex="-1"></h2><p id="iDoneNote"></p><button id="iLaunch" class="btn btn-primary">Open Marvels POS →</button></section>
        </div>
        <div class="footer-nav" id="installFooter"><button class="btn btn-outline" id="iBack">Back</button><button class="btn btn-primary" id="iNext">Next</button><button class="help-link help-link-mobile" data-help>ⓘ Having trouble? <strong>Get Help</strong></button></div>
        </div>
      </div>
      <dialog class="setup-drawer" aria-labelledby="iDrawerTitle"><form method="dialog"><button class="btn btn-outline" aria-label="Close">×</button></form><h3 id="iDrawerTitle"></h3><div id="iDrawerBody"></div></dialog>
    </div>`;
  hydrateIcons(root);

  const renderPhones = () => {
    const box = $("#iPhones", root);
    box.innerHTML = data.phoneNumbers.map((p, i) => `
      <div class="install-phone-row" data-phone="${i}">
        <div class="field"><label>${i===0?"Number":""}</label><input class="input p-num" type="tel" aria-label="Phone number" value="${esc(p.number)}" placeholder="+91 …"></div>
        <div class="field"><label>${i===0?"Use for":""}</label><select class="select p-type" aria-label="Phone purpose"><option value="voice" ${p.type==="voice"?"selected":""}>Voice calls</option><option value="whatsapp" ${p.type==="whatsapp"?"selected":""}>WhatsApp</option><option value="both" ${p.type==="both"?"selected":""}>Voice + WhatsApp</option></select></div>
        <div class="field"><label>${i===0?"Label":""}</label><input class="input p-label" aria-label="Phone label" value="${esc(p.label)}" placeholder="Support"></div>
        <button class="icon-btn" type="button" data-remove-phone="${i}" title="Remove" aria-label="Remove phone number">${icon("trash")}</button>
      </div>`).join("");
    hydrateIcons(box);
  };
  renderPhones();
  $("#addPhone", root).onclick = () => { data.phoneNumbers.push({ number:"", type:"voice", label:"" }); renderPhones(); };
  $("#iPhones", root).addEventListener("input", () => {
    [...root.querySelectorAll("[data-phone]")].forEach((row) => {
      const i = Number(row.dataset.phone);
      data.phoneNumbers[i] = { number: row.querySelector(".p-num").value, type: row.querySelector(".p-type").value, label: row.querySelector(".p-label").value };
    });
  });
  $("#iPhones", root).addEventListener("change", (e) => {
    const row=e.target.closest("[data-phone]"); if(!row)return;
    const i=Number(row.dataset.phone); data.phoneNumbers[i]={number:row.querySelector(".p-num").value,type:row.querySelector(".p-type").value,label:row.querySelector(".p-label").value};
  });
  $("#iPhones", root).addEventListener("click", (e) => {
    const b=e.target.closest("[data-remove-phone]"); if(!b)return;
    data.phoneNumbers.splice(Number(b.dataset.removePhone),1); if(!data.phoneNumbers.length)data.phoneNumbers.push({number:"",type:"voice",label:""}); renderPhones();
  });

  const getInstallKind = () => root.querySelector('input[name="iInstallKind"]:checked')?.value || "new";
  const syncMode = () => { data.mode = getInstallKind() === "existing" ? (data.mode === "local" ? "hybrid" : data.mode) : (data.mode || "hybrid"); };

  const updateSegmented = (group, value) => root.querySelectorAll(`[data-radio-group="${group}"]`).forEach((b) => b.classList.toggle("active", b.dataset.value === value));
  const setSegmented = (group, value) => {
    if (group === "iBrandLogoMode") data.brandLogoMode = value;
    if (group === "iThemeMode") data.themeMode = value;
    if (group === "iSidebarTheme") data.sidebarTheme = value;
    updateSegmented(group, value);
  };

  const refreshExistingUi = () => {
    const existing = existingBackend;
    $("#iExistingNotice",root).hidden = !existing;
    if (existing) $("#iExistingNotice",root).innerHTML = "<b>Existing store detected.</b><br>This device will reconnect to the existing Google Sheets store. Nothing will be re-initialized or overwritten.";
    $("#newAdminFields",root).style.display = existing ? "none" : "";
    $("#existingAdminNotice",root).hidden = !existing;
    if (existing) $("#existingAdminNotice",root).innerHTML = "<b>Existing Super Admin retained.</b><br>The existing staff accounts and PINs remain unchanged. Use your existing staff credentials to continue.";
    $("#adminStepText",root).textContent = existing ? "This store is already installed. The existing Super Admin and staff directory will not be changed." : "Create the first Super Admin for this new store.";
    $("#setupGuide",root).hidden=getInstallKind()==="existing";
    $("#checkStore",root).hidden=getInstallKind()!=="existing";
    $("#returnLogin",root).hidden=!existing;
    $("#iSetupCodeWrap",root).hidden=getInstallKind()==="existing";
    $("#iNext",root).textContent=step===3?"Install POS":step===2&&existing?"Sign in and connect":step===-1&&getInstallKind()==="new"&&root.querySelector('input[name="iSetupMode"]:checked')?.value==="auto"?"Continue to Google setup":"Next";
  };

  const syncCloudFields = () => {
    const mode=$("#iMode",root)?.value||data.mode||"hybrid";
    data.mode=mode;
    const cloud=mode!=="local";
    $("#iCloudFields",root).style.display=cloud?"":"none";
    if(!cloud){ existingBackend=false; existingStatus=null; }
  };
  const getScript=async()=>{
    const response=await fetch(new URL("../apps-script/Code.gs",import.meta.url),{cache:"no-store"});
    if(!response.ok) throw new Error("Unable to load Code.gs");
    const code=await response.text();
    if(!code.includes("single-file-install")||!code.includes("function returnsCreate_")||
       !code.includes("function receiveBatchPurchase_")||/^\s*</.test(code)) {
      throw new Error("The combined Code.gs is incomplete. Reload the installer and try again.");
    }
    return code;
  };
  $("#copyScript",root).onclick=async()=>{
    try{await navigator.clipboard.writeText(await getScript());toast("Code.gs copied.");}
    catch{toast("Copy unavailable. Use Download instead.","error");}
  };
  $("#downloadScript",root).onclick=async()=>{
    try{
      const a=document.createElement("a");
      a.href=URL.createObjectURL(new Blob([await getScript()],{type:"text/plain;charset=utf-8"}));
      a.download="Code.gs";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch(error){toast(error.message,"error");}
  };
  const detectExistingBackend = async () => {
    collect();
    if (data.mode === "local" || !isCloudUrl(data.url)) {
      existingBackend=false; existingStatus=null; refreshExistingUi(); return;
    }
    try {
      saveConfig({mode:data.mode,url:data.url,key:data.key});
      existingStatus=await readInstallationStatusWithRetry();
      existingBackend=!!existingStatus?.installed;
      if(existingBackend){
        if(existingStatus.storeName){ data.storeName=existingStatus.storeName; $("#iStore",root).value=existingStatus.storeName; }
        if(existingStatus.language){ data.language=existingStatus.language; $("#iLanguage",root).value=existingStatus.language; }
        if(["hybrid","sheets"].includes(existingStatus.mode)) { data.mode=existingStatus.mode; $("#iMode",root).value=existingStatus.mode; }
        const radio=root.querySelector('input[name="iInstallKind"][value="existing"]');
        if(radio) radio.checked=true;
      }
    } catch {
      existingBackend=false; existingStatus=null;
    } finally { saveConfig(cfg); }
    refreshExistingUi();
  };

  root.querySelectorAll('input[name="iInstallKind"]').forEach(r=>r.onchange=()=>{
    existingBackend=false; existingStatus=null;
    if(getInstallKind()==="existing" && $("#iMode",root).value==="local"){
      $("#iMode",root).value="hybrid";
      $("#iMode",root).dispatchEvent(new Event("change",{bubbles:true}));
    }
    syncCloudFields(); renderStep();
  });
  $("#iMode",root).addEventListener("change",()=>{syncCloudFields();refreshExistingUi();});
  syncCloudFields();
  ["iBrandLogoMode","iThemeMode","iSidebarTheme"].forEach((group) => root.querySelectorAll(`[data-radio-group="${group}"]`).forEach((b) => b.addEventListener("click", () => setSegmented(group,b.dataset.value))));
  setSegmented("iBrandLogoMode",data.brandLogoMode||"default");
  setSegmented("iThemeMode",data.themeMode||"light");
  setSegmented("iSidebarTheme",data.sidebarTheme||"light");
  root.addEventListener("input",(e)=>{if(e.target.id==="iAdminPin")data.adminPin=e.target.value;if(e.target.id==="iAdminPin2")data.adminPin2=e.target.value;});

  const collect = () => {
    data.storeName=$("#iStore",root).value.trim(); data.address=$("#iAddress",root).value.trim();
    if(step===3)data.phoneNumbers=cleanPhoneRows(data.phoneNumbers); data.language=$("#iLanguage",root).value; data.currency=$("#iCurrency",root).value.trim()||"₹";
    data.adminName=$("#iAdminName",root)?.value.trim()||data.adminName||""; data.adminUsername=$("#iAdminUser",root)?.value.trim().toLowerCase()||data.adminUsername||"";
    data.adminPin=$("#iAdminPin",root)?.value||data.adminPin||""; data.adminPin2=$("#iAdminPin2",root)?.value||data.adminPin2||"";
    data.taxId=$("#iTaxId",root).value.trim(); data.taxLabel=$("#iTaxLabel",root).value.trim()||"GST"; data.upiId=$("#iUpi",root).value.trim();
    data.themeColor=/^#[0-9a-f]{6}$/i.test($("#iColorHex",root).value.trim())?$("#iColorHex",root).value.trim():$("#iColor",root).value;
    data.brandTagline=$("#iBrandTagline",root)?.value.trim() ?? data.brandTagline ?? "Grocery POS";
    data.productLabelCode=$("#iLabelCode",root).value; data.productImageMode=$("#iImages",root).value; data.receiptFooter=$("#iFooter",root).value.trim();
    data.mode=$("#iMode",root)?.value||data.mode||"hybrid"; data.url=$("#iUrl",root).value.trim(); data.key=$("#iKey",root).value; data.setupCode=$("#iSetupCode",root)?.value.trim()||"";
  };

  // Re-check after editing the URL/key; detection previously ran only when the
  // Existing store radio changed, leaving stale negative results after URL entry.
  $("#iUrl",root).addEventListener("input",()=>{existingBackend=false;existingStatus=null;$("#connectionResult",root).textContent="";refreshExistingUi();});
  $("#iKey",root).addEventListener("input",()=>{existingBackend=false;existingStatus=null;$("#connectionResult",root).textContent="";refreshExistingUi();});

  $("#iDemoPhotos",root).onchange=()=>{const on=$("#iDemoPhotos",root).checked;$("#iDemoRightsRow",root).hidden=!on;if(!on)$("#iDemoRights",root).checked=false;};

  const validate = () => {
    collect();
    if (step===0 && !data.storeName) throw new Error("Store name is required.");
    if(step===0 && $("#iDemoIndustry",root).value && $("#iDemoPhotos",root).checked && !$("#iDemoRights",root).checked) throw new Error("Confirm photo usage permission or select an empty catalog.");
    if (step===1 && data.mode!=="local" && !isCloudUrl(data.url)) throw new Error("Enter the deployed Apps Script Web App URL ending in /exec.");
    if (step===1 && data.mode!=="local" && !isDirectUrl(data.url) && getInstallKind()==="new" && !data.setupCode) throw new Error("Enter the one-time setup code generated by getAuthSetupCode().");
    if (step===1 && isDirectUrl(data.url) && !existingBackend) throw new Error("This staging store must be initialized in the onboarding service first.");
    if (step===1 && getInstallKind()==="existing" && !existingBackend) throw new Error("This URL did not report an installed Marvels POS store. Check the URL or choose New store.");
    if (step===2 && !existingBackend) {
      if (!data.adminName || !data.adminUsername) throw new Error("Super Admin name and username are required.");
      if (!/^\d{4,12}$/.test(data.adminPin||"")) throw new Error("Super Admin PIN must contain 4–12 digits.");
      if (data.adminPin !== data.adminPin2) throw new Error("PIN confirmation does not match.");
    }
    if (step===3 && !/^#[0-9a-f]{6}$/i.test(data.themeColor||"")) throw new Error("Choose a valid brand colour.");
    return true;
  };

  const route=()=>getInstallKind()==="existing"?[-2,-1,1,2,4]:[-2,-1,1,0,2,3,4];
  const renderStep = () => {
    const returning=getInstallKind()==="existing";
    const steps=route(), index=steps.indexOf(step);
    const labels=returning?["Setup Method","Setup Type","Connect Store","Staff Login","Success"]:["Setup Method","Setup Type","Storage Method","Store Details","Admin Setup","Branding & Review","Success"];
    const titles={
      "-2":["Choose your setup method","Select the easiest way to set up or connect your store."],
      "-1":["Select the type of installation","Create a new store or connect this device to an existing one."],
      1:returning?["Connect Store","Provide your existing backend details."]:["Storage Method","Choose how your POS stores data."],
      0:["Store Details","Basic information about your business."],
      2:returning?["Staff Login","Sign in to connect this device."]:["Admin Setup","Create the first Super Admin."],
      3:["Payments, branding & review","Check your store settings before installation."],
      4:["Done",""]
    };
    $("#setupTitle",root).textContent=titles[step][0];
    $("#installSubtitle",root).textContent=titles[step][1];
    $(".header-top",root).hidden=step===4;
    $("#setupList",root).innerHTML=labels.map((label,i)=>'<li class="step-item '+(i<index||step===4?'completed':i===index?'active':'')+'" '+(i===index?'aria-current="step"':'')+'><span class="step-circle">'+(i<index||step===4?'✓':i+1)+'</span>'+label+'</li>').join("");
    $("#iSteps",root).textContent="Steps "+(index+1)+"/"+steps.length;
    $("#iMobileBack",root).style.visibility=step===4?"hidden":"visible";
    $("#iMode",root).closest(".field").hidden=returning;
    $("#installFooter",root).hidden=step===4;
    $("#connectionResult",root).textContent="";
    $(".install-body",root).scrollTop=0;
    if(!$(".installer-container",root).hidden) $("#setupTitle",root).focus({preventScroll:true});

    const p=root.querySelector("#iAdminPin"), p2=root.querySelector("#iAdminPin2");
    if(p) data.adminPin=p.value; if(p2) data.adminPin2=p2.value;
    root.querySelectorAll(".install-step").forEach((x)=>x.classList.toggle("active",Number(x.dataset.step)===step));
    $("#installProgress",root).style.width=`${((index+1)/steps.length)*100}%`;
    $("#iBack",root).disabled=busy;
    $("#iNext",root).textContent=step===3?(existingBackend?"Connect to existing store":"Install POS"):"Next";
    if(step===3){
      const items=[
        ["Store",data.storeName],["Language",LANGUAGE_OPTIONS.find(x=>x.id===data.language)?.label||data.language],
        ["Connection",existingBackend?"Existing store / reconnect":"New store / initialize"],
        ["Super Admin",existingBackend?"Existing account retained":(data.adminName+" (@"+data.adminUsername+")")],
        ["Tax",data.taxId||"Not configured"],["UPI",data.upiId||"Not configured"],
        ["Brand",data.brandTagline||"Grocery POS"],["Brand colour",data.themeColor],
        ["Appearance",data.themeMode||"light"],["Side menu",data.sidebarTheme||"light"],
        ["POS logo",data.logoUrl?"Configured":($("#iLogo",root)?.files?.[0]?"Selected":"Default")],
        ["Receipt logo",data.receiptLogoUrl?"Configured":($("#iReceiptLogo",root)?.files?.[0]?"Selected":"Default")]
      ];
      $("#iSummary",root).innerHTML=items.map(([a,b])=>`<div class="card"><div class="muted">${esc(a)}</div><b>${esc(b)}</b></div>`).join("");
    }
    refreshExistingUi();
  };

  let stopCelebration;
  const done=()=>{
    step=4;
    $("#iDone",root).textContent=existingBackend?"Store connected successfully!":"Store registered successfully!";
    $("#iDoneNote",root).textContent=data.storeName+" is ready on this device.";
    renderStep();
    $("#iDone",root).focus();
    stopCelebration?.();
    stopCelebration = celebrateSetup($(".main-content",root));
  };
  const connect=async()=>{
    const username=$("#returnUser",root).value.trim().toLowerCase(), pin=$("#returnPin",root).value;
    if(!username||!pin)throw new Error("Enter your staff username and PIN.");
    const {onlineLogin,clearAuthToken}=await import("./auth.js");
    const {adoptServerStaff}=await import("./staff.js");
    saveConfig({mode:data.mode,url:data.url,key:data.key});
    try {
      const staff=await onlineLogin(username,pin,{cacheVerifier:true});
      await backend.bootstrap();
      await adoptServerStaff(staff,pin);
    } catch(error){clearAuthToken();saveConfig(cfg);throw error;}
    $("#returnPin",root).value="";
    setMarker({mode:data.mode,installationId:existingStatus?.installationId||""});
    localStorage.setItem("pos.store.link.v1",location.href.split("?")[0]+"?store="+encodeStoreConfig({url:data.url,mode:data.mode}));
    done();
  };
  const install = async () => {
    collect(); validate(); if(busy)return; busy=true; const restore=setButtonBusy($("#iNext",root),"Installing…"); const back=$("#iBack",root); back.disabled=true;
    try {
      if (!data.logoUrl && $("#iLogo",root)?.files?.[0]) data.logoUrl = await readLogo($("#iLogo",root).files[0], data.mode, "store-logo", data);
      if (!data.receiptLogoUrl && $("#iReceiptLogo",root)?.files?.[0]) data.receiptLogoUrl = await readLogo($("#iReceiptLogo",root).files[0], data.mode, "receipt-logo", data);
      if (!data.faviconUrl && $("#iFavicon",root)?.files?.[0]) data.faviconUrl = await readLogo($("#iFavicon",root).files[0], data.mode, "favicon");
      const settings={invoiceLogoData:data.invoiceLogoData||"",receiptLogoData:data.receiptLogoData||"",storeName:data.storeName,address:data.address,phoneNumbers:JSON.stringify(data.phoneNumbers),language:data.language,currency:data.currency,taxId:data.taxId,taxLabel:data.taxLabel,upiId:data.upiId,upiQrUrl:data.upiQrUrl||"",themeColor:data.themeColor,themeMode:data.themeMode,brandTagline:data.brandTagline,brandLogoMode:data.brandLogoMode,sidebarTheme:data.sidebarTheme,productImageMode:data.productImageMode,productLabelCode:data.productLabelCode,logoUrl:data.logoUrl||"",faviconUrl:data.faviconUrl||"",receiptLogoUrl:data.receiptLogoUrl||"",receiptFooter:data.receiptFooter};
      if (isDirectUrl(data.url) && !existingBackend) throw new Error("Initialize this staging store in the onboarding service first.");
      // Never initialize a cloud backend blindly. A client may have lost browser data while
      // the Google Sheet backend remains installed. Re-check immediately before initialization.
      if (data.mode !== "local" && isCloudUrl(data.url)) {
        saveConfig({mode:data.mode,url:data.url,key:data.key});
        try {
          const liveStatus = await backend.installationStatus();
          if (liveStatus?.installed) {
            existingBackend = true;
            existingStatus = liveStatus;
          }
        } catch (probeError) {
          // Continue only if the backend probe itself failed; initialize will still be protected
          // by the explicit already-installed recovery below.
        }
      }
      if (existingBackend) {
        root.querySelector('input[name="iInstallKind"][value="existing"]').checked=true;
        step=2; renderStep(); return;
      }
      if (data.mode !== "local") {
        saveConfig({mode:data.mode,url:data.url,key:data.key});
        try {
          await backend.initialize({setupCode:data.setupCode,installation:{id:uid(),language:data.language,mode:data.mode},settings,admin:{id:data.adminId,name:data.adminName,username:data.adminUsername,phone:data.phoneNumbers[0]?.number||"",role:"admin",active:true,...await makeVerifier(data.adminPin)}});
        } catch (error) {
          // A backend can become installed between the probe and initialize. Treat the
          // authoritative server response as a reconnect signal, not a fatal installation error.
          if (!/already installed/i.test(String(error?.message || error))) throw error;
          existingBackend = true;
          existingStatus = await backend.installationStatus();
          root.querySelector('input[name="iInstallKind"][value="existing"]').checked=true;
          step=2; renderStep(); return;
        }
        const {onlineLogin}=await import("./auth.js");
        await onlineLogin(data.adminUsername,data.adminPin);
      } else {
        saveConfig({mode:"local",url:"",key:""});
        await backend.startFresh();
      }
      await saveSettings(settings);
      await provisionInitialAdmin({id:data.adminId,name:data.adminName,username:data.adminUsername,phone:data.phoneNumbers[0]?.number||"",pin:data.adminPin});
      setMarker({mode:data.mode});
      if(data.mode!=="local") localStorage.setItem("pos.store.link.v1", location.href.split("?")[0] + "?store=" + encodeStoreConfig({url:data.url,key:data.key,mode:data.mode}));
      const demoIndustry=$("#iDemoIndustry",root)?.value;
      if(demoIndustry) {
        try { await importDemoCatalog(demoIndustry,{includePhotos:$("#iDemoPhotos",root).checked && $("#iDemoRights",root).checked}); }
        catch(err) { toast("Store installed. Starter catalog was not confirmed: "+err.message+" Use PRO settings to retry.", "error"); }
      }
      done();
    } catch(e) {
      toast(e.message||"Installation failed.","error");
    } finally { busy=false; restore(); back.disabled=false; }
  };

  async function makeVerifier(pin) {
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
    const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:120000,hash:"SHA-256"},key,256);
    const b64=btoa(String.fromCharCode(...new Uint8Array(bits)));
    const sb64=btoa(String.fromCharCode(...salt));
    return {pinSalt:sb64,pinHash:b64,pinIterations:120000,mustChangePin:false};
  }
  $("#iSwatches",root)?.addEventListener("click", (e) => {
    const b=e.target.closest("[data-install-color]"); if(!b)return;
    const c=b.dataset.installColor; $("#iColorHex",root).value=c; $("#iColor",root).value=c;
  });
  $("#iColor",root)?.addEventListener("input", e => { $("#iColorHex",root).value=e.target.value; });
  $("#iColorHex",root)?.addEventListener("input", e => { if(/^#[0-9a-f]{6}$/i.test(e.target.value.trim())) $("#iColor",root).value=e.target.value.trim(); });
  const start=()=>{
    $("#welcome-overlay",root).hidden=true;
    $(".installer-container",root).hidden=false;
    renderStep();
  };
  $("#checkStore",root).onclick=async()=>{
    if(busy)return;
    const restore=setButtonBusy($("#checkStore",root),"Checking…");
    busy=true;
    $("#iNext",root).disabled=true;
    $("#iBack",root).disabled=true;
    $("#iCloudFields",root).inert=true;
    try{
      await detectExistingBackend();
      $("#connectionResult",root).textContent=existingBackend?"Connected to "+(existingStatus.storeName||"your store")+".":"No installed store found. Check the URL and API key.";
    }finally{
      busy=false;restore();
      $("#iCloudFields",root).inert=false;
      $("#iNext",root).disabled=$("#iBack",root).disabled=false;
    }
  };
  $("#iStart",root).onclick=start;
  $("#iNext",root).onclick=async()=>{
    if(busy)return;
    try {
      if(step===3){await install();return;}
      if(step===-1 && getInstallKind()==="new" && root.querySelector('input[name="iSetupMode"]:checked')?.value==="auto") {
        location.assign("https://onboarding-staging.marvels.pro/?flow=new"); return;
      }
      if(step===1 || (step===2&&existingBackend)){
        busy=true;
        const restore=setButtonBusy($("#iNext",root),step===1?"Checking store…":"Connecting…");
        $("#iBack",root).disabled=true;
        try{
          if(step===2){await connect();return;}
          $(".install-body",root).inert=true;
          await detectExistingBackend();
        }finally{
          $(".install-body",root).inert=false;
          busy=false;restore();$("#iBack",root).disabled=false;
        }
      }
      validate();
      const steps=route();
      step=steps[steps.indexOf(step)+1];
      renderStep();
    }catch(e){toast(e.message,"error");}
  };
  const back=()=>{
    if(busy||step===4)return;
    if(step===-2){
      $("#welcome-overlay",root).hidden=false;
      $(".installer-container",root).hidden=true;
      $("#iStart",root).focus();
      return;
    }
    const steps=route();
    step=steps[steps.indexOf(step)-1];
    renderStep();
  };
  $("#iMobileBack",root).onclick=$("#iBack",root).onclick=back;
  const drawer=$(".setup-drawer",root);
  $("#iSteps",root).onclick=()=>{
    $("#iDrawerTitle",root).textContent="Complete steps";
    $("#iDrawerBody",root).replaceChildren($("#setupList",root).cloneNode(true));
    $("#iDrawerBody",root).firstChild.removeAttribute("id");
    drawer.showModal();
  };
  root.querySelectorAll("[data-help]").forEach(button=>button.onclick=()=>{
    $("#iDrawerTitle",root).textContent="Setup help";
    $("#iDrawerBody",root).innerHTML="<p><b>New store</b><br>Choose This PC only for local billing. For Google Sheets, use the deployed Apps Script web app URL ending in /exec and a fresh one-time code from getAuthSetupCode().</p><p><b>Existing store</b><br>Ask your store administrator for the existing web app URL. Sign in with your own staff username and PIN. You won’t need a setup code.</p>";
    drawer.showModal();
  });
  $("#iLaunch",root).onclick=()=>{
    stopCelebration?.();
    $(".setup-ui",root).remove();
    window.dispatchEvent(new CustomEvent("installation:complete"));
  };
  root.querySelectorAll(".field > label:first-child").forEach(label=>{
    const field=label.parentElement.querySelector("input[id],textarea[id],select[id]");
    if(field)label.htmlFor=field.id;
  });
  if(new URLSearchParams(location.search).get("setupMode")==="manual") {
    root.querySelector('input[name="iSetupMode"][value="manual"]').checked=true;
    start();
  } else {
    renderStep();
    $("#welcomeTitle",root).focus({preventScroll:true});
  }
  return true;
}
