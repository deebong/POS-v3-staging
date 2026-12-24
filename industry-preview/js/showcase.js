const descriptions={
  restaurant:'Try table billing, reservations and the kitchen board with a sample menu.',
  oil:'Explore oils and by-products in a sample mill catalog.',
  grocery:'Try everyday grocery products and category-based billing.',
  cosmetics:'Browse skin care, makeup and hair care products.',
  clothing:'Explore size and colour variants in a retail catalog.',
  drone:'Browse drone parts, batteries and accessories.',
  computer:'Explore hardware billing, serialized devices and warranty tracking.',
  wholesale:'Explore computer accessories and wholesale catalog items.',
  refurbished:'Browse refurbished workstations, displays and memory.'
};
const grid=document.getElementById('demoGrid');
try {
  const [{showcaseMeta},{demos}]=await Promise.all([
    import('./showcase-meta.js?v=20261224b'),import('./demo-presets.js?v=20261224b')
  ]);
  demos.restaurant={name:'Restaurant',items:Array(20)};
  for(const [id,demo] of Object.entries(demos)){
    const meta=showcaseMeta[id];
    if(!meta) continue;
    const card=document.createElement('article');card.className='card';card.style.setProperty('--demo-accent',meta.accent);
    const art=document.createElement('div');art.className='art';art.style.setProperty('--demo-accent',meta.accent);art.setAttribute('aria-label',demo.name+' sample product');
    const photo=document.createElement('img');photo.src=meta.image;photo.alt='Sample product image for '+demo.name;photo.loading='lazy';photo.referrerPolicy='no-referrer';photo.onerror=()=>photo.remove();
    const count=document.createElement('span');count.className='product-count';count.textContent=meta.productCount+' demo products';art.append(photo,count);
    const title=document.createElement('h3');title.textContent=demo.name;
    const description=document.createElement('p');description.textContent=descriptions[id]||'Explore this sample store.';
    const link=document.createElement('a');link.href='./showroom/index.html?industry='+encodeURIComponent(id)+'#/dashboard';link.textContent='Open demo';link.setAttribute('aria-label','Open '+demo.name+' demo');
    const source=document.createElement('a');source.className='source-link';source.href=meta.sourceUrl;source.target='_blank';source.rel='noopener noreferrer';source.textContent='Product reference: '+meta.sourceName;
    card.append(art,title,description,source,link);grid.append(card);
  }
} catch(error) {
  const message=document.createElement('p');message.className='note';
  message.textContent=new URLSearchParams(location.search).has('debug')
    ? 'Demo selector error: '+String(error?.message||error)
    : 'Industry demos could not be loaded. Refresh this page to try again.';
  grid?.append(message);console.error('Industry demo selector failed to load.',error);
}
