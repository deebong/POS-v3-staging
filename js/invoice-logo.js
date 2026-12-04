// Only bounded, locally stored JPEGs. No network requests from invoice exports.
export async function prepareInvoiceLogo(settings,kind){
 const source=kind==="receipt"?(settings.receiptLogoData||settings.receiptLogoUrl||settings.invoiceLogoData||settings.logoUrl):(settings.invoiceLogoData||settings.logoUrl);
 if(typeof source!=="string"||source.length>45000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(source))return null;
 try{
   const img=new Image();img.src=source;await img.decode();
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>1024||img.naturalHeight>1024)return null;
   return {image:img,width:img.naturalWidth,height:img.naturalHeight,bytes:Uint8Array.from(atob(source.split(",")[1]),c=>c.charCodeAt(0))};
 }catch{return null;}
}
