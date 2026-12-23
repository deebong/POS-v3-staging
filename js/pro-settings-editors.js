// Structured settings inputs. Values are read only when the form is saved.
function el(tag, cls, text) {
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(text !== undefined) node.textContent=text;
  return node;
}
function button(text, cls="btn btn-outline btn-sm") {
  const b=el("button",cls,text); b.type="button"; return b;
}
function field(label, value, options={}) {
  const wrap=el("label","pro-editor-field");
  wrap.append(el("span","",label));
  const input=el("input","input");
  Object.assign(input, options); input.value=String(value ?? "");
  wrap.append(input); return [wrap,input];
}
function editor(host, initial, kind) {
  const isZone=kind==="zone", rows=el("div","pro-editor-rows");
  const empty=el("p","pro-editor-empty",isZone?"No delivery zones. The flat fee applies.":"No dining tables yet.");
  const toolbar=el("div","pro-editor-toolbar");
  const count=el("span","pro-editor-count");
  const add=button(isZone?"Add zone":"Add table");
  toolbar.append(count,add);
  host.replaceChildren(toolbar,rows,empty);
  let disabled=false;
  const refresh=()=>{
    const n=rows.children.length;
    count.textContent=n+" / "+(isZone?20:50)+(isZone?" zones":" tables");
    empty.hidden=n>0;
    add.disabled=disabled || n>=(isZone?20:50);
    host.querySelectorAll("input,button").forEach(n=>{if(n!==add) n.disabled=disabled;});
  };
  function append(item="") {
    if(rows.children.length>=(isZone?20:50)) return;
    const row=el("div","pro-editor-row"+(isZone?" zone-row":""));
    row.dataset.id=isZone?(item.id || "zone-"+crypto.randomUUID().replace(/-/g,"").slice(0,24)):"";
    const [nameWrap,name]=field(isZone?"Zone name":"Table name",isZone?item.name:item,
      {type:"text",maxLength:isZone?60:32,placeholder:isZone?"e.g. Nearby":"e.g. Table 1"});
    name.required=true; name.dataset.field="name"; row.append(nameWrap);
    if(isZone) {
      const [feeWrap,fee]=field("Fee (before tax)",item.fee ?? 0,{type:"number",min:"0",max:"1000000",step:"0.01"});
      fee.required=true; fee.dataset.field="fee"; row.append(feeWrap);
    }
    const remove=button("Remove","btn btn-outline btn-sm pro-editor-remove");
    remove.setAttribute("aria-label",isZone?"Remove delivery zone":"Remove table");
    remove.onclick=()=>{row.remove();refresh();};
    row.append(remove);rows.append(row);refresh();
    return name;
  }
  initial.forEach(append);
  add.onclick=()=>append()?.focus();
  refresh();
  return {
    append,
    names:()=>Array.from(rows.children,r=>r.querySelector('[data-field="name"]').value.trim()),
    setDisabled:value=>{disabled=value;refresh();},
    values:()=>{
      const names=Array.from(rows.children,r=>r.querySelector('[data-field="name"]').value.trim());
      if(names.some(n=>!n)) throw Error(isZone?"Enter a name for every zone.":"Enter a name for every table.");
      if(new Set(names.map(n=>n.toLocaleLowerCase())).size!==names.length)
        throw Error(isZone?"Zone names must be unique.":"Table names must be unique.");
      return isZone?Array.from(rows.children,(r,i)=>{
        const fee=r.querySelector('[data-field="fee"]').value;
        if(fee==="" || !Number.isFinite(Number(fee))) throw Error("Enter a valid fee for every zone.");
        return {id:r.dataset.id,name:names[i],fee:Number(fee)};
      }):names;
    }
  };
}
export function mountTableEditor(host, tables) {
  const list=el("div","pro-editor-list");
  const bulk=el("details","pro-editor-bulk");
  bulk.append(el("summary","","Generate multiple tables"));
  const controls=el("div","pro-editor-bulk-controls");
  const [prefixWrap,prefix]=field("Name prefix","Table",{type:"text",maxLength:24});
  const [countWrap,count]=field("Number to add",1,{type:"number",min:"1",max:"50",step:"1"});
  const generate=button("Generate");
  const message=el("p","pro-editor-message");message.setAttribute("role","status");
  controls.append(prefixWrap,countWrap,generate);bulk.append(controls,message);
  host.replaceChildren(list,bulk);
  const api=editor(list,tables,"table");
  generate.onclick=()=>{
    const p=prefix.value.trim(), n=Number(count.value), names=api.names();
    if(!p || !Number.isInteger(n) || n<1 || n>50-names.length) {
      message.textContent="Enter a prefix and a count within the 50-table limit.";return;
    }
    const used=new Set(names.map(s=>s.toLocaleLowerCase())), next=[];
    for(let i=1;next.length<n;i++) {
      const name=p+" "+i;
      if([...name].length>32) {message.textContent="Generated names must be 32 characters or fewer.";return;}
      if(!used.has(name.toLocaleLowerCase())) {next.push(name);used.add(name.toLocaleLowerCase());}
    }
    next.forEach(name=>api.append(name));
    message.textContent=next.length+(next.length===1?" table added.":" tables added.")+" Save settings to apply.";
  };
  return {...api,setDisabled:value=>{
    api.setDisabled(value);
    bulk.querySelectorAll("input,button").forEach(n=>n.disabled=value);
  }};
}
export function mountZoneEditor(host,zones) { return editor(host,zones,"zone"); }
