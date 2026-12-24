// Runs before the POS shell. Fail closed if isolated browser storage is unavailable.
(function () {
  'use strict';
  const allowed=['grocery','oil','cosmetics','clothing','drone','computer','wholesale','refurbished','restaurant'];
  const industry=new URLSearchParams(location.search).get('industry') || 'grocery';
  if (!allowed.includes(industry)) return;
  try {
    const nativeSession=window.sessionStorage, nativeLocal=window.localStorage;
    const key='marvels.showroom.session.'+industry;
    let id=nativeSession.getItem(key);
    if (!id || !/^[a-f0-9]{32}$/.test(id)) {
      id=Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join('');
      nativeSession.setItem(key,id);
    }
    const prefix='marvels.showroom.'+id+'.';
    function scoped(storage) {
      const keys=()=>Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>k && k.startsWith(prefix)).map(k=>k.slice(prefix.length));
      return {
        get length(){return keys().length;}, key:i=>keys()[i] ?? null,
        getItem:k=>storage.getItem(prefix+String(k)),
        setItem:(k,v)=>storage.setItem(prefix+String(k),String(v)),
        removeItem:k=>storage.removeItem(prefix+String(k)),
        clear:()=>keys().forEach(k=>storage.removeItem(prefix+k))
      };
    }
    Object.defineProperty(window,'localStorage',{value:scoped(nativeLocal),configurable:false});
    Object.defineProperty(window,'sessionStorage',{value:scoped(nativeSession),configurable:false});
    Object.defineProperty(window,'__MARVELS_SHOWROOM__',{value:Object.freeze({id,industry}),configurable:false});
    document.addEventListener('DOMContentLoaded',()=>{
      const bar=document.createElement('aside');
      bar.style.cssText='position:fixed;bottom:12px;right:12px;z-index:9999;background:#103e35;color:white;padding:9px 12px;border-radius:10px;box-shadow:0 3px 14px #0003;display:flex;gap:10px;align-items:center;font:13px system-ui';
      const label=document.createElement('span');label.textContent='Demo · '+industry;
      const all=document.createElement('a');all.href='../showcase.html';all.textContent='All demos';all.style.color='white';
      const workbook=document.createElement('button');workbook.type='button';workbook.textContent='Demo sheets';
      workbook.style.cssText='border:1px solid #86b2a3;border-radius:6px;background:transparent;color:white;padding:5px 8px;cursor:pointer';
      workbook.onclick=async()=>{try{const {backend}=await import('../js/data/backend.js');const {local}=await backend.exportData();const {downloadDemoSheets}=await import('../js/showroom-sheets.js');downloadDemoSheets(local,industry);}catch(e){label.textContent='Workbook export failed.';}};
      const reset=document.createElement('button');reset.type='button';reset.textContent='Reset demo';
      reset.style.cssText='border:1px solid #86b2a3;border-radius:6px;background:transparent;color:white;padding:5px 8px;cursor:pointer';
      reset.onclick=()=>{
        if(bar.querySelector('[data-confirm]'))return;
        const confirm=document.createElement('button');confirm.dataset.confirm='1';confirm.textContent='Confirm reset';
        const cancel=document.createElement('button');cancel.textContent='Cancel';
        cancel.onclick=()=>{confirm.remove();cancel.remove();};
        confirm.onclick=async()=>{confirm.disabled=true;try{const {idb}=await import('../js/data/idb.js');await idb.clear();window.localStorage.clear();window.sessionStorage.clear();location.replace(location.pathname+'?industry='+industry+'#/dashboard');location.reload();}catch(e){label.textContent='Reset failed. Try again.';confirm.disabled=false;}};
        bar.append(confirm,cancel);
      };
      bar.append(label,all,workbook,reset);document.body.append(bar);
    });
  } catch (_) { /* The module loader below displays the storage error. */ }
})();
