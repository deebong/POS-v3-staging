import { getConfig } from "./data/backend.js";
import { isDirectUrl } from "./data/direct-config.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { ensureOnlineStaffAuth } from "./staff.js";
import { backend } from "./data/backend.js";
import { showroomQuote } from "./data/showroom-quotes.js";
import { esc, money, openModal, toast, confirmDialog } from "./ui.js";

const token = () => "qt-" + Array.from(crypto.getRandomValues(new Uint8Array(32)), n=>n.toString(16).padStart(2,"0")).join("");
function api() {
  if(window.__MARVELS_SHOWROOM__) return {url:""};
  const cfg=getConfig();
  if(!cfg.url || cfg.mode==="local" || isDirectUrl(cfg.url)) throw new Error("Connect an Apps Script store to use shared quotations.");
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(cfg.url)) throw new Error("Use the direct Google Apps Script Web App URL for shared quotations.");
  return {client:createSheetsAdapter(cfg),url:cfg.url};
}
async function request(operation, payload={}) {
  if(window.__MARVELS_SHOWROOM__) return showroomQuote(operation,payload,await backend.bootstrap());
  const {client}=api();
  if(!await ensureOnlineStaffAuth()) throw new Error("Sign in again to manage quotations.");
  return client.request("quoteManage",{operation,...payload},{retries:0,timeoutMs:45000});
}
function shareUrl(url, t) {
  const page=new URL("./quote.html",location.href);
  const bytes=new TextEncoder().encode(JSON.stringify({url,token:t}));
  page.hash=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  return page.href;
}
function paper(q) {
  const t=q.totals;
  return `<div class="quote-paper" style="border:1px solid var(--border,#dce4e7);border-radius:12px;padding:18px;background:var(--surface,#fff)">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><b style="font-size:1.2em">${esc(q.storeName)}</b><div class="muted">Price quotation · ${esc(q.id)}</div></div>
    <div class="muted">Valid until ${esc(new Date(q.expiresAt).toLocaleDateString())}</div></div>
    <table class="table" style="margin:12px 0"><thead><tr><th>Item</th><th>Qty</th><th>Rate</th></tr></thead><tbody>
    ${q.items.map(i=>`<tr><td>${esc(i.name)}<div class="muted">${esc(i.sku)}</div></td><td>${Number(i.qty)}</td><td>${money(i.price)}</td></tr>`).join("")}</tbody></table>
    <div>Subtotal <b>${money(t.subtotal)}</b></div><div>Discount <b>${money(t.discount)}</b></div>
    <div>Tax <b>${money(t.tax)}</b></div><div style="font-size:1.15em">Estimated total <b>${money(t.total)}</b></div>
    <p class="muted">Quotation only. No payment received or stock reserved. Final prices and availability are confirmed at billing.</p></div>`;
}
function printPaper(q) {
  document.querySelector('.quote-print-sheet')?.remove();
  const sheet=document.createElement('section');
  sheet.className='quote-print-sheet';
  sheet.innerHTML=`<style>
    .quote-print-sheet{display:none}
    @media print {
      body.quote-printing > :not(.quote-print-sheet){display:none!important}
      body.quote-printing .quote-print-sheet{display:block!important;color:#172b35;background:white;font:14px system-ui;padding:16px}
      .quote-print-sheet table{width:100%;border-collapse:collapse}
      .quote-print-sheet th,.quote-print-sheet td{text-align:left;padding:9px;border-bottom:1px solid #ddd}
      .quote-print-sheet .muted{color:#52636b;font-size:12px}
    }
  </style>${paper(q)}`;
  document.body.appendChild(sheet);
  document.body.classList.add('quote-printing');
  const cleanup=()=>{document.body.classList.remove('quote-printing');sheet.remove();};
  window.addEventListener('afterprint',cleanup,{once:true});
  try { window.print(); } catch(e) { cleanup(); toast('Printing could not start. Please try again.','warn'); }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Quote link copied."); }
  catch { toast("Select and copy the link shown above.","warn"); }
}
export function openQuoteDraft({items,discount,customerName}) {
  let cfg;
  try { cfg=api(); } catch(e) { return toast(e.message,"warn"); }
  if(!items.length) return toast("Add items before creating a quote.","warn");
  const m=openModal({title:"Create price quotation",sub:"No payment or stock movement is recorded.",size:"lg",
    body:`<label>Customer name (optional)<input class="input" data-name maxlength="80" value="${esc(customerName||"")}"></label>
    <p class="muted">The server confirms current prices and taxes. Quotes expire after 15 days.</p>`,
    footer:'<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-primary" data-create>Create quote</button>'});
  const t=token(), b=m.$("[data-create]");
  m.$("[data-cancel]").onclick=()=>m.close();
  b.onclick=async()=>{
    b.disabled=true;
    try {
      const r=await request("create",{token:t,items,customerName:m.$("[data-name]").value,
        discountType:discount.type,discountValue:discount.value});
      if(window.__MARVELS_SHOWROOM__) {
        m.body.innerHTML=paper(r.quote)+'<p class="muted">Demo quote saved in this browser. Customer sharing requires a connected store.</p>';
        m.foot.innerHTML='<button class="btn btn-outline" data-print>Print / PDF</button><button class="btn btn-primary" data-close>Done</button>';
        m.$("[data-print]").onclick=()=>printPaper(r.quote);
        m.$("[data-close]").onclick=()=>m.close();
        return;
      }
      const link=shareUrl(cfg.url,t);
      m.body.innerHTML=paper(r.quote)+`<label>Customer link<input class="input" readonly data-link value="${esc(link)}"></label>`;
      m.foot.innerHTML='<button class="btn btn-outline" data-print>Print / PDF</button><button class="btn btn-outline" data-copy>Copy link</button><button class="btn btn-primary" data-wa>Share on WhatsApp</button>';
      m.$("[data-print]").onclick=()=>printPaper(r.quote);
      m.$("[data-copy]").onclick=()=>copy(link);
      m.$("[data-wa]").onclick=()=>window.open("https://wa.me/?text="+encodeURIComponent("Price quotation "+r.id+"\n"+link),"_blank","noopener");
    } catch(e) { toast(e.message,"error"); b.disabled=false; }
  };
}
export async function openQuoteList(loadCart) {
  try { api(); } catch(e) { return toast(e.message,"warn"); }
  const m=openModal({title:"Price quotations",sub:"Review customer selections before billing.",size:"lg",body:"Loading quotations."});
  async function draw() {
    try {
      const {quotes}=await request("list");
      if(!m.el.isConnected) return;
      m.body.innerHTML=quotes.length?quotes.map(q=>`<div class="list-row" style="flex-wrap:wrap">
        <div class="grow"><b>${esc(q.id)}</b><div class="muted">${esc(q.customerName||"Customer")} · ${esc(q.status)} · ${money((q.responseTotals||q.totals).total)}</div></div>
        <button class="btn btn-outline btn-sm" data-view="${esc(q.id)}">View</button>
      </div>`).join(""):"<p>No quotations yet.</p>";
      m.body.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{
        const q=quotes.find(x=>x.id===b.dataset.view);
        const selected=q.response?.items||q.items;
        const detail=openModal({title:q.response?"Customer selection":"Quotation",sub:q.id,size:"lg",
          body:paper({...q,items:selected,totals:q.responseTotals||q.totals})+
            (q.response?`<p>${esc(q.response.name||"")} · ${esc(q.response.phone||"")} · ${esc(q.response.note||"")}</p>`:""),
          footer:'<button class="btn btn-outline" data-close-detail>Close</button><button class="btn btn-primary" data-load>Load into billing</button>'+(window.__MARVELS_SHOWROOM__?'<button class="btn btn-outline" data-print>Print / PDF</button>':'<button class="btn btn-outline" data-rotate>New share link</button>')+'<button class="btn btn-outline" data-withdraw>Withdraw</button>'});
        detail.$("[data-close-detail]").onclick=()=>detail.close();
        detail.$("[data-load]").disabled=q.status==="withdrawn" || new Date(q.expiresAt)<=new Date();
        detail.$("[data-load]").onclick=()=>{if(loadCart(selected,q)){detail.close();m.close();}};
        if(window.__MARVELS_SHOWROOM__) detail.$("[data-print]").onclick=()=>printPaper(q);
        else detail.$("[data-rotate]").onclick=async()=>{
          try {const t=token();await request("rotate",{id:q.id,token:t});
            const url=shareUrl(api().url,t);
            detail.body.insertAdjacentHTML("beforeend",`<label>New link (previous link expired)<input class="input" readonly value="${esc(url)}"></label>`);
            await copy(url);
          } catch(e){toast(e.message,"error");}
        };
        detail.$("[data-withdraw]").onclick=async()=>{
          if(!await confirmDialog({title:"Withdraw quote?",message:"The customer link will stop working.",confirmText:"Withdraw"})) return;
          try{await request("withdraw",{id:q.id});detail.close();await draw();}catch(e){toast(e.message,"error");}
        };
      });
    } catch(e) { if(m.el.isConnected) m.body.textContent=e.message; }
  }
  await draw();
}


