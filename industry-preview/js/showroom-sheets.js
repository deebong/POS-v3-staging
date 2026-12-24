// Offline, multi-sheet SpreadsheetML export. Never includes staff or credentials.
const escapeXml = value => String(value ?? '').replace(/[<>&"']/g, c => ({
  '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&apos;'
}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');

export function demoWorkbook(db) {
  const tables = [
    ['Products', db.products, ['sku','name','category','unit','price','cost','stock','taxRate']],
    ['Sales', db.sales, ['id','invoiceNo','createdAt','subtotal','discount','tax','total','paymentMethod']],
    ['SaleItems', db.saleItems, ['saleId','productId','sku','name','qty','price','lineSubtotal','lineTax']],
    ['Customers', db.customers, ['id','name','email','phone']]
  ];
  const sheets=tables.map(([name,rows,fields])=>{
    const cell=v=>'<Cell><Data ss:Type="'+(typeof v==='number' && Number.isFinite(v)?'Number':'String')+'">'+escapeXml(v)+'</Data></Cell>';
    const row=values=>'<Row>'+values.map(cell).join('')+'</Row>';
    return '<Worksheet ss:Name="'+name+'"><Table>'+row(fields)+(rows||[]).map(r=>row(fields.map(f=>r[f]))).join('')+'</Table></Worksheet>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>'+
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+sheets+'</Workbook>';
}
export function downloadDemoSheets(db, industry) {
  const tables=[
    ['Products',db.products,['sku','name','category','unit','price','cost','stock','taxRate']],
    ['Sales',db.sales,['id','invoiceNo','createdAt','subtotal','discount','tax','total','paymentMethod']],
    ['SaleItems',db.saleItems,['saleId','productId','sku','name','qty','price','lineSubtotal','lineTax']],
    ['Customers',db.customers,['id','name','email','phone']]
  ];
  function save(content,type,name) {
    const url=URL.createObjectURL(new Blob([content],{type})), a=document.createElement('a');
    a.href=url;a.download='marvels-'+industry+'-'+name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const dialog=document.createElement('dialog');
  dialog.style.cssText='border:1px solid #b8cec4;border-radius:14px;padding:22px;max-width:90vw;color:#18332e;font:15px system-ui';
  const title=document.createElement('h3');title.textContent='Demo sheets';dialog.append(title);
  const note=document.createElement('p');note.textContent='Download a CSV to import into Google Sheets, or export the complete Excel-compatible workbook.';dialog.append(note);
  const button=(label,action)=>{
    const b=document.createElement('button');b.type='button';b.textContent=label;
    b.style.cssText='margin:4px;padding:8px 12px;border:1px solid #b8cec4;border-radius:8px;background:white;cursor:pointer';
    b.onclick=action;dialog.append(b);
  };
  const csvCell=v=>{
    let s=String(v??'');
    if(typeof v!=='number' && /^[\s]*[=+@-]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  for(const [name,rows,fields] of tables) button(name+' CSV',()=>{
    const csv=[fields,...rows.map(r=>fields.map(f=>r[f]))].map(r=>r.map(csvCell).join(',')).join('\r\n');
    save('\ufeff'+csv,'text/csv;charset=utf-8',name+'.csv');
  });
  button('Workbook',()=>save(demoWorkbook(db),'application/vnd.ms-excel;charset=utf-8','sheets.xml'));
  button('Close',()=>dialog.close());
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
}
