function splitPlan_(total, lines, spec) {
  const cents = Math.round((Number(total) + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 100000000000) throw Error("Invalid bill total for splitting.");
  if (!spec || !["equal","items","custom"].includes(spec.mode) || !Array.isArray(spec.parts) ||
      spec.parts.length < 2 || spec.parts.length > 10) throw Error("Choose 2 to 10 shares.");
  const parts = spec.parts.map(p => {
    if (!p || !["cash","card","upi"].includes(p.method)) throw Error("Choose a payment method for every share.");
    return {method:p.method,cents:0};
  });
  if (spec.mode === "equal") {
    const base = Math.floor(cents / parts.length), extra = cents % parts.length;
    parts.forEach((p,i) => {p.cents=base+(i<extra?1:0);});
  } else if (spec.mode === "custom") {
    parts.forEach((p,i) => {
      const n=spec.parts[i].cents;
      if (!Number.isSafeInteger(n) || n < 1) throw Error("Enter a valid amount for every share.");
      p.cents=n;
    });
  } else {
    if (!Array.isArray(lines) || !lines.length) throw Error("Missing order items.");
    const byId=new Map();
    lines.forEach(l => {
      const id=Number(l.productId), qty=Number(l.qty), price=Number(l.price), tax=Number(l.taxRate)||0;
      if (!Number.isSafeInteger(id) || id<1 || byId.has(id) || !Number.isInteger(qty) || qty<1 ||
          !Number.isFinite(price) || price<0 || !Number.isFinite(tax) || tax<0 || tax>100)
        throw Error("Invalid order item.");
      byId.set(id,{qty,used:0,weight:price*(1+tax/100)});
    });
    const weights=parts.map((p,i) => {
      const raw=spec.parts[i].items;
      if (!Array.isArray(raw) || raw.length>40) throw Error("Assign items to each share.");
      const seen=new Set(); let weight=0;
      p.items=raw.map(item => {
        const id=Number(item.productId), qty=Number(item.qty), l=byId.get(id);
        if (!l || seen.has(id) || !Number.isInteger(qty) || qty<1) throw Error("Invalid item allocation.");
        seen.add(id); l.used+=qty;
        if (l.used>l.qty) throw Error("An item was assigned more than once.");
        weight+=l.weight*qty;
        return {productId:id,qty};
      });
      return weight;
    });
    if ([...byId.values()].some(l=>l.used!==l.qty)) throw Error("Assign every item quantity exactly once.");
    const sum=weights.reduce((a,b)=>a+b,0);
    if (!(sum>0)) throw Error("Cannot split a zero-value order by item.");
    const raw=weights.map(w=>cents*w/sum);
    parts.forEach((p,i)=>{p.cents=Math.floor(raw[i]);});
    let left=cents-parts.reduce((a,p)=>a+p.cents,0);
    const rank=raw.map((v,i)=>({i,frac:v-Math.floor(v)})).sort((a,b)=>b.frac-a.frac||a.i-b.i);
    for (let j=0;j<left;j++) parts[rank[j].i].cents++;
  }
  if (parts.some(p=>p.cents<1) || parts.reduce((a,p)=>a+p.cents,0)!==cents)
    throw Error("Shares must be positive and add up to the bill total.");
  return {mode:spec.mode,parts};
}

function splitStored_(raw,total) {
  try {
    const s=typeof raw==="string"?JSON.parse(raw):raw;
    const cents=Math.round((Number(total)+Number.EPSILON)*100);
    if (!s || !["equal","items","custom"].includes(s.mode) || !Array.isArray(s.parts) ||
        s.parts.length<2 || s.parts.length>10 || !Number.isSafeInteger(cents) || cents<1) return null;
    let sum=0;
    const parts=s.parts.map(p=>{
      if (!p || !["cash","card","upi"].includes(p.method) || !Number.isSafeInteger(p.cents) || p.cents<1) throw Error();
      sum+=p.cents;
      const out={method:p.method,cents:p.cents};
      if (s.mode==="items") {
        if (!Array.isArray(p.items) || p.items.length>40) throw Error();
        out.items=p.items.map(i=>{
          if (!Number.isSafeInteger(i.productId) || i.productId<1 || !Number.isInteger(i.qty) || i.qty<1 || i.qty>99) throw Error();
          return {productId:i.productId,qty:i.qty};
        });
      }
      return out;
    });
    return sum===cents?{mode:s.mode,parts}:null;
  } catch (_) {return null;}
}

function splitCheckoutPlan_(total,lines,spec) {
  const split=splitPlan_(total,lines,spec);
  const expected=spec.expectedCents;
  if(!Array.isArray(expected) || expected.length!==split.parts.length ||
     split.parts.some((p,i)=>p.cents!==expected[i]))
    throw Error("Split amounts changed. Review the shares before recording payment.");
  return split;
}

export { splitPlan_ as splitPlan, splitStored_ as splitStored };
export function tenderAmount(sale,method) {
  if(sale.paymentMethod!== "split") return sale.paymentMethod===method ? Number(sale.total)||0 : 0;
  const split=splitStored_(sale.split,sale.total);
  return split ? split.parts.filter(p=>p.method===method).reduce((n,p)=>n+p.cents,0)/100 : 0;
}


export function normalizePaymentMethod(method) {
  return ["cash","card","upi","split"].includes(method) ? method : "cash";
}
