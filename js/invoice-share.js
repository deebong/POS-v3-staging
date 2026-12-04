import { prepareInvoiceLogo } from "./invoice-logo.js";
import { invoiceDocx, DOCX_MIME } from "./invoice-docx.js";
import { invoicePdf } from "./invoice-pdf.js";
import { receiptHtml } from "./receipt.js";
import { gstBillHtml, gstBillDocument } from "./gst-bill.js";
import { state } from "./store.js";
import { getConfig } from "./data/backend.js";
import { createSheetsAdapter } from "./data/sheets-adapter.js";
import { ensureOnlineStaffAuth } from "./staff.js";
import { esc, money, openModal, printHtml, downloadFile, toast } from "./ui.js";

// Only infer +91 for an unprefixed ten-digit Indian mobile number.
export function whatsappNumber(value) {
  const raw=String(value||"").trim();
  if(!/^[+\d\s()-]+$/.test(raw)) return "";
  let digits=raw.replace(/\D/g,"");
  if(!raw.startsWith("+")&&/^[6-9]\d{9}$/.test(digits)) digits="91"+digits;
  return /^[1-9]\d{7,14}$/.test(digits)?digits:"";
}
function receiptWord(sale,items){
  const html=receiptHtml(sale,items,state.settings);
  return '<!doctype html><html><head><meta charset="utf-8"><style>body{font:11pt Arial} .rc-row,.calc{margin:5pt 0} .rc-row span,.calc span{margin-right:12pt} .rc-total{font-weight:bold} img{max-width:100pt}</style></head><body>'+html+'</body></html>';
}
export function openInvoiceShare(sale,items){
  const modal=openModal({title:"Share invoice",sub:sale.invoiceNo,size:"md",body:`
    <div class="form-grid">
      <div class="field"><label for="shareType">Document</label><select class="select" id="shareType"><option value="receipt">Invoice / Receipt</option><option value="gst">GST Bill</option></select></div>
      <div class="field"><label for="sharePhone">Customer WhatsApp number</label><input class="input" id="sharePhone" type="tel" value="${esc(sale.customerPhone||"")}" placeholder="+91 …"></div>
      <div class="field span-2"><span class="hint">Download PDF or Word files, or use device sharing where supported. Attach downloaded files manually in WhatsApp on desktop.</span></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="btn btn-outline" id="sharePdf">Download PDF</button><button class="btn btn-outline" id="sharePdfNative">Share PDF file</button><button class="btn btn-outline" id="sharePrint">Print / themed PDF</button>
      <button class="btn btn-outline" id="shareWord">Download Word (.docx)</button><button class="btn btn-outline" id="shareLegacyWord">Legacy Word (.doc)</button>
      <button class="btn btn-outline" id="shareNative">Share Word file</button>
    </div>
    <div class="field" style="margin-top:16px"><label for="shareExpiry">Customer link expiry</label><select class="select" id="shareExpiry"><option value="24">24 hours</option><option value="168" selected>7 days</option><option value="720">30 days</option></select><input class="input" id="shareLink" readonly placeholder="Generate a customer link"><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-outline" id="shareCreate">Generate link</button><button class="btn btn-outline" id="shareCopy">Copy link</button><button class="btn btn-outline" id="shareRevoke">Revoke all invoice links</button></div><span class="hint">Anyone with the link can view this invoice until expiry or revocation. Requires online synchronized invoice.</span></div>`,footer:'<button class="btn btn-outline" data-close2>Cancel</button><button class="btn btn-primary" id="shareWa">Open WhatsApp</button>'});
  const type=()=>modal.$("#shareType").value;
  const filename=()=>sale.invoiceNo+(type()==="gst"?"-GST-Bill":"-Receipt");
  const word=()=>type()==="gst"?gstBillDocument(sale,items,state.settings):receiptWord(sale,items);
  modal.$("[data-close2]").onclick=()=>modal.close();
  modal.$("#sharePrint").onclick=()=>printHtml(type()==="gst"?gstBillHtml(sale,items,state.settings):receiptHtml(sale,items,state.settings),filename());
  const branding={...state.settings},logos={receipt:null,gst:null};
  for(const kind of ["receipt","gst"])prepareInvoiceLogo(branding,kind).then(logo=>{logos[kind]=logo;});
  const pdf=()=>invoicePdf(sale,items,state.settings,type(),logos[type()]);
  modal.$("#sharePdf").onclick=()=>{try{downloadFile(filename()+".pdf",pdf(),"application/pdf");}catch(e){toast("PDF creation failed. Use Print / themed PDF.","error");}};
  modal.$("#sharePdfNative").onclick=async()=>{
    try{const file=new File([pdf()],filename()+".pdf",{type:"application/pdf"});
      if(!navigator.canShare?.({files:[file]})||!navigator.share)return toast("Download PDF and attach it manually.","warn");
      await navigator.share({files:[file],title:filename()});
    }catch(e){if(e.name!=="AbortError")toast("PDF sharing failed. Download PDF instead.","warn");}
  };
  const docx=()=>invoiceDocx(sale,items,state.settings,type(),logos[type()]);
  modal.$("#shareWord").onclick=()=>{try{downloadFile(filename()+".docx",docx(),DOCX_MIME);}catch(e){toast("Word creation failed. Use Legacy Word instead.","error");}};
  modal.$("#shareLegacyWord").onclick=()=>downloadFile(filename()+".doc","\uFEFF"+word(),"application/msword;charset=utf-8");
  modal.$("#shareNative").onclick=async()=>{
    try{
      const file=new File([docx()],filename()+".docx",{type:DOCX_MIME});
      if(!navigator.canShare?.({files:[file]})||!navigator.share){toast("File sharing is unavailable here. Download Word and attach it manually.","warn");return;}
      await navigator.share({files:[file],title:filename()});
    }catch(e){if(e.name!=="AbortError")toast("Word sharing failed ("+(e.name||"Error")+"). Download Word and attach manually.","warn");}
  };
  const linkInput=modal.$("#shareLink");
  const remote=async(action)=>{
    const cfg=getConfig();
    if(cfg.mode==="local"||!navigator.onLine)throw new Error("Connect to Google Sheets and synchronize the invoice first.");
    const url=new URL(cfg.url);
    if(url.protocol!=="https:"||url.hostname!=="script.google.com"||!url.pathname.endsWith("/exec"))throw new Error("A deployed Apps Script /exec URL is required.");
    await ensureOnlineStaffAuth();
    const adapter=createSheetsAdapter(cfg);
    return {result:await adapter[action]({invoiceNo:sale.invoiceNo,kind:type(),hours:Number(modal.$("#shareExpiry").value)}),url};
  };
  modal.$("#shareType").addEventListener("change",()=>{linkInput.value="";});
  modal.$("#shareCreate").onclick=async()=>{
    const button=modal.$("#shareCreate");button.disabled=true;
    try{const {result,url}=await remote("createInvoiceShare");url.search="";url.hash="";url.searchParams.set("invoiceShare",result.token);linkInput.value=url.href;toast("Customer link created.");}
    catch(e){toast(e.message,"error");}finally{button.disabled=false;}
  };
  modal.$("#shareCopy").onclick=async()=>{if(!linkInput.value)return toast("Generate a link first.","warn");try{await navigator.clipboard.writeText(linkInput.value);toast("Link copied.");}catch(e){linkInput.select();toast("Select and copy the link manually.","warn");}};
  modal.$("#shareRevoke").onclick=async()=>{const button=modal.$("#shareRevoke");button.disabled=true;try{await remote("revokeInvoiceShares");linkInput.value="";toast("All links for this invoice revoked.");}catch(e){toast(e.message,"error");}finally{button.disabled=false;}};
  modal.$("#shareWa").onclick=()=>{
    const phone=whatsappNumber(modal.$("#sharePhone").value);
    if(!phone){toast("Enter a valid WhatsApp number with country code.","warn");return;}
    const text="Invoice "+sale.invoiceNo+" from "+state.settings.storeName+". Total "+money(sale.total)+"."+(linkInput.value?" "+linkInput.value:"");
    window.open("https://wa.me/"+phone+"?text="+encodeURIComponent(text),"_blank","noopener");
  };
  return modal;
}
