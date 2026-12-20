import { invoiceLogoSetting } from "./data/logic.js";

// Keep original artwork for the UI. Exports and Sheets use a bounded white-backed JPEG.
export async function exportLogoData(source){
  if(typeof source!=="string"||source.length>4200000||!/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(source))
    throw new Error("Choose a local PNG, JPEG, WebP or GIF logo up to 3 MB.");
  const image=new Image();
  image.src=source;
  await image.decode();
  const edge=Math.max(image.naturalWidth,image.naturalHeight);
  if(!image.naturalWidth||!image.naturalHeight)throw new Error("Cannot read the logo dimensions.");
  if(edge<=1024&&invoiceLogoSetting(source))return source;
  const canvas=document.createElement("canvas");
  for(const limit of [768,512,384,256,160,96]){
    const ratio=Math.min(1,limit/edge);
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const copy=invoiceLogoSetting(canvas.toDataURL("image/jpeg",0.88));
    if(copy)return copy;
  }
  throw new Error("Unable to prepare a compact invoice logo. Choose a smaller image.");
}

export async function prepareInvoiceLogo(settings,kind){
 const candidates=kind==="receipt"
   ?[settings.receiptLogoData,settings.receiptLogoUrl,settings.invoiceLogoData,settings.logoUrl]
   :[settings.invoiceLogoData,settings.logoUrl];
 for(const value of new Set(candidates)){
   if(typeof value!=="string"||!value.startsWith("data:image/"))continue;
   try{
   const source=invoiceLogoSetting(value)||await exportLogoData(value);
   const img=new Image();img.src=source;await img.decode();
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>1024||img.naturalHeight>1024)continue;
   return {image:img,width:img.naturalWidth,height:img.naturalHeight,bytes:Uint8Array.from(atob(source.split(",")[1]),c=>c.charCodeAt(0))};
   }catch{ /* Invalid legacy image. Try the next local copy. */ }
 }
 return null;
}
