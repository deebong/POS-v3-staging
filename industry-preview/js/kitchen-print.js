import { esc, fmtDateTime, openModal, icon } from "./ui.js";
import { state } from "./store.js";

// Shared preview for tickets sent from billing and the kitchen board.
export function openKitchenPrint(ticket, table, number="") {
  const changes=Array.isArray(ticket.changes)?ticket.changes:[];
  const paper=`<article class="kitchen-print-paper">
    <header><div class="kitchen-print-brand">${esc(state.settings.storeName || "Marvels POS")}</div>
      <h2>KITCHEN TICKET</h2><div class="kitchen-print-table">${esc(table || ticket.table || "Table")}</div>
      <p>${esc(fmtDateTime(ticket.at))}</p>${number?`<p>Ticket ${esc(String(number))}</p>`:""}</header>
    <div class="kitchen-print-label"><span>QTY</span><span>ITEM</span></div>
    <ul>${changes.map(l=>`<li><b>${l.qty<0?"−":""}${esc(String(Math.abs(Number(l.qty))))}</b>
      <span>${l.qty<0?"<strong>CANCEL · </strong>":""}${esc(l.name)}</span></li>`).join("")}</ul>
    <footer>Kitchen copy · No payment details</footer>
  </article>`;
  const modal=openModal({title:"Kitchen ticket preview",sub:table || ticket.table || "",size:"sm",body:paper,
    footer:`<button class="btn btn-outline" data-print-close>Close</button><button class="btn btn-primary" data-print>${icon("printer")} Print ticket</button>`});
  modal.$("[data-print-close]").onclick=()=>modal.close();
  modal.$("[data-print]").onclick=()=>{
    document.getElementById("restaurantPrint")?.remove();
    const section=document.createElement("section");section.id="restaurantPrint";section.innerHTML=paper;
    document.body.append(section);
    window.addEventListener("afterprint",()=>section.remove(),{once:true});
    window.print();
  };
}
