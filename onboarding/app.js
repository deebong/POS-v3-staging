"use strict";
const $ = id => document.getElementById(id);
let csrf = "", flow = null, signedIn = false, busy = false;
const labels = ["sheet","project","content","version","deployment","verify","ready"];
const names = ["Create Google Sheet","Create bound Apps Script","Upload POS code","Create script version","Deploy Web App","Verify Web App","Ready for Super Admin"];
function notice(message, error=false) {
  $("notice").textContent = message;
  $("notice").className = error ? "error" : "";
}
function render() {
  $("signIn").hidden = signedIn || flow?.stage === "done";
  $("setup").hidden = !signedIn || !!flow;
  $("progress").hidden = !flow;
  $("admin").hidden = !signedIn || flow?.stage !== "ready";
  $("openPos").hidden = flow?.stage !== "done";
  if (!flow) return;
  $("store").value = flow.name || $("store").value;
  $("steps").replaceChildren(...names.map((n,i) => {
    const li = document.createElement("li");
    const index = flow.stage === "done" ? labels.length : labels.indexOf(flow.stage);
    li.textContent = (i < index ? "✓ " : i === index ? "→ " : "") + n;
    return li;
  }));
  for (const [id,key] of [["sheet","sheetUrl"],["editor","editorUrl"]]) {
    $(id).hidden = !flow[key]; if (flow[key]) $(id).href = flow[key];
  }
  $("resume").hidden = !signedIn || ["ready","done"].includes(flow.stage);
  $("adopt").hidden = !signedIn || !["deployment","verify"].includes(flow.stage);
  if (flow.posUrl) $("openPos").href = flow.posUrl;
}
async function request(action, extra={}) {
  const r = await fetch("api.php", {method:"POST", credentials:"same-origin",
    headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},
    body:JSON.stringify({action,...extra})});
  const data = await r.json();
  if (!r.ok || !data.ok) throw new Error(data.error || "Setup request failed.");
  if (data.flow) { flow=data.flow; render(); }
  return data;
}
async function run(task) {
  if (busy) return;
  busy=true;
  document.querySelectorAll("button").forEach(b=>b.disabled=true);
  try { await task(); } catch(e) { notice(e.message || "Setup failed.", true); }
  finally { busy=false; document.querySelectorAll("button").forEach(b=>b.disabled=false); }
}
async function advance() {
  for (let i=0;i<7 && flow && !["ready","done"].includes(flow.stage);i++) {
    notice("Working on " + flow.stage + "…");
    await request("step");
  }
  if (flow?.stage === "ready") notice("Google resources are ready. Create your Super Admin.");
}
$("setup").addEventListener("submit", e => {
  e.preventDefault(); run(async()=>{
    await request("begin",{name:$("store").value.trim(),consent:$("consent").checked});
    await advance();
  });
});
$("resume").onclick = () => run(advance);
$("adopt").addEventListener("submit", e => {
  e.preventDefault(); run(async()=>{
    await request("adopt",{deploymentId:$("deployment").value.trim()});
    await advance();
  });
});
function b64(bytes) { return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")); }
$("admin").addEventListener("submit", e => {
  e.preventDefault(); run(async()=>{
    const pin=$("pin").value;
    if (pin !== $("confirm").value) throw new Error("PINs do not match.");
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
    const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:120000},key,256);
    await request("finish",{adminName:$("adminName").value,username:$("username").value,
      pinSalt:b64(salt),pinHash:b64(new Uint8Array(bits)),pinIterations:120000});
    $("pin").value=""; $("confirm").value="";
    notice("Store installed. Open POS and sign in with your new PIN.");
  });
});
async function init() {
  if (location.hostname.endsWith("github.io")) {
    $("signIn").hidden=true;
    notice("Preview only. Google setup requires the separately hosted PHP service.");
    return;
  }
  try {
    const r=await fetch("api.php?action=status",{credentials:"same-origin"});
    const d=await r.json();
    if (!r.ok || !d.ok) throw new Error(d.error || "Onboarding service unavailable.");
    csrf=d.csrf; signedIn=d.signedIn; flow=d.flow;
    if (signedIn) $("account").textContent="Signed in as " + (d.email || "Google account");
    if (d.flash) notice(d.flash,true);
    else if (flow?.stage === "done") notice("Store installed.");
    else if (!signedIn && flow) notice("Sign in to resume the existing setup.");
    render();
  } catch(e) { $("signIn").hidden=true; notice(e.message || "Onboarding service unavailable.",true); }
}
init();
