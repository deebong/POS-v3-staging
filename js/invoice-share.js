import { isDirectUrl } from "./data/direct-config.js";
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
const pendingInvoiceLinks = new Set();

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
      <button class="btn btn-outline" id="shareNative" title="Downloads the DOCX if your device cannot share Word files">Share Word file</button>
      <span class="hint" role="status" id="wordShareStatus"></span>
    </div>
    <div class="field" style="margin-top:16px"><label for="shareExpiry">Customer link expiry</label><select class="select" id="shareExpiry"><option value="24">24 hours</option><option value="168" selected>7 days</option><option value="720">30 days</option></select><input class="input" id="shareLink" readonly placeholder="Generate a customer link"><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-outline" id="shareCreate">Generate link</button><button class="btn btn-outline" id="shareCopy">Copy link</button><button class="btn btn-outline" id="shareRevoke">Revoke all invoice links</button></div><span class="hint">Anyone with the link can view this invoice until expiry or revocation. Delivery invoices also show the latest status when the page is refreshed. Requires online synchronized invoice.</span></div>`,footer:'<button class="btn btn-outline" data-close2>Cancel</button><button class="btn btn-primary" id="shareWa">Prepare WhatsApp receipt</button>'});
  const type=()=>modal.$("#shareType").value;
  const filename=()=>sale.invoiceNo+(type()==="gst"?"-GST-Bill":"-Receipt");
  const word=()=>type()==="gst"?gstBillDocument(sale,items,state.settings):receiptWord(sale,items);
  modal.$("[data-close2]").onclick=()=>modal.close();
  modal.$("#sharePrint").onclick=()=>printHtml(type()==="gst"?gstBillHtml(sale,items,state.settings):receiptHtml(sale,items,state.settings),filename());
  const branding={...state.settings},logos={receipt:null,gst:null};
  // Do the asynchronous work before a native-share click to preserve user activation.
  const exportButtons=["#sharePdf","#sharePdfNative","#shareWord","#shareNative"].map(id=>modal.$(id));
  for(const button of exportButtons)button.disabled=true;
  Promise.all(["receipt","gst"].map(async kind=>{
    logos[kind]=await prepareInvoiceLogo(branding,kind);
  })).finally(()=>{for(const button of exportButtons)button.disabled=false;});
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
    const status=modal.$("#wordShareStatus");
    status.textContent="";
    let file;
    try{
      file=new File([docx()],filename()+".docx",{type:DOCX_MIME});
    }catch{
      toast("Word creation failed. Use Legacy Word instead.","error");
      return;
    }
    try{
      if(navigator.share&&navigator.canShare?.({files:[file]})){
        await navigator.share({files:[file],title:filename()});
        return;
      }
    }catch(e){
      if(e.name==="AbortError")return;
      if(!["NotAllowedError","NotSupportedError","TypeError"].includes(e.name)){
        status.textContent="Sharing did not finish. Use Download Word to attach a copy.";
        return;
      }
    }
    try{
      downloadFile(file.name,file,DOCX_MIME);
      status.textContent="This device cannot share Word files directly. Check Downloads for "+file.name+" and attach it manually.";
    }catch{
      status.textContent="Use Download Word to save the file and attach it manually.";
    }
  };
  const linkInput=modal.$("#shareLink");
  const remote=async(action,kind,hours)=>{
    const cfg=getConfig();
    if(cfg.mode==="local"||!navigator.onLine)throw new Error("Connect to Google Sheets and synchronize the invoice first.");
    const url=new URL(cfg.url);
    if(!isDirectUrl(cfg.url) && (url.protocol!=="https:"||url.hostname!=="script.google.com"||!url.pathname.endsWith("/exec")))throw new Error("A deployed Apps Script /exec URL is required.");
    await ensureOnlineStaffAuth();
    const adapter=createSheetsAdapter(cfg);
    return {result:await adapter[action]({gatewayVersion:1,invoiceNo:sale.invoiceNo,kind,hours}),url};
  };
  const waButton=modal.$("#shareWa");
  const clearLink=()=>{linkInput.value="";waButton.textContent="Prepare WhatsApp receipt";};
  modal.$("#shareType").addEventListener("change",clearLink);
  modal.$("#shareExpiry").addEventListener("change",clearLink);
  const createButton=modal.$("#shareCreate");
  const revokeButton=modal.$("#shareRevoke");
  const typeSelect=modal.$("#shareType");
  const expirySelect=modal.$("#shareExpiry");
  const mutateLinks=async(action,label,onSuccess)=>{
    const key=sale.invoiceNo;
    if(pendingInvoiceLinks.has(key))return toast("An invoice link request is still running.","warn");
    pendingInvoiceLinks.add(key);
    const controls=[createButton,revokeButton,typeSelect,expirySelect];
    const button=action==="createInvoiceShare"?createButton:revokeButton;
    const originalLabel=button.textContent;
    const kind=type();
    const hours=Number(expirySelect.value);
    for(const control of controls)control.disabled=true;
    button.textContent=label;
    try{
      onSuccess(await remote(action,kind,hours));
    }catch(e){
      toast(e.message,"error");
    }finally{
      pendingInvoiceLinks.delete(key);
      button.textContent=originalLabel;
      for(const control of controls)control.disabled=false;
    }
  };
  const createLink=()=>mutateLinks("createInvoiceShare","Generating link…",({result,url})=>{
    url.search="";
    url.hash="";
    if(/^ds-[a-f0-9]{64}[.][a-f0-9]{64}$/.test(result.token) && isDirectUrl(getConfig().url)) {
      url.pathname=url.pathname.replace(/pos-api[.]php$/, "invoice.php");
      url.searchParams.set("token",result.token);
      linkInput.value=url.href;
    }else if(result.merchant){
      if(!/^[a-z0-9-]{2,48}$/.test(result.merchant)||!/^gw-[a-zA-Z0-9-]{32,150}$/.test(result.token))throw new Error("Invalid invoice link.");
      linkInput.value="https://bill.marvels.pro/#"+result.merchant+"/"+result.token;
    }else{
      url.searchParams.set("invoiceShare",result.token);
      linkInput.value=url.href;
    }
    waButton.textContent="Open WhatsApp";
    toast("Customer link created.");
  });
  createButton.onclick=createLink;
  modal.$("#shareCopy").onclick=async()=>{if(!linkInput.value)return toast("Generate a link first.","warn");try{await navigator.clipboard.writeText(linkInput.value);toast("Link copied.");}catch(e){linkInput.select();toast("Select and copy the link manually.","warn");}};
  revokeButton.onclick=()=>mutateLinks("revokeInvoiceShares","Revoking links…",()=>{
    clearLink();
    toast("All links for this invoice revoked.");
  });
  waButton.onclick=()=>{
    const phone=whatsappNumber(modal.$("#sharePhone").value);
    if(!phone){toast("Enter a valid WhatsApp number with country code.","warn");return;}
    if(!linkInput.value){createLink();return;}
    const text="Invoice "+sale.invoiceNo+" from "+state.settings.storeName+". Total "+money(sale.total)+"."+(linkInput.value?" "+linkInput.value:"");
    window.open("https://wa.me/"+phone+"?text="+encodeURIComponent(text),"_blank","noopener");
    toast("Review the message and press Send in WhatsApp.");
  };
  return modal;
}
