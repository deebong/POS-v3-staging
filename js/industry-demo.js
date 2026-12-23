import { demos } from "./demo-presets.js";
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(n);
let industry="grocery",view="billing",cart=new Map(),sales=[],filter="All";
const escape=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function choose(id) {
  industry=Object.hasOwn(demos,id)?id:"grocery";view="billing";cart=new Map();sales=[];filter="All";
  location.hash=industry;render();
}
function total(){return [...cart].reduce((s,[id,q])=>s+demos[industry].items[id][2]*q,0);}
function add(id,delta){const q=(cart.get(id)||0)+delta;if(q>0)cart.set(id,q);else cart.delete(id);render();}
function render(){
  const d=demos[industry];
  $("industries").innerHTML=Object.entries(demos).map(([id,x])=>`<button data-industry="${id}" class="${id===industry?"active":""}">${escape(x.name)}</button>`).join("");
  const tabs=["Billing","Dashboard",...(industry==="computer"?["PC builder"]:[])];
  const nav=`<div class="toolbar"><div><h2>${escape(d.name)}</h2><p class="muted">Interactive sample � No live data</p></div><div class="tabs">${tabs.map(t=>`<button data-view="${t}" class="${view===t.toLowerCase()?"active":""}">${t}</button>`).join("")}</div></div>`;
  if(view==="dashboard"){
    $("workspace").innerHTML=nav+`<div class="metrics"><div class="metric"><p class="muted">Demo sales</p><h2>${money(sales.reduce((s,n)=>s+n,0))}</h2></div>
      <div class="metric"><p class="muted">Demo transactions</p><h2>${sales.length}</h2></div><div class="metric"><p class="muted">Sample products</p><h2>${d.items.length}</h2></div></div>
      <div class="panel" style="margin-top:16px"><h3>Recent demo sales</h3>${sales.length?sales.slice().reverse().map((n,i)=>`<div class="line">Demo sale ${sales.length-i}<b>${money(n)}</b></div>`).join(""):'<p class="muted">Complete a demo sale in Billing to see it here.</p>'}</div>`;
    return;
  }
  if(view==="pc builder" && industry==="computer"){
    const groups=["CPU","Motherboards","Memory","Storage","Power"];
    $("workspace").innerHTML=nav+`<div class="panel"><h3>Custom PC build</h3><p class="muted">Choose sample components, then add them to the demo cart.</p>
      ${groups.map(g=>`<div class="line"><label>${g} <select data-group="${g}"><option value="">Choose component</option>${d.items.map((i,n)=>i[1]===g?`<option value="${n}">${escape(i[0])} � ${money(i[2])}</option>`:"").join("")}</select></label></div>`).join("")}
      <button data-build class="primary" style="margin-top:14px">Add build to cart</button></div>`;
    return;
  }
  const cats=["All",...new Set(d.items.map(i=>i[1]))];
  $("workspace").innerHTML=nav+`<div class="layout"><section><div class="categories">${cats.map(c=>`<button data-cat="${escape(c)}" class="${c===filter?"active":""}">${escape(c)}</button>`).join("")}</div>
    <div class="products">${d.items.map((p,id)=>filter==="All"||filter===p[1]?`<article class="product"><div class="art">${escape(p[1].slice(0,2).toUpperCase())}</div><small class="muted">${escape(p[1])}</small>
      <h3>${escape(p[0])}</h3><b>${money(p[2])}</b><button data-add="${id}" class="primary">Add</button></article>`:"").join("")}</div></section>
    <aside class="panel"><h3>Demo cart</h3>${cart.size?[...cart].map(([id,q])=>`<div class="line"><div>${escape(d.items[id][0])}<div class="muted">${money(d.items[id][2]*q)}</div></div>
      <div class="qty"><button data-minus="${id}">-</button>${q}<button data-add="${id}">+</button></div></div>`).join(""):'<p class="muted">Add a sample product.</p>'}
      <div class="line"><b>Total</b><b>${money(total())}</b></div><button class="primary" data-sale ${cart.size?"":"disabled"}>Simulate sale</button>
      <button data-quote ${cart.size?"":"disabled"}>Preview quote</button><div id="quotePreview"></div></aside></div>`;
}
document.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b||b.disabled)return;
  if(b.dataset.industry){choose(b.dataset.industry);return;}
  if(b.dataset.view){view=b.dataset.view.toLowerCase();render();return;}
  if(b.dataset.cat){filter=b.dataset.cat;render();return;}
  if(b.dataset.add!==undefined){add(Number(b.dataset.add),1);return;}
  if(b.dataset.minus!==undefined){add(Number(b.dataset.minus),-1);return;}
  if(b.dataset.component!==undefined){const id=Number(b.dataset.component);if(!cart.has(id))cart.set(id,1);render();return;}
  if(b.hasAttribute("data-build")){
    document.querySelectorAll("[data-group]").forEach(s=>{if(s.value!=="")cart.set(Number(s.value),1);});
    view="billing";render();return;
  }
  if(b.hasAttribute("data-sale")&&cart.size){sales.push(total());cart.clear();render();return;}
  if(b.hasAttribute("data-quote")&&cart.size){
    $("quotePreview").innerHTML=`<hr><b>Demo quotation</b>${[...cart].map(([id,q])=>`<div class="line">${escape(demos[industry].items[id][0])} x ${q}</div>`).join("")}<p>Estimated total ${money(total())}</p><small>No invoice or payment created.</small>`;
  }
});
window.addEventListener("hashchange",()=>{const id=location.hash.slice(1);if(id!==industry)choose(id);});
choose(location.hash.slice(1)||"grocery");

