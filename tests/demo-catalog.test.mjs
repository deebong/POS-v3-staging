import assert from "node:assert/strict";
import { DEMO_CATALOGS, demoProducts } from "../js/data/demo-catalog.js";
import { archiveDemoProducts, importProducts, saveProduct } from "../js/data/engine.js";
assert.equal(Object.keys(DEMO_CATALOGS).length,9);
for(const [industry,rows] of Object.entries(DEMO_CATALOGS)) {
  assert.equal(rows.length,120,industry);
  assert.equal(new Set(rows.map(r=>r[3])).size,120,industry);
  const products=demoProducts(industry);
  assert.equal(new Set(products.map(p=>p.sku)).size,120);
  assert.ok(products.every(p=>p.stock===0 && p.imageUrl.startsWith("https://") && p.demoSource==="catalog-v1:"+industry));
}
assert.ok(DEMO_CATALOGS.grocery.every(r=>!r[1].startsWith("Shastha · ")));
const db={products:[],stockMovements:[]};
const imported=importProducts(db,{products:demoProducts("grocery").slice(0,2)});
assert.equal(imported.products.length,2);
assert.equal(importProducts(db,{products:demoProducts("grocery").slice(0,2)}).skipped,2);
const p=imported.products[0];
saveProduct(db,{product:{...p,name:"Edited sample",demoSource:""}});
assert.equal(p.demoSource,"catalog-v1:grocery");
const real=saveProduct(db,{product:{name:"Real product",sku:"REAL-1",price:10,cost:5,stock:0}}).product;
assert.throws(()=>archiveDemoProducts(db,{skus:[p.sku,real.sku]}));
assert.equal(p.isActive,true);
archiveDemoProducts(db,{skus:[p.sku]});
assert.equal(p.isActive,false);
assert.equal(real.isActive,true);
console.log("Starter catalog checks passed");
