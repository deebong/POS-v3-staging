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
.mq-paper table[role=presentation] td,.mq-paper table[role=presentation] th{border:0}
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
export function quoteDocument(q) {
  const t=q.totals||{}, d=q.storeDetails||{}, c=q.currency||"INR", m=n=>e(money(n,c));
  const cell="padding:9px 8px;border-bottom:1px solid #dce5e1;vertical-align:top;font-size:12px;";
  const right=cell+"text-align:right;white-space:nowrap;";
  const th="padding:9px 8px;background:#e8f0ec;border-bottom:1px solid #c9d9d1;color:#284b40;font-size:11px;text-align:left;";
  const label="font-size:10px;color:#51635d;text-transform:uppercase;letter-spacing:.08em;";
  const rows=(q.items||[]).map((i,n)=>{
    const line=t.lines?.[n]||{}, meta=[i.sku?"SKU "+i.sku:"",i.hsn?"HSN "+i.hsn:""].filter(Boolean).join(" · ");
    return "<tr><td style='"+cell+"color:#65746d'>"+(n+1)+"</td><td style='"+cell+"'><b>"+e(i.name)+"</b>"+
      (meta?"<br><span style='color:#51635d;font-size:10px'>"+e(meta)+"</span>":"")+"</td>"+
      "<td style='"+right+"'>"+e(i.qty)+" "+e(i.unit||"")+"</td><td style='"+right+"'>"+m(i.price)+"</td>"+
      "<td style='"+right+"'>"+e(i.taxRate||0)+"%</td><td style='"+right+"'><b>"+m(line.lineSubtotal??Number(i.price)*Number(i.qty))+"</b></td></tr>";
  }).join("");
  const cents=Math.round((Number(t.tax)||0)*100);
  const taxes=q.gstSupply==="intra"?[["CGST",Math.floor(cents/2)/100],["SGST",(cents-Math.floor(cents/2))/100]]:
    [[q.gstSupply==="inter"?"IGST":"Tax",t.tax]];
  const totals=[["Subtotal",t.subtotal],["Discount",t.discount],...taxes].map(([k,v])=>
    "<tr><td style='padding:5px 8px;color:#51635d'>"+e(k)+"</td><td style='padding:5px 8px;text-align:right;white-space:nowrap'>"+m(v)+"</td></tr>").join("");
  const taxId=String(d.taxId||"").replace(/^GSTIN\s*:?\s*/i,"").trim();
  const address=[d.address,d.phone?"Phone: "+d.phone:"",taxId?"GSTIN: "+taxId:""].filter(Boolean).map(e).join("<br>");
  const customer=[q.customerName||"Customer",q.customerPhone?"Phone: "+q.customerPhone:"",q.customerAddress].filter(Boolean).map(e).join("<br>");
  return "<style>"+quoteStyles+"</style><article class='mq-paper' style='font-family:Arial,sans-serif;color:#18312c;background:#fff'>"+
    "<table role='presentation' style='width:100%;border-collapse:collapse'><tr><td style='width:65%;vertical-align:top;padding:0 8px 15px 0;border-bottom:2px solid #1c6655'>"+
    "<span style='"+label+"color:#24654f;font-weight:bold'>Price quotation</span><br><strong style='font-size:26px'>"+e(q.storeName||"Store")+"</strong>"+
    (address?"<br><span style='font-size:11px;color:#51635d'>"+address+"</span>":"")+
    "</td><td style='text-align:right;vertical-align:top;padding:0 0 15px 8px;border-bottom:2px solid #1c6655'><span style='"+label+"'>Quotation no.</span><br><b>"+e(q.id)+"</b></td></tr></table>"+
    "<table role='presentation' style='width:100%;border-collapse:collapse;margin:14px 0'><tr>"+
    "<td style='width:52%;vertical-align:top;padding:10px 8px 12px 0'><span style='"+label+"'>Prepared for</span><br><b>"+customer+"</b></td>"+
    "<td style='width:25%;vertical-align:top;padding:10px 4px 12px'><span style='"+label+"'>Issued</span><br><b>"+e(issued(q.createdAt))+"</b></td>"+
    "<td style='vertical-align:top;padding:10px 0 12px 4px'><span style='"+label+"'>Valid until</span><br><b>"+e(date(q.expiresAt))+"</b></td></tr></table>"+
    "<div class='mq-scroll'><table style='width:100%;border-collapse:collapse'><thead><tr>"+
    ["#","Description","Qty","Rate","Tax","Amount"].map((h,i)=>"<th style='"+th+(i>=2?"text-align:right;":"")+"'>"+h+"</th>").join("")+
    "</tr></thead><tbody>"+rows+"</tbody></table></div>"+
    "<table role='presentation' style='width:100%;border-collapse:collapse;margin-top:14px'><tr><td style='width:48%'></td><td>"+
    "<table role='presentation' style='width:100%;border-collapse:collapse'>"+totals+
    "<tr><td style='padding:10px 8px;background:#e2f1e9;color:#164f3f;font-weight:bold'>Estimated total</td><td style='padding:10px 8px;background:#e2f1e9;color:#164f3f;font-weight:bold;text-align:right;white-space:nowrap'>"+m(t.total)+"</td></tr></table></td></tr></table>"+
    (c==="INR"&&amountWords(t.total)?"<p style='margin:16px 0;font-size:12px'><b>Amount in words</b><br>"+e(amountWords(t.total))+"</p>":"")+
    "<footer style='border-top:1px solid #dce5e1;margin-top:16px;padding-top:10px;font-size:11px;color:#51635d'>Quotation only. No payment received or stock reserved. Final prices and availability are confirmed at billing.</footer></article>";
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
  const html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><style>@page{size:A4;margin:16mm}body{font-family:Arial,sans-serif}</style><title>Price quotation</title></head><body>'+quoteDocument(q)+'</body></html>';
  const url=URL.createObjectURL(new Blob(["\ufeff",html],{type:"application/msword;charset=utf-8"}));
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

