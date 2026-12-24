import { showroomIndustries } from './data/showroom-data.js';
import { demos } from './demo-presets.js';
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
demos.restaurant={name:'Restaurant',items:Array(12)};
for(const [id,demo] of Object.entries(demos)){
  if(!showroomIndustries.includes(id)) continue;
  const card=document.createElement('article');card.className='card';
  const art=document.createElement('div');art.className='art';art.setAttribute('aria-hidden','true');
  const code=document.createElement('span');code.textContent=demo.name.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase();
  const count=document.createElement('small');count.textContent='12 sample products';art.append(code,count);
  const title=document.createElement('h3');title.textContent=demo.name;
  const description=document.createElement('p');description.textContent=descriptions[id]||'Explore this sample store.';
  const link=document.createElement('a');link.href='./showroom/index.html?industry='+encodeURIComponent(id)+'#/dashboard';link.textContent='Open demo';link.setAttribute('aria-label','Open '+demo.name+' demo');
  card.append(art,title,description,link);grid.append(card);
}
