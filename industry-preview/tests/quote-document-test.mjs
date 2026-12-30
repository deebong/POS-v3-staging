import assert from "node:assert/strict";
import { quoteDocument } from "../js/quote-document.js";
const q={id:"QT-123",storeName:"A <Store>",customerName:'<img src=x>',currency:"INR",
  createdAt:"2026-12-30T12:00:00Z",expiresAt:"2027-01-15T12:00:00Z",
  storeDetails:{address:"Market Road",taxId:"33TEST"},items:[{name:"Oil & rice",sku:"A<1",qty:2,price:100}],
  totals:{subtotal:200,discount:0,tax:10,total:210,lines:[{lineSubtotal:200}]}};
const html=quoteDocument(q);
for(const part of ["PRICE QUOTATION","QT-123","Market Road","GSTIN: 33TEST","Oil &amp; rice","Estimated total","210"]) assert.ok(html.includes(part),part);
assert.ok(html.includes("A &lt;Store&gt;"));
assert.ok(!html.includes("<img src=x>"));
assert.ok(!html.includes("Tax invoice"));
assert.ok(quoteDocument({...q,storeDetails:{},createdAt:null}).includes("Valid until"));
console.log("Quotation document formatting and escaping passed.");
