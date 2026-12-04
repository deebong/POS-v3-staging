// Local, dependency-free PDF export. Draw Unicode text using browser fonts,
// then embed each page as a JPEG image. No invoice data leaves this device.
import { gstLineAmounts, invoiceTaxRows, invoiceDateTime, hsnSummary } from "./data/logic.js";

export function invoicePdf(sale,items,settings,kind="receipt",logo=null) {
  const gst=kind==="gst", width=gst?1190:600, height=gst?1684:1050, margin=44;
  const theme=gst&&["classic","modern","minimal","emerald"].includes(settings.gstInvoiceTheme)?settings.gstInvoiceTheme:"classic";
  const palette={classic:["#111827","#f3f4f6","#ffffff"],modern:["#1d4ed8","#dbeafe","#eff6ff"],minimal:["#374151","#ffffff","#ffffff"],emerald:["#065f46","#d1fae5","#ecfdf5"]}[theme];
  const [accent,headerBg,tint]=palette;
  const pages=[];
  let canvas,ctx,y;
  const amount=n=>(settings.currency||"₹")+Number(n||0).toFixed(2);
  const text=v=>String(v??"");
  function newPage(){
    canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,width,height);
    ctx.fillStyle="#17212c";ctx.textBaseline="top";y=margin;pages.push(canvas);
  }
  function lines(value,size=24,bold=false,maxWidth=width-margin*2){
    ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";
    const out=[];let line="";
    for(const ch of Array.from(text(value))){
      if(ch==="\n"){out.push(line);line="";continue;}
      if(line&&ctx.measureText(line+ch).width>maxWidth){out.push(line);line=ch;}else line+=ch;
    }
    out.push(line);return out;
  }
  function write(value,size=24,bold=false){
    for(const line of lines(value,size,bold)){
      if(y+size+12>height-margin)newPage();
      ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";
      ctx.fillText(line,margin,y);y+=size+10;
    }
  }
  function rule(){if(y+20>height-margin)newPage();ctx.fillStyle="#bbc3cc";ctx.fillRect(margin,y,width-2*margin,2);ctx.fillStyle="#17212c";y+=18;}
  function drawLogo(){
    if(!logo?.image||!logo.width||!logo.height)return;
    const scale=Math.min(220/logo.width,110/logo.height);
    const w=logo.width*scale,h=logo.height*scale;
    ctx.drawImage(logo.image,margin,y,w,h);y+=h+16;
  }
  function themedGst(){
    const contentWidth=width-2*margin;
    const cols=[340,80,160,160,100,130,132];
    const labels=["Item / HSN","Qty","Unit price","Taxable value","GST rate","GST amount","Total"];
    const draw=(value,x,top,size=20,bold=false,color="#111827")=>{
      ctx.fillStyle=color;ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";
      ctx.fillText(text(value),x,top);
    };
    const fill=(color,x,top,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,top,w,h);ctx.fillStyle="#17212c";};
    function header(){
      fill(headerBg,margin,y,contentWidth,48);
      let x=margin;
      labels.forEach((v,i)=>{draw(v,x+8,y+13,18,true,accent);x+=cols[i];});
      fill(accent,margin,y+47,contentWidth,2);y+=50;
    }
    function next(){
      newPage();draw(sale.invoiceNo,margin,y,20,true,accent);y+=36;header();
    }
    function ensure(h){if(y+h>height-margin)next();}
    newPage();
    fill(tint,margin,y,contentWidth,theme==="minimal"?4:8);y+=18;
    drawLogo();
    ctx.fillStyle=accent;write(settings.storeName||"Store",theme==="minimal"?46:40,true);
    ctx.fillStyle="#17212c";
    if(settings.address)write(settings.address,22);
    if(settings.phone)write(settings.phone,22);
    if(settings.taxId)write("GSTIN: "+settings.taxId,22);
    fill(accent,margin,y,contentWidth,theme==="minimal"?2:6);y+=20;
    ctx.fillStyle=accent;write("TAX INVOICE / GST BILL",32,true);ctx.fillStyle="#17212c";
    write(sale.invoiceNo+" · "+invoiceDateTime(sale.createdAt,settings.invoiceTimezone),23,true);
    write("Status: "+(sale.status||"completed"),22);
    write("Bill to: "+(sale.customerName||"Walk-in customer"),23,true);
    if(sale.customerAddress)write(sale.customerAddress,22);
    if(sale.customerPhone)write("Phone: "+sale.customerPhone,22);
    write("Payment: "+text(sale.paymentMethod)+" · Amount paid: "+amount(sale.amountPaid),22);
    if(Number(sale.changeDue)>0)write("Change due: "+amount(sale.changeDue),22);
    if(y+100>height-margin)next();else header();
    for(const item of items){
      const a=gstLineAmounts(sale,item);
      const nameLines=lines(item.name,22,true,cols[0]-20);
      const detail=lines([item.sku,item.hsn?"HSN "+item.hsn:""].filter(Boolean).join(" · "),18,false,cols[0]-20);
      const all=[...nameLines.map(v=>[v,22,true]),...detail.filter(Boolean).map(v=>[v,18,false])];
      const values=[text(item.qty),amount(item.price),amount(a.taxable),text(item.taxRate)+"%",amount(a.tax),amount(a.taxable+a.tax)];
      const rowHeight=Math.max(48,all.length*30+14);
      if(rowHeight<=height-2*margin-100)ensure(rowHeight);
      let first=true;
      for(const [value,size,bold] of all){
        ensure(38);
        draw(value,margin+8,y+7,size,bold);
        if(first){let x=margin+cols[0];values.forEach((v,i)=>{draw(v,x+8,y+7,19,false);x+=cols[i+1];});first=false;}
        y+=30;
      }
      if(first){ensure(38);let x=margin+cols[0];values.forEach((v,i)=>{draw(v,x+8,y+7,19);x+=cols[i+1];});y+=30;}
      fill("#cbd5e1",margin,y+5,contentWidth,1);y+=14;
    }
    const totals=[["Subtotal",sale.subtotal],["Discount",sale.discount],["Taxable value",Number(sale.subtotal||0)-Number(sale.discount||0)],...invoiceTaxRows(sale,items,settings.taxLabel||"GST"),["Grand total",sale.total]];
    ensure(totals.length*44+25);y+=18;
    for(const [label,value] of totals){
      const grand=label==="Grand total",x=width-margin-490;
      if(grand)fill(tint,x,y,490,52);
      draw(label,x+12,y+8,grand?27:23,grand,grand?accent:"#111827");
      ctx.font=(grand?"bold ":"")+(grand?27:23)+"px Arial, sans-serif";
      draw(amount(value),width-margin-12-ctx.measureText(amount(value)).width,y+8,grand?27:23,grand,grand?accent:"#111827");
      y+=grand?55:43;
    }
    const summary=hsnSummary(items.map(item=>({sale,item})));
    if(summary.length){
      ensure(100);y+=18;
      draw("HSN / GST tax summary",margin,y,24,true,accent);y+=38;
      for(const r of summary){
        const split=r.supply==="intra"?"CGST "+amount(r.cgst)+" · SGST "+amount(r.sgst):r.supply==="inter"?"IGST "+amount(r.igst):"Unclassified tax "+amount(r.unclassified);
        ensure(82);ctx.fillStyle="#17212c";
        write("HSN "+(r.hsn||"not recorded")+" · "+r.rate+"% · Taxable "+amount(r.taxable),20,true);
        write(split+" · Total tax "+amount(r.tax),20);
      }
    }
    if(settings.receiptFooter){ctx.fillStyle="#17212c";write(settings.receiptFooter,20);}
  }
  if(gst)themedGst();else{
  newPage();
  drawLogo();
  write(settings.storeName||"Store",34,true);
  if(settings.brandTagline)write(settings.brandTagline,21);
  if(settings.address)write(settings.address);
  if(settings.phone)write(settings.phone,21);
  if(settings.taxId)write("GSTIN: "+settings.taxId);
  write(gst?"GST Bill":"Receipt",30,true);
  write(sale.invoiceNo,25,true);write(invoiceDateTime(sale.createdAt,settings.invoiceTimezone));
  if(sale.status==="voided")write("VOIDED",30,true);
  if(sale.customerName&&(gst||String(settings.receiptCustomerName)!=="false"))write("Customer: "+sale.customerName);
  if(gst&&sale.customerAddress)write(sale.customerAddress);
  if(sale.customerPhone&&(gst||String(settings.receiptCustomerPhone)!=="false"))write("Phone: "+sale.customerPhone);
  rule();
  for(const item of items){
    const a=gstLineAmounts(sale,item);
    write(item.name,25,true);
    if(gst&&item.hsn)write("HSN: "+item.hsn,21);
    write(text(item.qty)+" "+text(item.unit)+" × "+amount(item.price));
    write("Taxable: "+amount(a.taxable)+(gst?" · GST "+text(item.taxRate)+"%":""));
    if(gst)write("Tax: "+amount(a.tax)+" · Total: "+amount(a.taxable+a.tax),22);
    rule();
  }
  write("Subtotal: "+amount(sale.subtotal));
  if(Number(sale.discount))write("Discount: "+amount(sale.discount));
  for(const [label,value] of invoiceTaxRows(sale,items,settings.taxLabel||"Tax"))write(label+": "+amount(value));
  rule();write("Grand total: "+amount(sale.total),32,true);
  write("Payment: "+text(sale.paymentMethod));
  if(settings.receiptFooter)write(settings.receiptFooter);
  }
  const ascii=v=>new TextEncoder().encode(v);
  const chunks=[], offsets=[0];let length=0;
  const add=v=>{const b=typeof v==="string"?ascii(v):v;chunks.push(b);length+=b.length;};
  const obj=(id,body)=>{offsets[id]=length;add(id+" 0 obj\n");add(body);add("\nendobj\n");};
  add("%PDF-1.4\n");
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
  obj(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  pages.forEach((page,i)=>{
    const p=3+i*3,img=p+1,stream=p+2,pw=gst?595:300,ph=gst?842:525;
    obj(p,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Im0 "+img+" 0 R >> >> /Contents "+stream+" 0 R >>");
    const bytes=Uint8Array.from(atob(page.toDataURL("image/jpeg",0.88).split(",")[1]),c=>c.charCodeAt(0));
    offsets[img]=length;add(img+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+width+" /Height "+height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+bytes.length+" >>\nstream\n");add(bytes);add("\nendstream\nendobj\n");
    const commands="q\n"+pw+" 0 0 "+ph+" 0 0 cm\n/Im0 Do\nQ\n";
    obj(stream,"<< /Length "+ascii(commands).length+" >>\nstream\n"+commands+"endstream");
  });
  const xref=length;add("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  add("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(chunks,{type:"application/pdf"});
}
