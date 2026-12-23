import { tableServiceLabel } from "./data/table-service.js";
import { invoiceLines } from "./data/plugins.js";
// Native OOXML package, stored ZIP entries (no external service or library).
import { gstLineAmounts, invoiceTaxRows, invoiceDateTime, hsnSummary } from "./data/logic.js";
export const DOCX_MIME="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const encode=s=>new TextEncoder().encode(s);
const xml=v=>String(v??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const crc=b=>{let n=0xffffffff;for(const x of b){n^=x;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;};
function zip(entries){
 const parts=[],central=[];let offset=0,centralSize=0;
 const header=(n)=>{const b=new Uint8Array(n);return [b,new DataView(b.buffer)];};
 for(const [name,content] of Object.entries(entries)){
  const key=encode(name),data=typeof content==="string"?encode(content):content,sum=crc(data);
  const [h,v]=header(30);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,sum,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,key.length,true);
  const [c,w]=header(46);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,sum,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,key.length,true);w.setUint32(42,offset,true);
  parts.push(h,key,data);central.push(c,key);offset+=h.length+key.length+data.length;centralSize+=c.length+key.length;
 }
 const [end,v]=header(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,Object.keys(entries).length,true);v.setUint16(10,Object.keys(entries).length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:DOCX_MIME});
}
export function invoiceDocx(sale,items,settings,kind="receipt",logo=null){
  items=invoiceLines(sale,items);
 const gst=kind==="gst",theme=gst?settings.gstInvoiceTheme:"classic";
 const [accent,tint]=({classic:["111827","F3F4F6"],modern:["1D4ED8","DBEAFE"],minimal:["374151","FFFFFF"],emerald:["065F46","D1FAE5"]})[theme]||["111827","F3F4F6"];
 const amount=n=>(settings.currency||"₹")+Number(n||0).toFixed(2);
 const para=(value,{bold=false,size=20,color="111827",right=false}={})=>'<w:p><w:pPr><w:spacing w:after="80"/>'+(right?'<w:jc w:val="right"/>':'')+'</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/></w:rPr><w:t xml:space="preserve">'+xml(value)+'</w:t></w:r></w:p>';
 const widths=gst?[2900,800,1400,1500,900,1400,1500]:[5200,1300,2100,1800];
 const row=(values,heading=false)=>'<w:tr><w:trPr><w:cantSplit/>'+(heading?'<w:tblHeader/>':'')+'</w:trPr>'+values.map((v,i)=>'<w:tc><w:tcPr><w:tcW w:w="'+widths[i]+'" w:type="dxa"/>'+(heading?'<w:shd w:fill="'+tint+'"/>':'')+'</w:tcPr>'+para(v,{bold:heading,size:18,color:heading?accent:"111827",right:i>0})+'</w:tc>').join("")+'</w:tr>';
 const table='<w:tbl><w:tblPr><w:tblW w:w="10400" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders></w:tblPr><w:tblGrid>'+widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join("")+'</w:tblGrid>'+row(gst?["Item / HSN","Qty","Unit price","Taxable value","GST rate","GST amount","Total"]:["Item","Qty","Unit price","Amount"],true)+items.map(i=>{const a=gstLineAmounts(sale,i);return row(gst?[i.name+(i.hsn?" · HSN "+i.hsn:""),i.qty,amount(i.price),amount(a.taxable),i.taxRate+"%",amount(a.tax),amount(a.taxable+a.tax)]:[i.name,i.qty,amount(i.price),amount(i.lineSubtotal)]);}).join("")+'</w:tbl>';
 const hasLogo=!!(logo?.bytes?.length&&logo.width>0&&logo.height>0);
 const scale=hasLogo?Math.min(1905000/logo.width,950000/logo.height):0;
 const cx=Math.round((logo?.width||0)*scale),cy=Math.round((logo?.height||0)*scale);
 const drawing=hasLogo?'<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="1" name="Store logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>':'';
 const body=drawing+para(settings.storeName||"Store",{bold:true,size:36,color:accent})+
 [settings.brandTagline,settings.address,settings.phone,settings.taxId].filter(Boolean).map(v=>para(v)).join("")+
 para(gst?"TAX INVOICE / GST BILL":"Receipt",{bold:true,size:28,color:accent})+
 para("Invoice: "+sale.invoiceNo)+para("Date: "+invoiceDateTime(sale.createdAt,settings.invoiceTimezone))+
 para("Status: "+(sale.status||"completed"))+
 (tableServiceLabel(sale.note)?para("Table: "+tableServiceLabel(sale.note)):"")+
 (sale.customerName&&(gst||String(settings.receiptCustomerName)!=="false")?para("Customer: "+sale.customerName):"")+
 (gst&&sale.customerAddress?para(sale.customerAddress):"")+
 (sale.customerPhone&&(gst||String(settings.receiptCustomerPhone)!=="false")?para("Phone: "+sale.customerPhone):"")+
 table+para("Subtotal: "+amount(sale.subtotal),{right:true})+
 para("Discount: "+amount(sale.discount),{right:true})+
 (gst?para("Taxable value: "+amount(Number(sale.subtotal||0)-Number(sale.discount||0)),{right:true}):"")+
 invoiceTaxRows(sale,items,settings.taxLabel||"Tax").map(([label,value])=>para(label+": "+amount(value),{right:true})).join("")+
 para("Grand total: "+amount(sale.total),{right:true,bold:true,size:28,color:accent})+
 para("Payment: "+(sale.paymentMethod||""))+para("Amount paid: "+amount(sale.amountPaid))+
 (sale.split?.parts||[]).map((p,i)=>para("Share "+(i+1)+" · "+p.method+": "+amount(p.cents/100))).join("")+
 (Number(sale.changeDue)>0?para("Change: "+amount(sale.changeDue)):"")+
 (gst?para("HSN / GST tax summary",{bold:true,color:accent})+hsnSummary(items.map(item=>({sale,item}))).map(r=>para("HSN "+(r.hsn||"not recorded")+" · "+r.rate+"% · Taxable "+amount(r.taxable)+" · "+(r.supply==="intra"?"CGST "+amount(r.cgst)+" / SGST "+amount(r.sgst):r.supply==="inter"?"IGST "+amount(r.igst):"Unclassified tax "+amount(r.unclassified))+" · Total tax "+amount(r.tax),{size:18})).join(""):"")+
 para(settings.receiptFooter||"Thank you for your business.");
 return zip({
 ...(hasLogo?{"word/media/logo.jpg":logo.bytes,"word/_rels/document.xml.rels":'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.jpg"/></Relationships>'}:{}),
 "[Content_Types].xml":'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 "_rels/.rels":'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
 "word/document.xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>'
 });
}
