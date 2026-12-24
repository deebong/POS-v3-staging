import { esc, money } from "./ui.js";
function createSplitDraft(total,lines,mode="equal",count=2) {
  const cents=Math.round((total+Number.EPSILON)*100), base=Math.floor(cents/count);
  const parts=Array.from({length:count},(_,i)=>({method:"cash",cents:base+(i<cents%count?1:0),items:[]}));
  lines.forEach((l,i)=>{for(let j=0;j<l.qty;j++){const p=parts[(i+j)%count];let it=p.items.find(x=>x.productId===l.productId);if(it)it.qty++;else p.items.push({productId:l.productId,qty:1});}});
  return {mode,parts};
}

function splitEditorHtml(total,lines,draft) {
  const opts=(values,current)=>values.map(([v,label])=>`<option value="${v}" ${String(v)===String(current)?"selected":""}>${label}</option>`).join("");
  return `<section class="split-editor">
    <div class="field"><label>Split by</label><select class="select" data-split-mode>${opts([["equal","Equal shares"],["items","Item quantities"],["custom","Custom amounts"]],draft.mode)}</select></div>
    <div class="field"><label>Number of shares</label><select class="select" data-split-count>${opts(Array.from({length:9},(_,i)=>[i+2,i+2]),draft.parts.length)}</select></div>
    ${draft.parts.map((p,i)=>`<div class="card card-pad" style="margin:8px 0"><b>Share ${i+1}</b>
      <div class="field"><label>Payment method</label><select class="select" data-split-method="${i}">${opts([["cash","Cash"],["card","Card"],["upi","UPI / QR"]],p.method)}</select></div>
      ${draft.mode==="custom"?`<div class="field"><label>Amount</label><input class="input" inputmode="decimal" data-split-amount="${i}" value="${Number(p.cents)/100}"></div>`:""}
      ${draft.mode==="items"?lines.map(l=>`<div class="field"><label>${esc(l.name)} (${l.qty} ordered)</label><input class="input" type="number" min="0" max="${l.qty}" step="1" data-split-item="${i}:${l.productId}" value="${p.items.find(x=>x.productId===l.productId)?.qty||0}"></div>`).join(""):""}
      <b data-split-value="${i}"></b></div>`).join("")}
    <p class="muted">Record the amounts already received. Cash shares use exact amounts. This produces one invoice.</p>
    <p data-split-error role="status" class="muted"></p></section>`;
}

function updateSplitPreview(root,total,lines,draft,plan) {
  const error=root.querySelector("[data-split-error]");
  try {
    const result=plan(total,lines,draft);
    result.parts.forEach((p,i)=>{const el=root.querySelector(`[data-split-value="${i}"]`);if(el)el.textContent=money(p.cents/100);});
    if(error)error.textContent="Shares match the bill total.";
    return result;
  } catch(e) {
    if(error)error.textContent=e.message;
    root.querySelectorAll("[data-split-value]").forEach(el=>el.textContent="");
    return null;
  }
}

function applySplitField(el,draft) {
  if(el.dataset.splitMethod!==undefined) draft.parts[Number(el.dataset.splitMethod)].method=el.value;
  if(el.dataset.splitAmount!==undefined) {
    const value=el.value.trim();
    draft.parts[Number(el.dataset.splitAmount)].cents=/^\d+(?:\.\d{1,2})?$/.test(value)?Math.round(Number(value)*100):NaN;
  }
  if(el.dataset.splitItem!==undefined) {
    const [i,id]=el.dataset.splitItem.split(":").map(Number), p=draft.parts[i];
    p.items=p.items.filter(x=>x.productId!==id);
    const qty=Number(el.value);
    if(qty!==0)p.items.push({productId:id,qty});
  }
}
export { createSplitDraft, splitEditorHtml, updateSplitPreview, applySplitField };
