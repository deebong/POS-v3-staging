import { tableServiceLabel } from "./data/table-service.js";
import { invoiceLines } from "./data/plugins.js";
// Local, dependency-free PDF export. Draw Unicode text using browser fonts,
// then embed each page as a JPEG image. No invoice data leaves this device.
import { registrationNumber, gstLineAmounts, invoiceTaxRows, invoiceDateTime, hsnSummary } from "./data/logic.js";

export function invoicePdf(sale,items,settings,kind="receipt",logo=null) {
  items=invoiceLines(sale,items);
  const gst=kind==="gst", width=gst?1190:600, height=1684, margin=44;
  const theme=gst&&["classic","modern","minimal","emerald"].includes(settings.gstInvoiceTheme)?settings.gstInvoiceTheme:"classic";
  const palette={classic:["#111827","#f3f4f6","#ffffff"],modern:["#1d4ed8","#dbeafe","#eff6ff"],minimal:["#374151","#ffffff","#ffffff"],emerald:["#065f46","#d1fae5","#ecfdf5"]}[theme];
  const [accent,headerBg,tint]=palette;
  // Oversample text without changing the printed dimensions.
  const scaleFactor=gst?1.5:2;
  const pages=[];
  let canvas,ctx,y;
  const amount=n=>(settings.currency||"₹")+Number(n||0).toFixed(2);
  const text=v=>String(v??"");
  function newPage(){
    canvas=document.createElement("canvas");canvas.width=width*scaleFactor;canvas.height=height*scaleFactor;
    ctx=canvas.getContext("2d");ctx.scale(scaleFactor,scaleFactor);ctx.fillStyle="#fff";ctx.fillRect(0,0,width,height);
    ctx.fillStyle="#17212c";ctx.textBaseline="top";y=margin;pages.push(canvas);
  }
  function lines(value,size=24,bold=false,maxWidth=width-margin*2){
    ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";
    const out=[];
    for(const paragraph of text(value).split(/\r?\n/)){
      let line="";
      for(const word of paragraph.split(/\s+/).filter(Boolean)){
        const joined=line?line+" "+word:word;
        if(ctx.measureText(joined).width<=maxWidth){line=joined;continue;}
        if(line)out.push(line);
        line="";
        // Split only a single token too wide for an otherwise empty row.
        for(const ch of word){
          if(line&&ctx.measureText(line+ch).width>maxWidth){out.push(line);line="";}
          line+=ch;
        }
      }
      out.push(line);
    }
    return out;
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
    const scale=Math.min(220/logo.width,110/logo.height,2);
    const w=logo.width*scale,h=logo.height*scale;
    ctx.drawImage(logo.image,gst?margin:(width-w)/2,y,w,h);y+=h+16;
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
    drawLogo();
    ctx.fillStyle=accent;write(settings.storeName||"Store",theme==="minimal"?46:40,true);
    ctx.fillStyle="#17212c";
    if(settings.address)write(settings.address,22);
    if(settings.phone)write(settings.phone,22);
    if(settings.taxId)write("GSTIN: "+registrationNumber(settings.taxId),22);
    fill(accent,margin,y,contentWidth,theme==="minimal"?2:6);y+=20;
    ctx.fillStyle=accent;write("TAX INVOICE / GST BILL",32,true);ctx.fillStyle="#17212c";
    write(sale.invoiceNo+" · "+invoiceDateTime(sale.createdAt,settings.invoiceTimezone),23,true);
    write("Status: "+(sale.status||"completed"),22);
    write("Bill to: "+(sale.customerName||"Walk-in customer"),23,true);
    if(tableServiceLabel(sale.note))write("Table: "+tableServiceLabel(sale.note),22);
    if(sale.customerAddress)write(sale.customerAddress,22);
    if(sale.customerPhone)write("Phone: "+sale.customerPhone,22);
    write("Payment: "+text(sale.paymentMethod)+" · Amount paid: "+amount(sale.amountPaid),22);
    (sale.split?.parts||[]).forEach((p,i)=>write("Share "+(i+1)+" · "+p.method+": "+amount(p.cents/100),22));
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
    const ink="#17212c",muted="#465567",right=width-margin;
    function reserve(h){
      if(y+h>height-margin && y>margin)newPage();
    }
    function centered(value,size,bold=false,color=muted){
      for(const line of lines(value,size,bold)){
        reserve(size+10);
        ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";
        ctx.fillStyle=color;ctx.textAlign="center";
        ctx.fillText(line,width/2,y);ctx.textAlign="left";ctx.fillStyle=ink;
        y+=size+10;
      }
    }
    function pair(label,value,size=23,bold=false,color=ink){
      const font=(bold?"bold ":"")+size+"px Arial, sans-serif";
      ctx.font=font;
      const split=ctx.measureText(label).width+ctx.measureText(value).width+20>right-margin;
      if(split)write(label,size,bold);
      reserve(size+10);
      ctx.font=font;ctx.fillStyle=color;
      if(!split)ctx.fillText(label,margin,y);
      ctx.textAlign="right";ctx.fillText(value,right,y,right-margin);
      ctx.textAlign="left";ctx.fillStyle=ink;y+=size+10;
    }
    drawLogo();
    centered(settings.storeName||"Store",36,true,ink);
    for(const value of [settings.brandTagline,settings.address,settings.phone])if(value)centered(value,20);
    if(settings.taxId)centered("GSTIN: "+registrationNumber(settings.taxId),20);
    y+=10;rule();
    pair("Receipt",text(sale.invoiceNo),23,true);
    write(invoiceDateTime(sale.createdAt,settings.invoiceTimezone),20);
    if(sale.status==="voided")write("VOIDED",30,true);
    if(tableServiceLabel(sale.note))write("Table: "+tableServiceLabel(sale.note),21);
    if(sale.customerName&&String(settings.receiptCustomerName)!=="false")write("Customer: "+sale.customerName,21);
    if(sale.customerPhone&&String(settings.receiptCustomerPhone)!=="false")write("Phone: "+sale.customerPhone,21);
    y+=8;rule();
    pair("ITEM / QTY × PRICE","TAXABLE",18,true,muted);
    for(const item of items){
      const a=gstLineAmounts(sale,item);
      reserve(lines(item.name,24,true).length*34+77);
      y+=8;write(item.name,24,true);
      pair(text(item.qty)+" "+text(item.unit)+" × "+amount(item.price),amount(a.taxable),22,false,muted);
      y+=6;
    }
    const totals=[["Subtotal",amount(sale.subtotal)]];
    if(Number(sale.discount))totals.push(["Discount",amount(sale.discount)]);
    for(const [label,value] of invoiceTaxRows(sale,items,settings.taxLabel||"Tax"))totals.push([label,amount(value)]);
    const footer=settings.receiptFooter?lines(settings.receiptFooter,20).length*30:0;
    const block=totals.length*33+145;
    reserve(block+Math.min(footer,Math.max(0,height-margin*2-block)));
    y+=8;rule();
    for(const row of totals)pair(...row);
    reserve(109);
    y+=6;rule();
    pair("Grand total",amount(sale.total),31,true);
    pair("Payment",text(sale.paymentMethod),21,false,muted);
    (sale.split?.parts||[]).forEach((p,i)=>pair("Share "+(i+1)+" · "+p.method,amount(p.cents/100),21,false,muted));
    y+=10;
    if(settings.receiptFooter)centered(settings.receiptFooter,20);
  // Trim the last thermal page without rescaling its text.
  const trimmed=document.createElement("canvas");
  trimmed.width=canvas.width;trimmed.height=Math.min(canvas.height,Math.ceil((y+margin)*scaleFactor));
  trimmed.getContext("2d").drawImage(canvas,0,0);
  pages[pages.length-1]=trimmed;
  }
  const ascii=v=>new TextEncoder().encode(v);
  const chunks=[], offsets=[0];let length=0;
  const add=v=>{const b=typeof v==="string"?ascii(v):v;chunks.push(b);length+=b.length;};
  const obj=(id,body)=>{offsets[id]=length;add(id+" 0 obj\n");add(body);add("\nendobj\n");};
  add("%PDF-1.4\n");
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
  obj(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  pages.forEach((page,i)=>{
    const p=3+i*3,img=p+1,stream=p+2,pw=gst?595:300,ph=page.height/(2*scaleFactor);
    obj(p,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Im0 "+img+" 0 R >> >> /Contents "+stream+" 0 R >>");
    const bytes=Uint8Array.from(atob(page.toDataURL("image/jpeg",0.97).split(",")[1]),c=>c.charCodeAt(0));
    offsets[img]=length;add(img+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+page.width+" /Height "+page.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+bytes.length+" >>\nstream\n");add(bytes);add("\nendstream\nendobj\n");
    const commands="q\n"+pw+" 0 0 "+ph+" 0 0 cm\n/Im0 Do\nQ\n";
    obj(stream,"<< /Length "+ascii(commands).length+" >>\nstream\n"+commands+"endstream");
  });
  const xref=length;add("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  add("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(chunks,{type:"application/pdf"});
}
