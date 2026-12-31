import { printQuoteDocument } from "./quote-document.js?v=export31";
import { calcTotals } from "./data/logic.js";
const $=id=>document.getElementById(id);
const fmt=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:quote?.currency||"INR",maximumFractionDigits:2}).format(n);
let cfg, quote, requestId;
function randomId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");}
function parseLink(){
  const raw=location.hash.slice(1).replace(/-/g,"+").replace(/_/g,"/");
  const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));
  const c=JSON.parse(new TextDecoder().decode(bytes));
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(c.url) ||
    !/^qt-[a-f0-9]{64}$/.test(c.token)) throw new Error("Invalid quotation link.");
  return c;
}
async function call(action,payload={}){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),45000);
  try {
    const response=await fetch(cfg.url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},
      body:JSON.stringify({action,token:cfg.token,...payload}),redirect:"follow",cache:"no-store",signal:controller.signal});
    const data=await response.json();
    if(!response.ok||!data.ok) throw new Error(data.error||"The store could not be reached.");
    return data;
  } catch(e) {
    if(e.name==="AbortError" || e instanceof TypeError) throw new Error("Connection interrupted. Please retry; the same request will not be duplicated.");
    throw e;
  } finally { clearTimeout(timer); }
}
function feedback(message){ $("status").textContent=message; $("actionStatus").textContent=message; }
function selected(){
  return Array.from($("lines").querySelectorAll("input")).map(i=>({id:Number(i.dataset.id),qty:Number(i.value)})).filter(i=>i.qty>0);
}
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
function totals(){
  const chosen=selected(), lines=chosen.map(x=>({...quote.items.find(p=>p.id===x.id),qty:x.qty}));
  const subtotal=round(lines.reduce((n,l)=>n+round(l.price*l.qty),0));
  const discount=quote.discountType==="percent"?round(subtotal*Math.min(100,quote.discountValue)/100):
    quote.discountType==="amount"?Math.min(subtotal,round(quote.discountValue)):0;
  const ratio=subtotal?discount/subtotal:0;
  const tax=round(lines.reduce((n,l)=>n+round(round(l.price*l.qty)*(1-ratio)*l.taxRate/100),0));
  $("totals").innerHTML=[["Subtotal",subtotal],["Discount",discount],["Tax",tax],["Estimated total",round(subtotal-discount+tax)]]
    .map(([label,value])=>'<div class="total"><span>'+label+'</span><b>'+fmt(value)+'</b></div>').join("");
}
function render(){
  $("title").textContent=quote.storeName || "Store";
  const d=quote.storeDetails||{}; $("storeDetails").textContent=[d.address,d.phone,d.taxId?"GSTIN: "+d.taxId:""].filter(Boolean).join("\n");
  $("meta").textContent=quote.id+" · Valid until "+new Date(quote.expiresAt).toLocaleDateString();
  quote.items.forEach(p=>{
    const tr=document.createElement("tr"), name=document.createElement("td"), rate=document.createElement("td"), qty=document.createElement("td");
    name.textContent=p.name; rate.textContent=fmt(p.price); rate.className="qd-num"; qty.className="qd-num";
    const input=document.createElement("input");input.type="number";input.min="0";input.max="9999";input.step="0.001";
    input.value=String(p.qty);input.dataset.id=p.id;input.setAttribute("aria-label","Quantity of "+p.name);
    input.oninput=totals;qty.append(input);tr.append(name,rate,qty);$("lines").append(tr);
  });
  totals();$("content").hidden=false;
  if(quote.status!=="open"){ $("status").textContent="A response has already been sent to the store."; $("send").disabled=true;
    $("lines").querySelectorAll("input").forEach(i=>i.disabled=true); }
  else $("status").textContent="Adjust quantities or remove items by setting them to zero.";
}
$("quoteForm").onsubmit=async e=>{
  e.preventDefault();
  if($("send").disabled) return;
  const items=selected();
  if(!items.length){feedback("Select at least one item.");return;}
  $("send").disabled=true;
  $("send").textContent="Sending…";
  feedback("Sending your selection to the store…");
  try{
    await call("quoteRespond",{items,name:$("name").value,phone:$("phone").value,note:$("note").value,requestId});
    feedback("Your request was sent to the store for review. No payment was taken.");
    $("send").textContent="Selection sent";
    $("lines").querySelectorAll("input").forEach(i=>i.disabled=true);
    $("customerFields").hidden=true;
  }catch(err){feedback(err.message);$("send").disabled=false;$("send").textContent="Send selection to store";}
};
$("print").onclick=()=>{
  if(!quote) return;
  const choices=selected();
  const items=choices.map(x=>({...quote.items.find(p=>p.id===x.id),qty:x.qty}));
  if(!items.length){feedback("Select at least one item to print.");return;}
  const totals=calcTotals(items,{type:quote.discountType,value:quote.discountValue});
  try{printQuoteDocument({...quote,items,totals,customerName:$("name").value||quote.customerName});}
  catch{feedback("Printing could not start. Please try again.");}
};
try{
  cfg=parseLink();requestId=randomId();quote=(await call("quoteRead")).quote;render();
}catch(err){$("title").textContent="Quotation unavailable";$("status").textContent=err.message;}
