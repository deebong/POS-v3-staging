import { state } from "./store.js";
import { industryRows, safeCsvCell } from "./data/industry-reports.js";
import { esc, money, downloadFile } from "./ui.js";

let kind="tables", category="";
export function mountIndustryReport(host, sales, range) {
  if(!host)return;
  const categories=[...new Set(state.all.map(p=>p.category).filter(Boolean))].sort();
  if(!categories.includes(category))category=categories.includes("Clothing")?"Clothing":categories[0]||"";
  function draw(){
    const rows=industryRows(kind,sales,state.items,state.all,category);
    const table=kind==="tables";
    host.innerHTML='<div class="card-head"><div><h3>Industry insights</h3><div class="sub">Completed sales in the selected report period</div></div>'+
      '<button type="button" class="btn btn-outline btn-sm" data-industry-export>Export CSV</button></div><div class="card-body">'+
      '<div class="form-grid"><label class="field">Report<select class="select" data-report-kind>'+
      [["tables","Restaurant · Tables"],["variants","Retail · Category / SKU"],["devices","Computers · Serial sales"]].map(([v,t])=>'<option value="'+v+'" '+(kind===v?"selected":"")+'>'+t+'</option>').join("")+
      '</select></label>'+(kind==="variants"?'<label class="field">Current product category<select class="select" data-report-category>'+
      categories.map(c=>'<option '+(c===category?"selected":"")+'>'+esc(c)+'</option>').join("")+'</select></label>':"")+'</div>'+
      '<p class="hint">'+(table?"Table totals include tax and delivery where applicable.":kind==="variants"?"Category uses the current product catalog. Values are line subtotals before discounts and tax.":"Serials and values come from original sale items. Values exclude discounts and tax.")+
      ' Returns are not deducted. The report uses the sales currently loaded on this device.</p>'+
      (rows.length?'<div style="overflow:auto"><table class="table"><thead><tr><th>'+(table?"Table":"Item")+'</th><th>Invoices</th><th>'+(table?"Visits":"Quantity")+'</th><th>Value</th></tr></thead><tbody>'+
      rows.slice(0,200).map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+r.invoices+'</td><td>'+r.quantity+'</td><td>'+esc(money(r.value))+'</td></tr>').join("")+
      '</tbody></table></div>'+(rows.length>200?'<p class="hint">Showing 200 rows. Export includes all rows.</p>':""):'<div class="empty"><p>No matching completed sales.</p></div>')+'</div>';
    host.querySelector("[data-report-kind]").onchange=e=>{kind=e.target.value;draw();};
    const select=host.querySelector("[data-report-category]");
    if(select)select.onchange=e=>{category=e.target.value;draw();};
    host.querySelector("[data-industry-export]").onclick=()=>{
      const data=[["Report",kind],["From",range.from],["To",range.to],["Category",kind==="variants"?category:""],["Item","Invoices","Quantity","Value"],
        ...rows.map(r=>[r.label,r.invoices,r.quantity,r.value])];
      downloadFile("industry-"+kind+"-"+range.from+"-"+range.to+".csv","\uFEFF"+data.map(r=>r.map(safeCsvCell).join(",")).join("\r\n"),"text/csv;charset=utf-8");
    };
  }
  draw();
}
