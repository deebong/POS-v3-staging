// Runs before the POS shell. Fail closed if isolated browser storage is unavailable.
(function () {
  'use strict';
  const labels={grocery:'Grocery',oil:'Oil mill',cosmetics:'Cosmetics',clothing:'Clothing',drone:'Drone shop',computer:'PC hardware',wholesale:'PC wholesale',refurbished:'Refurbished IT',restaurant:'Restaurant'};
  const sourceUrls={grocery:'https://blinkit.com/prn/desi-tomato-by-deep-rooted-tamatar/prid/559186',oil:'https://urbanmills.in/products/groundnut-oil',cosmetics:'https://www.nykaa.com/nykaa-so-creme-creamy-matte-lipstick-day-dreaming/p/683155',clothing:'https://www2.hm.com/en_in/productpage.0544054003.html',drone:'https://robu.in/product-category/drone-parts/',computer:'https://mdcomputers.in',wholesale:'https://bestor.in/products/6-in-1-pc-accessories-combo',refurbished:'https://www.serverbasket.com/',restaurant:'https://www.district.in/dining/coimbatore/restaurants'};
  const allowed=Object.keys(labels);
  const industry=new URLSearchParams(location.search).get('industry') || 'grocery';
  if (!allowed.includes(industry)) return;
  try {
    const nativeSession=window.sessionStorage, nativeLocal=window.localStorage;
    const key='marvels.showroom.session.v22.'+industry;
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
      const host=document.querySelector('.topbar');
      if(!host)return;
      const toolbar=document.createElement('div');toolbar.className='showroom-toolbar';toolbar.setAttribute('aria-label','Industry demo controls');
      const label=document.createElement('span');label.className='showroom-label';label.textContent='Demo · '+labels[industry];
      const all=document.createElement('a');all.className='btn btn-outline all-demos';all.href='./industry-preview/showcase.html';all.textContent='All demos';
      const source=document.createElement('a');source.className='showroom-source';source.href=sourceUrls[industry];source.target='_blank';source.rel='noopener noreferrer';source.textContent='Reference site';source.title='Open the public industry product reference';
      const workbook=document.createElement('button');workbook.type='button';workbook.className='btn btn-outline demo-workbook';workbook.textContent='Demo sheets';workbook.setAttribute('aria-label','Download demo sheets');
      workbook.onclick=async()=>{try{const {backend}=await import('../js/data/backend.js');const {local}=await backend.exportData();const {downloadDemoSheets}=await import('../js/showroom-sheets.js');downloadDemoSheets(local,industry);}catch(e){label.textContent='Demo export failed';}};
      const reset=document.createElement('button');reset.type='button';reset.className='btn btn-outline demo-reset';reset.textContent='Reset demo';reset.title='Restore this industry demo on this browser. Live stores and Google Sheets are not changed.';reset.setAttribute('aria-label','Reset this industry demo');
      reset.onclick=()=>{
        if(toolbar.querySelector('[data-confirm]'))return;
        const note=document.createElement('span');note.className='showroom-reset-note';note.textContent='This clears saved changes in this demo and reloads its sample catalog. Live store data is not touched.';
        const confirm=document.createElement('button');confirm.type='button';confirm.dataset.confirm='1';confirm.className='btn btn-soft';confirm.textContent='Reset this demo';
        const cancel=document.createElement('button');cancel.type='button';cancel.className='btn btn-outline';cancel.textContent='Cancel';
        cancel.onclick=()=>{note.remove();confirm.remove();cancel.remove();};
        confirm.onclick=async()=>{confirm.disabled=true;try{const {idb}=await import('../js/data/idb.js');await idb.clear();window.localStorage.clear();window.sessionStorage.clear();nativeSession.removeItem(key);location.assign(location.pathname+'?industry='+encodeURIComponent(industry)+'#/dashboard');}catch(e){note.textContent='Reset failed. Your demo data was not cleared.';confirm.disabled=false;}};
        toolbar.append(note,confirm,cancel);
      };
      toolbar.append(label,source,all,workbook,reset);
      const sync=host.querySelector('#syncPill');
      if(sync)host.insertBefore(toolbar,sync);else host.append(toolbar);
    });
  } catch (_) { /* The module loader below displays the storage error. */ }
})();
