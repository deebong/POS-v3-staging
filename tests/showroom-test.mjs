import assert from "node:assert/strict";
import {buildIndustryShowroom,showroomIndustries} from "../js/data/showroom-data.js";
import {showroomRestaurant} from "../js/data/showroom-restaurant.js";
import {demoWorkbook} from "../js/showroom-sheets.js";
import {calcTotals} from "../js/data/logic.js";
for(const industry of showroomIndustries) {
  const db=buildIndustryShowroom(industry);
  assert.equal(db.products.length,12);
  assert(db.sales.length>200 && db.saleItems.length>200 && db.customers.length===4);
  const ids=new Set(db.products.map(p=>p.id));
  assert(db.saleItems.every(l=>ids.has(l.productId)));
  const xml=demoWorkbook(db);
  for(const table of ["Products","Sales","SaleItems","Customers"]) assert(xml.includes('ss:Name="'+table+'"'));
  assert(!xml.includes("pinHash"));
}
const db=buildIndustryShowroom("restaurant");
const order=showroomRestaurant(db,{operation:"list"}).orders[0];
const lines=order.lines.map(({productId,qty})=>({productId,qty}));
const base={id:order.id,version:order.version,table:order.table,operationId:crypto.randomUUID()};
const stock=db.products.map(p=>p.stock);
const quote=showroomRestaurant(db,{...base,operation:"quoteDraft",lines});
assert.deepEqual(db.products.map(p=>p.stock),stock);
const paid=showroomRestaurant(db,{...base,operation:"settleDraft",lines,expectedTotal:quote.total,paymentMethod:"cash",amountPaid:quote.total});
assert(paid.invoiceNo && paid.kitchenQueued);
const ticket=showroomRestaurant(db,{operation:"kitchen.list"}).tickets[0];
showroomRestaurant(db,{operation:"kitchen.update",id:ticket.orderId,ticketId:ticket.id,revision:0,status:"preparing",operationId:crypto.randomUUID()});
assert.equal(showroomRestaurant(db,{operation:"kitchen.list"}).tickets[0].status,"preparing");
console.log("Industry seeds, workbook and isolated restaurant workflow passed.");
