// Quotation presentation and exports. All dynamic text is escaped.
const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=(n,currency="INR")=>{try{return new Intl.NumberFormat("en-IN",{style:"currency",currency,maximumFractionDigits:2}).format(Number(n)||0);}catch{return String(Number(n)||0);}};
const date=v=>{const d=new Date(v);return v&&!isNaN(d)?d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}):"";};
const issued=v=>{const d=new Date(v);return v&&!isNaN(d)?d.toLocaleString("en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:true,timeZoneName:"short"}):"";};
export function amountWords(value){
  const n=Math.round(Number(value)*100);if(!Number.isSafeInteger(n)||n<0||n>99999999999)return "";
  const ones=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
  function words(x){if(x<20)return ones[x];if(x<100)return (tens[Math.floor(x/10)]+" "+ones[x%10]).trim();
    for(const [size,label] of [[10000000,"Crore"],[100000,"Lakh"],[1000,"Thousand"],[100,"Hundred"]]){
      if(x>=size)return (words(Math.floor(x/size))+" "+label+" "+words(x%size)).trim();
    }}
  const rupees=Math.floor(n/100), paise=n%100;
  return "Rupees "+(words(rupees)||"Zero")+(paise?" and "+words(paise)+" Paise":"")+" Only";
}
export const quoteStyles=`
.mq-paper{font:14px/1.5 Arial,sans-serif;color:#18312c;background:#fff;padding:24px;border:1px solid #d6e1dd;border-radius:12px}
.mq-head,.mq-meta,.mq-total>div{display:flex;justify-content:space-between;gap:14px}
.mq-head{border-bottom:2px solid #1c6655;padding-bottom:16px;flex-wrap:wrap}
.mq-head h2{font-size:26px;margin:2px 0 5px;letter-spacing:-.04em}
.mq-kicker{font-size:11px;letter-spacing:.14em;color:#24654f;font-weight:bold}
.mq-muted,.mq-paper small,.mq-paper footer{color:#51635d;font-size:12px;white-space:pre-line}
.mq-meta{justify-content:flex-start;flex-wrap:wrap;margin:16px 0}.mq-meta div{min-width:110px}
.mq-meta span{display:block;font-size:11px;color:#51635d}.mq-meta b{white-space:pre-line}
.mq-scroll{overflow:auto}.mq-paper table{border-collapse:collapse;width:100%;font-size:12px}
.mq-paper th,.mq-paper td{padding:9px 7px;text-align:left;border-bottom:1px solid #dce5e1;vertical-align:top}
.mq-paper th{background:#e8f0ec;color:#284b40}.mq-paper small{display:block}
.mq-paper .mq-num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.mq-total{margin:16px 0 12px auto;max-width:330px}.mq-total>div{padding:5px 8px}
.mq-total .mq-grand{background:#e2f1e9;border-radius:7px;font-weight:bold;padding:10px 8px;color:#164f3f}
.mq-paper footer{border-top:1px solid #dce5e1;margin-top:16px;padding-top:10px}
.quote-print-sheet{display:none}
@media print{body.quote-printing>*:not(.quote-print-sheet){display:none!important}
body.quote-printing .quote-print-sheet{display:block!important;background:white}
.mq-paper thead{display:table-header-group}.mq-paper *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
@page{size:A4;margin:14mm}}
@media print{.mq-paper{border:0;padding:0;border-radius:0;color:#111}.mq-scroll{overflow:visible}.mq-paper tr{break-inside:avoid}.mq-paper th{print-color-adjust:exact}.mq-total{break-inside:avoid}}
`;
export function quoteDocument(q){
  const t=q.totals||{}, d=q.storeDetails||{}, c=q.currency||"INR", m=n=>e(money(n,c));
  const cents=Math.round((Number(t.tax)||0)*100);
  const taxRows=q.gstSupply==="intra"
    ? `<div><span>CGST</span><b>${m(Math.floor(cents/2)/100)}</b></div><div><span>SGST</span><b>${m((cents-Math.floor(cents/2))/100)}</b></div>`
    : `<div><span>${q.gstSupply==="inter"?"IGST":"Tax"}</span><b>${m(t.tax)}</b></div>`;
  const rows=(q.items||[]).map((i,n)=>{
    const line=t.lines?.[n]||{}, base=line.lineSubtotal??Number(i.price)*Number(i.qty);
    return `<tr><td>${n+1}</td><td><b>${e(i.name)}</b><small>${e(i.sku)}</small></td><td>${e(i.hsn||"—")}</td><td class="mq-num">${e(i.qty)} ${e(i.unit||"")}</td><td class="mq-num">${m(i.price)}</td><td class="mq-num">${m(base)}</td><td class="mq-num">${e(i.taxRate||0)}%</td><td class="mq-num">${m(line.lineTax||0)}</td></tr>`;
  }).join("");
  return `<style>${quoteStyles}</style><article class="mq-paper">
    <header class="mq-head"><div><div class="mq-kicker">PRICE QUOTATION</div><h2>${e(q.storeName||"Store")}</h2>
    <div class="mq-muted">${e([d.address,d.phone,d.taxId?"GSTIN: "+d.taxId:""].filter(Boolean).join("\n"))}</div></div>
    <div><div class="mq-muted">Quotation no.</div><b>${e(q.id)}</b></div></header>
    <section class="mq-meta"><div><span>Prepared for</span><b>${e(q.customerName||"Customer")}</b>
    ${q.customerPhone?`<small>${e(q.customerPhone)}</small>`:""}${q.customerAddress?`<small>${e(q.customerAddress)}</small>`:""}</div>
    <div><span>Issued</span><b>${e(issued(q.createdAt))}</b></div><div><span>Valid until</span><b>${e(date(q.expiresAt))}</b></div></section>
    <div class="mq-scroll"><table><thead><tr><th>#</th><th>Description / SKU</th><th>HSN</th><th class="mq-num">Qty</th><th class="mq-num">Rate</th><th class="mq-num">Amount</th><th class="mq-num">Tax %</th><th class="mq-num">Tax</th></tr></thead><tbody>${rows}</tbody></table></div>
    <section class="mq-total"><div><span>Subtotal</span><b>${m(t.subtotal)}</b></div><div><span>Discount</span><b>${m(t.discount)}</b></div>
    ${taxRows}<div class="mq-grand"><span>Estimated total</span><b>${m(t.total)}</b></div></section>
    ${c==="INR"&&amountWords(t.total)?`<p><b>Amount in words</b> · ${e(amountWords(t.total))}</p>`:""}
    <footer>Quotation only. No payment received or stock reserved. Final prices and availability are confirmed at billing.</footer></article>`;
}
export function quoteText(q){
  const m=n=>money(n,q.currency||"INR"),t=q.totals||{};
  return [q.storeName,"Price quotation "+q.id,q.createdAt?"Issued: "+issued(q.createdAt):"",q.customerName?"Prepared for: "+q.customerName:"",
    q.customerPhone?"Phone: "+q.customerPhone:"",q.customerAddress?"Address: "+q.customerAddress:"",
    "Valid until: "+date(q.expiresAt),...(q.items||[]).map(i=>`${i.name} (${i.sku}) · ${i.qty} ${i.unit||""} × ${m(i.price)}`),
    "Subtotal: "+m(t.subtotal),"Discount: "+m(t.discount),"Tax: "+m(t.tax),"Estimated total: "+m(t.total),
    "Quotation only. No payment received or stock reserved."].filter(Boolean).join("\n");
}
export function downloadQuoteDoc(q){
  const html='<!doctype html><html><head><meta charset="utf-8"><title>Price quotation</title></head><body>'+quoteDocument(q)+'</body></html>';
  const url=URL.createObjectURL(new Blob([html],{type:"application/msword"}));
  const a=document.createElement("a");a.href=url;a.download=String(q.id||"quotation").replace(/[^a-z0-9-]/gi,"_")+".doc";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function printQuoteDocument(q){
  document.querySelector(".quote-print-sheet")?.remove();
  const sheet=document.createElement("section");sheet.className="quote-print-sheet";sheet.innerHTML=quoteDocument(q);
  document.body.appendChild(sheet);document.body.classList.add("quote-printing");
  const cleanup=()=>{document.body.classList.remove("quote-printing");sheet.remove();};
  window.addEventListener("afterprint",cleanup,{once:true});try{window.print();}catch(err){cleanup();throw err;}
}

