import { idb } from "./idb.js";
import { TAX_MASTER } from "./tax-master.js";
export { TAX_MASTER };
const norm=s=>String(s??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const words=s=>norm(s).split(" ").filter(Boolean);
const starter=TAX_MASTER.headings.map(([hsn,description,category,aliases])=>({hsn,description,category,aliases:aliases.split(",")}));
const KEY="tax.catalogue.import.v1";
const BUNDLED_KEY="tax.catalogue.bundled.v1";
export const BUNDLED_DIRECTORY_URL=new URL("../../data/marvels-hsn-catalogue.json",import.meta.url);
let loading=null;
let entries=starter,meta={version:TAX_MASTER.version,coverage:"starter",hsn:starter.length,sac:0},loaded=false;
export function validateTaxDirectory(data){
 if(!data||data.format!==1||typeof data.version!=="string"||data.version.length>120||!Array.isArray(data.hsn)||!Array.isArray(data.sac)||data.hsn.length>50000||data.sac.length>10000||!data.hsn.length)throw new Error("Invalid classification directory");
 const map=new Map(),sac=new Set();
 for(const [kind,list] of [["hsn",data.hsn],["sac",data.sac]]){
   for(const row of list){
     if(!Array.isArray(row)||row.length!==2||typeof row[0]!=="string"||!/^(?:\d{2}|\d{4}|\d{6}|\d{8})$/.test(row[0])||typeof row[1]!=="string"||!row[1].trim()||row[1].length>12000)throw new Error("Invalid directory row");
     if(kind==="sac"){sac.add(row[0]);continue;}
     if(row[0].length===2)continue;
     const desc=row[1].replace(/_x000D_/g,"").replace(/\s+/g," ").trim();
     const old=map.get(row[0]);
     if(old){if(!old.descriptions.includes(desc))old.descriptions.push(desc);}
     else{const local=starter.find(e=>e.hsn===row[0].slice(0,4));map.set(row[0],{hsn:row[0],descriptions:[desc],category:local?.category||"",aliases:row[0].length===4?(local?.aliases||[]):[]});}
   }
 }
 if(!map.size)throw new Error("Directory contains no selectable HSN classifications");
 return {entries:[...map.values()].map(e=>({hsn:e.hsn,description:e.descriptions.join(" | "),category:e.category,aliases:e.aliases})),meta:{version:data.version,coverage:"imported",hsn:map.size,sac:sac.size}};
}
function activate(result,coverage=result.meta.coverage){entries=result.entries;meta={...result.meta,coverage};loaded=true;return taxDirectoryInfo();}
export const taxDirectoryInfo=()=>({...meta});
async function bundledDirectory(){
 try{
   const res=await fetch(BUNDLED_DIRECTORY_URL,{credentials:"same-origin"});
   if(!res.ok)throw new Error("Bundled directory unavailable");
   const data=await res.json(),result=validateTaxDirectory(data);
   try{await idb.set(BUNDLED_KEY,data);}catch(e){console.warn("Catalogue cache write failed",e);}
   return {result,coverage:"bundled"};
 }catch{
   const cached=await idb.get(BUNDLED_KEY);
   if(cached)return {result:validateTaxDirectory(cached),coverage:"cached bundled"};
   return null;
 }
}
export async function loadTaxDirectory(){
 if(loading)return loading;
 if(loaded)return taxDirectoryInfo();
 loading=(async()=>{
   const local=await idb.get(KEY);
   if(local)return activate(validateTaxDirectory(local),"local override");
   const bundled=await bundledDirectory();
   if(bundled)return activate(bundled.result,bundled.coverage);
   entries=starter;meta={version:TAX_MASTER.version,coverage:"starter",hsn:starter.length,sac:0};
   return taxDirectoryInfo();
 })().finally(()=>{loading=null;});
 return loading;
}
export async function resetTaxDirectory(){
 if(loading)await loading;
 // Do not delete an override unless a replacement can actually be opened.
 const bundled=await bundledDirectory();
 if(!bundled)throw new Error("Bundled directory unavailable. Existing override was retained.");
 await idb.del(KEY);return activate(bundled.result,bundled.coverage);
}
export async function importTaxDirectory(file){
 if(!file||file.size>15*1024*1024)throw new Error("Choose a catalogue JSON file under 15 MB");
 const data=JSON.parse(await file.text()),result=validateTaxDirectory(data);
 if(loading)await loading;
 await idb.set(KEY,data);return activate(result,"local override");
}
export function searchTaxHeadings(query="",category="",limit=12){
 const q=norm(query),cat=norm(category),tokens=words(q);
 const max=Math.min(100,Math.max(1,Number(limit)||12));
 if(!q&&!cat)return [];
 return entries.map(e=>{
   const names=[e.description,...e.aliases].map(norm);
   const exact=e.hsn===q?1000:e.hsn.startsWith(q)&&/^\d+$/.test(q)?500:0;
   const match=tokens.length&&tokens.every(t=>names.some(n=>words(n).includes(t)))?100:0;
   const phrase=q&&names.includes(q)?120:0;
   const categoryMatch=cat&&(norm(e.category)===cat||words(cat).some(t=>words(e.category).includes(t)))?20:0;
   return {...e,score:exact+match+phrase+categoryMatch};
 }).filter(e=>e.score>0).sort((a,b)=>b.score-a.score||a.hsn.localeCompare(b.hsn)).slice(0,max);
}
export function taxRateCandidates(hsn,date){
 const key=String(hsn??"");
 if(!/^(?:\d{4}|\d{6}|\d{8})$/.test(key)||! /^\d{4}-\d{2}-\d{2}$/.test(String(date)))return {status:"unknown",rates:[],autoApply:false};
 const rates=TAX_MASTER.candidates.filter(r=>r.hsn===key.slice(0,4)&&r.from<=date&&(!r.to||date<r.to)).map(r=>({...r,sourceUrl:TAX_MASTER.sources[r.source]}));
 return {status:rates.length?"review-required":"unknown",rates,autoApply:false,version:TAX_MASTER.version};
}
