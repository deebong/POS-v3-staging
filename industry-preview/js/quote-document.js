// Shared, escaped quotation document for the POS preview and customer print view.
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel = value => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
};
export function quoteDocument(q) {
  let fmt;
  try { fmt = new Intl.NumberFormat("en-IN",{style:"currency",currency:q.currency || "INR",maximumFractionDigits:2}); }
  catch { fmt = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}); }
  const money = n => escapeHtml(fmt.format(Number(n)||0));
  const t=q.totals || {}, details=q.storeDetails || {};
  const lines=(q.items||[]).map((i,n)=>{
    const line=t.lines?.[n];
    return '<tr><td class="qd-number">'+(n+1)+'</td><td><strong>'+escapeHtml(i.name)+'</strong>'+
      (i.sku?'<small>'+escapeHtml(i.sku)+'</small>':'')+'</td>'+
      '<td class="qd-num">'+escapeHtml(i.qty)+(i.unit?' <small>'+escapeHtml(i.unit)+'</small>':'')+'</td>'+
      '<td class="qd-num">'+money(i.price)+'</td><td class="qd-num">'+money(line?.lineSubtotal ?? Number(i.price)*Number(i.qty))+'</td></tr>';
  }).join("");
  return '<article class="qd-paper" aria-label="Price quotation">'+
    '<header class="qd-head"><div><div class="qd-kicker">PRICE QUOTATION</div><h2>'+escapeHtml(q.storeName || "Store")+'</h2>'+
    [details.address,details.phone,details.taxId?'GSTIN: '+details.taxId:''].filter(Boolean).map(v=>'<div class="qd-detail">'+escapeHtml(v)+'</div>').join("")+
    '</div><div class="qd-ref"><span>Quotation no.</span><strong>'+escapeHtml(q.id)+'</strong></div></header>'+
    '<div class="qd-meta"><div><span>Prepared for</span><strong>'+escapeHtml(q.customerName || "Customer")+'</strong></div>'+
    (q.createdAt?'<div><span>Issued</span><strong>'+escapeHtml(dateLabel(q.createdAt))+'</strong></div>':'')+
    '<div><span>Valid until</span><strong>'+escapeHtml(dateLabel(q.expiresAt))+'</strong></div></div>'+
    '<div class="qd-table-wrap"><table><thead><tr><th>#</th><th>Description</th><th class="qd-num">Qty</th><th class="qd-num">Rate</th><th class="qd-num">Amount</th></tr></thead><tbody>'+lines+'</tbody></table></div>'+
    '<div class="qd-totals"><div><span>Subtotal</span><b>'+money(t.subtotal)+'</b></div>'+
    '<div><span>Discount</span><b>'+money(t.discount)+'</b></div><div><span>Tax</span><b>'+money(t.tax)+'</b></div>'+
    '<div class="qd-grand"><span>Estimated total</span><b>'+money(t.total)+'</b></div></div>'+
    '<footer>Quotation only. No payment received or stock reserved. Final prices and availability are confirmed at billing.</footer></article>';
}
export function printQuoteDocument(q) {
  document.querySelector(".quote-print-sheet")?.remove();
  const sheet=document.createElement("section");
  sheet.className="quote-print-sheet";
  sheet.innerHTML=quoteDocument(q);
  document.body.appendChild(sheet);
  document.body.classList.add("quote-printing");
  const cleanup=()=>{document.body.classList.remove("quote-printing");sheet.remove();};
  window.addEventListener("afterprint",cleanup,{once:true});
  try { window.print(); } catch(e) { cleanup(); throw e; }
}
