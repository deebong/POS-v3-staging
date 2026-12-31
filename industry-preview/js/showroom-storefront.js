import { state } from "./store.js";
import { esc, money, openModal } from "./ui.js";

// The showroom has its own scoped storage. This module never calls a cloud API.
export function openShowroomStorefront() {
  if (!globalThis.__MARVELS_SHOWROOM__) throw Error("Showroom only.");
  const key="showroom.storefront";
  let saved={};
  try { saved=JSON.parse(localStorage.getItem(key)||"{}"); } catch {}
  const products=state.products.filter(p=>p.isActive);
  const valid=new Set(products.map(p=>Number(p.id)));
  let chosen=new Set(Array.isArray(saved.ids)?saved.ids.filter(id=>valid.has(Number(id))).map(Number):products.map(p=>Number(p.id)));
  let name=String(saved.name||state.settings.storeName||"Sample store").slice(0,80);
  let published=!!saved.published, search="", cart=new Map();
  const modal=openModal({title:"Go Live · Store preview",sub:"Private showroom simulation. No website or Google Sheet is created.",size:"lg"});
  const persist=()=>localStorage.setItem(key,JSON.stringify({name,ids:[...chosen],published}));
  function configure(){
    modal.body.innerHTML=`<form class="showroom-shop" id="demoShopConfig">
      <label>Store name<input class="input" name="name" maxlength="80" required value="${esc(name)}"></label>
      <p class="muted">Choose the products customers will see. Changes stay in this browser’s demo.</p>
      <input class="input" type="search" id="demoShopSearch" placeholder="Search products or SKU" aria-label="Search products">
      <div class="demo-shop-actions"><button type="button" class="btn btn-outline" id="allShop">Select all</button>
      <button type="button" class="btn btn-outline" id="noneShop">Clear</button><span id="shopCount"></span></div>
      <div id="shopChoices" class="demo-shop-choices"></div>
      <div class="demo-shop-actions"><button class="btn btn-primary" type="submit">Generate demo store</button>
      ${published?'<button type="button" class="btn btn-outline" id="viewShop">View store</button>':""}</div>
    </form>`;
    const form=modal.$("#demoShopConfig"), list=modal.$("#shopChoices");
    function draw(){
      const q=search.toLowerCase();
      const filtered=products.filter(p=>(p.name+" "+p.sku).toLowerCase().includes(q));
      list.replaceChildren();
      for(const p of filtered.slice(0,80)){
        const label=document.createElement("label"), input=document.createElement("input");
        input.type="checkbox";input.checked=chosen.has(Number(p.id));
        input.onchange=()=>{input.checked?chosen.add(Number(p.id)):chosen.delete(Number(p.id));count();};
        label.append(input,document.createTextNode(" "+p.name));list.append(label);
      }
      if(filtered.length>80){const note=document.createElement("p");note.textContent="Search to narrow the remaining results.";list.append(note);}
      count();
    }
    function count(){modal.$("#shopCount").textContent=chosen.size+" selected";}
    modal.$("#demoShopSearch").value=search;
    modal.$("#demoShopSearch").oninput=e=>{search=e.target.value;draw();};
    modal.$("#allShop").onclick=()=>{chosen=new Set(valid);draw();};
    modal.$("#noneShop").onclick=()=>{chosen.clear();draw();};
    modal.$("#viewShop")?.addEventListener("click",preview);
    form.onsubmit=e=>{e.preventDefault();name=new FormData(form).get("name").trim();
      if(!name||!chosen.size){modal.$("#shopCount").textContent="Enter a name and select at least one product.";return;}
      published=true;persist();preview();
    };
    draw();
  }
  function preview(){
    const visible=products.filter(p=>chosen.has(Number(p.id)));
    modal.body.innerHTML=`<div class="showroom-shop"><div class="demo-shop-actions"><button class="btn btn-outline" id="editShop">Edit setup</button><span class="muted">Demo storefront</span></div>
      <h2>${esc(name)}</h2><input class="input" id="previewSearch" type="search" placeholder="Find a product" aria-label="Find a product">
      <div id="previewProducts" class="demo-shop-products"></div><div class="demo-shop-actions"><b id="previewCart"></b><button class="btn btn-primary" id="testOrder">Place sample order</button></div><p id="shopResult" role="status"></p></div>`;
    const draw=()=>{
      const q=modal.$("#previewSearch").value.toLowerCase(), list=modal.$("#previewProducts");
      list.replaceChildren();
      for(const p of visible.filter(p=>p.name.toLowerCase().includes(q)).slice(0,48)){
        const card=document.createElement("div"), title=document.createElement("b"), add=document.createElement("button");
        title.textContent=p.name;add.className="btn btn-outline";add.textContent="Add · "+money(p.price);
        add.onclick=()=>{cart.set(p.id,(cart.get(p.id)||0)+1);total();};
        card.append(title,add);list.append(card);
      }
    };
    const total=()=>{const n=[...cart.values()].reduce((a,b)=>a+b,0);
      const amount=products.reduce((s,p)=>s+(cart.get(p.id)||0)*Number(p.price),0);
      modal.$("#previewCart").textContent=n+" items · "+money(amount);modal.$("#testOrder").disabled=!n;};
    modal.$("#editShop").onclick=configure;modal.$("#previewSearch").oninput=draw;
    modal.$("#testOrder").onclick=()=>{cart.clear();total();modal.$("#shopResult").textContent="Sample order completed in the preview. No payment, stock or messages were sent.";};
    draw();total();
  }
  published?preview():configure();
}

export function mountShowroomStorefront(box) {
  box.innerHTML='<p class="muted">Try Go Live with this demo catalog. The preview stays in this browser.</p><button type="button" class="btn btn-primary" id="openDemoStore">Open Go Live studio</button>';
  box.querySelector("#openDemoStore").onclick=openShowroomStorefront;
}
