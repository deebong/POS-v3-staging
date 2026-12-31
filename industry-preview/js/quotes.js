import { quoteDocument, printQuoteDocument, quoteText, downloadQuoteDoc } from "./quote-document.js?v=quote45";
import { state } from "./store.js";
import { bindDigits } from "./digits.js?v=quote45";
import { getConfig } from "./data/backend.js";
import { isDirectUrl } from "./data/direct-config.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { ensureOnlineStaffAuth } from "./staff.js";
import { backend } from "./data/backend.js";
import { showroomQuote } from "./data/showroom-quotes.js?v=quote45";
import { esc, money, openModal, toast, confirmDialog } from "./ui.js";

const token = () => "qt-" + Array.from(crypto.getRandomValues(new Uint8Array(32)), n=>n.toString(16).padStart(2,"0")).join("");
function styleQuoteModal(m) {
  if (!document.getElementById("quote-modal-style")) {
    const style=document.createElement("style");style.id="quote-modal-style";
    style.textContent=`
      .quote-modal .quote-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 16px}
      .quote-modal .quote-form label{display:grid;gap:7px;font-size:13px;font-weight:650;color:var(--text-2)}
      .quote-modal .quote-form .wide{grid-column:1/-1}
      .quote-modal .quote-form .input,.quote-modal .quote-form .select{width:100%;min-width:0;box-sizing:border-box}
      .quote-modal .quote-form textarea{min-height:76px;resize:vertical}
      .quote-modal .quote-form p{margin:0;line-height:1.5}
      .quote-modal .modal-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}
      .quote-modal .quote-share-actions{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));flex:1 0 100%;gap:8px;align-items:stretch}
      .quote-modal .quote-share-actions .btn{white-space:nowrap;min-width:0;padding-inline:6px;font-size:12px}
      .quote-modal .quote-done{margin-left:auto}
      @media(max-width:560px){.quote-modal .quote-form{grid-template-columns:1fr;gap:13px}
      .quote-modal .quote-share-actions{grid-template-columns:repeat(3,minmax(0,1fr))}}
    `;document.head.appendChild(style);
  }
  m.el.querySelector(".modal").classList.add("quote-modal");
}
function api() {
  if(window.__MARVELS_SHOWROOM__) return {url:""};
  const cfg=getConfig();
  if(!cfg.url || cfg.mode==="local" || isDirectUrl(cfg.url)) throw new Error("Connect an Apps Script store to use shared quotations.");
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(cfg.url)) throw new Error("Use the direct Google Apps Script Web App URL for shared quotations.");
  return {client:createSheetsAdapter(cfg),url:cfg.url};
}
async function request(operation, payload={}) {
  const data={operation,...payload};
  if(operation==="create") data.items=payload.items.map(i=>({id:Number(i.productId??i.id),qty:Number(i.qty)}));
  if(window.__MARVELS_SHOWROOM__) return showroomQuote(operation,data,await backend.bootstrap());
  const {client}=api();
  if(!await ensureOnlineStaffAuth()) throw new Error("Sign in again to manage quotations.");
  return client.request("quoteManage",data,{retries:0,timeoutMs:45000});
}
function shareUrl(url, t) {
  const page=new URL("../quote.html",import.meta.url);
  const bytes=new TextEncoder().encode(JSON.stringify({url,token:t}));
  page.hash=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  return page.href;
}
const paper=quoteDocument;
function printPaper(q) {
  try { printQuoteDocument(q); } catch { toast("Printing could not start. Please try again.","warn"); }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Quote link copied."); }
  catch { toast("Select and copy the link shown above.","warn"); }
}
export function openQuoteDraft({items,discount,customerName,customerPhone,customerAddress}) {
  let cfg;
  try { cfg=api(); } catch(e) { return toast(e.message,"warn"); }
  if(!items.length) return toast("Add items before creating a quote.","warn");
  const supplyField=String(state.settings.taxLabel).toUpperCase()==="GST"
    ? '<label>GST supply type<select class="select" data-supply><option value="">Unclassified</option><option value="intra">Intra-state (CGST + SGST)</option><option value="inter">Inter-state (IGST)</option></select></label>' : "";
  const m=openModal({title:"Create price quotation",sub:"No payment or stock movement is recorded.",size:"lg",
    body:`<div class="quote-form"><label>Customer name (optional)<input class="input" data-name maxlength="80" value="${esc(customerName||"")}"></label>
    <label>Customer phone (optional)<input class="input" data-phone inputmode="numeric" maxlength="15" value="${esc(String(customerPhone||"").replace(/\D/g,"").slice(0,15))}"></label>
    <label class="wide">Customer address (optional)<textarea class="input" data-address maxlength="300">${esc(customerAddress||"")}</textarea></label>
    <div class="wide">${supplyField}</div><p class="muted wide">Current prices and taxes are confirmed when the quote is created. Quotes expire after 15 days.</p></div>`,
    footer:'<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-primary" data-create>Create quote</button>'});
  styleQuoteModal(m);
  const t=token(), b=m.$("[data-create]");
  bindDigits(m.$("[data-phone]"),()=>{});
  if(supplyField) m.$("[data-supply]").value=state.settings.gstSupplyDefault||"";
  m.$("[data-cancel]").onclick=()=>m.close();
  b.onclick=async()=>{
    b.disabled=true;
    try {
      const r=await request("create",{token:t,items,customerName:m.$("[data-name]").value,
        customerPhone:m.$("[data-phone]").value,customerAddress:m.$("[data-address]").value,
        gstSupply:m.$("[data-supply]")?.value||"",discountType:discount.type,discountValue:discount.value});
      const q={...r.quote,customerName:m.$("[data-name]").value,customerPhone:m.$("[data-phone]").value,
        customerAddress:m.$("[data-address]").value,createdAt:r.quote.createdAt||new Date().toISOString(),
        storeDetails:r.quote.storeDetails||{address:state.settings.address,phone:state.settings.phone,taxId:state.settings.taxId}};
      const link=window.__MARVELS_SHOWROOM__?"":shareUrl(cfg.url,t);
      m.body.innerHTML=paper(q)+(link?`<label>Customer link<input class="input" readonly data-link value="${esc(link)}"></label>`:"");
      m.foot.innerHTML='<div class="quote-share-actions"><button class="btn btn-outline" data-print>Print / PDF</button><button class="btn btn-outline" data-doc>Download DOC</button><button class="btn btn-outline" data-wa>WhatsApp</button><button class="btn btn-outline" data-tg>Telegram</button><button class="btn btn-outline" data-email>Email</button><button class="btn btn-outline" data-text>Copy text</button></div><button class="btn btn-primary quote-done" data-close>Done</button>';
      m.$("[data-print]").onclick=()=>printPaper(q);
      m.$("[data-doc]").onclick=()=>downloadQuoteDoc(q);
      const text=()=>quoteText(q)+(link?String.fromCharCode(10)+link:"");
      m.$("[data-wa]").onclick=()=>window.open("https://wa.me/?text="+encodeURIComponent(text()),"_blank","noopener,noreferrer");
      m.$("[data-tg]").onclick=()=>window.open("https://t.me/share/url?url="+encodeURIComponent(link||location.origin)+"&text="+encodeURIComponent(quoteText(q)),"_blank","noopener,noreferrer");
      m.$("[data-email]").onclick=()=>{location.href="mailto:?subject="+encodeURIComponent("Price quotation "+q.id)+"&body="+encodeURIComponent(text());};
      m.$("[data-text]").onclick=async()=>{try{await navigator.clipboard.writeText(text());toast("Quotation text copied.");}catch{toast("Copy is unavailable in this browser.","warn");}};
      m.$("[data-close]").onclick=()=>m.close();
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




