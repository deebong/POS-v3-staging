import { demoIdentity } from "./demo-identities.js";
import { buildDemoDb } from './sample.js';
import { cosmeticsCatalog } from './cosmetics-catalog.js';
import { clothingCatalog } from './clothing-catalog.js';
import { computerCatalog } from './computer-catalog.js';
import { wholesaleCatalog } from './wholesale-catalog.js';
import { restaurantCatalog } from './restaurant-catalog.js';
import { oilCatalog } from './oil-catalog.js';
import { droneCatalog } from './drone-catalog.js';
import { groceryCatalog } from './grocery-catalog.js';
import { refurbishedCatalog } from './refurbished-catalog.js';
import { saveCustomer } from './engine.js';
import { seedShowroomRestaurant } from './showroom-restaurant.js';
import { clientShowrooms } from './client-showrooms.js';

// Reference imagery is loaded from the named public product pages. Demo stock,
// history and selling prices remain fictional and are never a live store feed.
const img = {
  tomato: 'https://cdn.grofers.com/da/cms-assets/cms/product/90177780-dee7-435e-ba10-9f7ca73d2155.jpg',
  idli: 'https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy%2Cf_auto%2Cq_auto%2Cw_300%2Ch_300%2Cc_fit/FOOD_CATALOG/IMAGES/CMS/2026/2/27/455af2c9-90fd-4abb-ab00-4a7db96c1c04_90758f56-f145-4f3d-8644-d6558a2c385b.jpg',
  dosa: 'https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy%2Cf_auto%2Cq_auto%2Cw_400/udjlu2jjcsspexmjxceg',
  cosmetic: 'https://images-static.nykaa.com/media/catalog/product/7/b/7b8686c8904245710965_1.jpg',
  skincare: 'https://thedeconstruct.in/cdn/shop/files/trio-vit_cgs.webp?v=1772001010',
  shirt: 'https://image.hm.com/assets/hm/f2/98/f29884c8477173ec86d32f81aac3c8a5ee14e0b5_xxl-1.jpg?imwidth=800',
  casualShirt: 'https://image.hm.com/assets/hm/7c/10/7c100d6debc491798addc9a3a50957bdc2fcfb72d2.jpg?imwidth=800',
  drone: 'https://cdn11.bigcommerce.com/s-yo2n39m6g3/images/stencil/1280x1280/products/1896/3856/65575__49509.1583851563.jpg?c=2',
  groceryMix: 'https://cdn.grofers.com/da/cms-assets/cms/product/a2560375-d072-4eb0-b78f-d5dadc716588.jpg',
  oilCoconut: 'https://urbanmills.in/cdn/shop/files/IMG-20240924-WA0035.jpg?v=1728643553',
  clothingAlt: 'https://image.hm.com/assets/hm/f6/74/f674008ee150a6d8c439752a7e77907ae2e6d797.jpg?imwidth=800',
  wholesaleAlt: 'https://bestor.in/cdn/shop/files/Artboard4_10.png?v=1720010497&width=1000',
  restaurantMenu: 'https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy%2Cf_auto%2Cq_auto%2Cw_400/udjlu2jjcsspexmjxceg',
  groceryDisplay: 'https://www.indoworldexporthouse.com/assets/editpackages-CMkYmLGZ.webp',
  oilTrio: 'https://harappafarms.com/cdn/shop/files/harappa_oil_product_photos_1.png?v=1666249866&width=1500',
  oilLocal: 'https://cdn.shopify.com/s/files/1/0800/8223/9717/files/About-us-home-image.png?v=1778585217',
  beautyRange: 'https://earthrhythm.com/cdn/shop/files/2nd-image_1.png?v=1688355450',
  beautyKit: 'https://instamart-media-assets.swiggy.com/swiggy/image/upload/fl_lossy%2Cf_auto%2Cq_auto/NI_CATALOG/IMAGES/CIW/2025/8/8/5cd75470-31e6-44fe-92e3-ab561271b0f6_714471_2.png',
  denimLook: 'https://levi.in/cdn/shop/files/248690155_01_Styleshot.jpg?v=1752583408&width=1034',
  checkShirt: 'https://www.jackjones.in/cdn/shop/files/248495501_g0.jpg?v=1745450722&width=1200',
  droneKit: 'https://www.gforce-hobby.jp/images/products/G0250-4.jpg',
  droneBundle: 'https://www.uavmarketplace.in/FPV-category-new-image.png',
  computerSet: 'https://njcomputerstt.com/cdn/shop/collections/360x360-pc-parts.png?v=1776197376',
  computerComponents: 'https://www.elettromania.com/assets/uploads/gallery_20260503_082310_502955bf.jpeg',
  serverLineup: 'https://www.serverbasket.com/wp-content/uploads/2016/12/UsedRefurbished-Servers-in-Hyderabad.png',
  workstation: 'https://serverdukan.com/cdn/shop/files/hp-z640.jpg?v=1768238090&width=1066',
  serverTower: 'https://cdn.awsli.com.br/800x800/2442/2442935/produto/172807390/e418840f4c.jpg',
  restaurantMeal: 'https://b.zmtcdn.com/data/pictures/chains/7/21893917/1746441043725a19ae-1ca5-4e8e-bafe-902f353e5f8d.jpg?crop=750%3A500%3B%2A%2C%2A&fit=around%7C750%3A500',
  restaurantDosa: 'https://b.zmtcdn.com/data/pictures/chains/2/3000002/e26d3e0722a73c439d8201935a40f65d.jpg',
  restaurantBiriyani: 'https://dineout-media-assets.swiggy.com/swiggy/image/upload/fl_lossy%2Cf_auto%2Cq_auto%2Cw_600%2Ch_468/DINEOUT_ALL_RESTAURANTS/IMAGES/RESTAURANT_IMAGE_SERVICE/2024/11/26/905002e9-3c1e-487e-9ee4-dafeb1008006_image1507ec3f49dd054c368fc285ead800a4c8.JPG',
  gpu: 'https://mdcomputers.in/image/catalog/2026/feb/19-02-26/rtx-5060-shadow-2x-oc.webp',
  oil: 'https://urbanmills.in/cdn/shop/files/Image_Front.jpg?v=1739862322&width=600',
  peripherals: 'https://bestor.in/cdn/shop/files/Artboard1_9.png?v=1720258035',
  server: 'https://www.serverbasket.net/eg/wp-content/uploads/2023/08/Dell-PowerEdge-R810-Server.jpg'
};
const source = {
  grocery: { name:'Shastha', url:'https://shasthaonline.com' },
  oil: { name:'Open Food Facts', url:'https://world.openfoodfacts.org' },
  cosmetics: { name:'Deconstruct / Earth Rhythm', url:'https://thedeconstruct.in' },
  clothing: { name:'Levi’s / Jack & Jones', url:'https://levi.in' },
  drone: { name:'Pyrodrone', url:'https://pyrodrone.com' },
  computer: { name:'EliteHubs', url:'https://elitehubs.com' },
  wholesale: { name:'Bestor / Portronics', url:'https://bestor.in' },
  refurbished: { name:'KahnServers / ServerDukan', url:'https://kahnservers.co.uk' },
  restaurant: { name:'TheMealDB', url:'https://www.themealdb.com' }
};
const palettes = {
  grocery:'#16835d', oil:'#a66b16', cosmetics:'#ad477a', clothing:'#8059a5', drone:'#2764c5',
  computer:'#3659b8', wholesale:'#147b89', refurbished:'#42566d', restaurant:'#c35c3d'
};

// Row shape is [category, name, illustrativePrice, optionalProductImage].
const catalogues = {
  grocery: {name:'Grocery store', rows:[
    ['Produce','Desi tomatoes · 500 g',40,img.tomato],['Produce','Bananas · 6 pcs',48],['Produce','Onions · 1 kg',38],['Produce','Potatoes · 1 kg',42],['Produce','Green chilli · 100 g',18],['Produce','Coriander bunch',15],['Produce','Carrots · 500 g',36],['Produce','Lemon · 4 pcs',24],
    ['Dairy','Milk · 1 L',62],['Dairy','Curd · 400 g',45],['Dairy','Butter · 100 g',58],['Dairy','Paneer · 200 g',92],['Dairy','Eggs · 6 pcs',48],
    ['Staples','Basmati rice · 1 kg',112],['Staples','Toor dal · 1 kg',148],['Staples','Idli rice · 1 kg',72],['Staples','Wheat flour · 1 kg',54],['Staples','Sunflower oil · 1 L',148],
    ['Snacks','Peanut mix · 200 g',60],['Snacks','Potato chips · 50 g',20],['Snacks','Murukku · 150 g',55],['Beverages','Filter coffee · 200 g',265],['Beverages','Tea · 250 g',135],['Household','Dishwash · 500 ml',99],['Bakery','Brown bread',50]]},
  oil: {name:'Oil mill', rows:[
    ['Cold pressed','Groundnut oil · 1 L',245,img.oil],['Cold pressed','Sesame oil · 1 L',390],['Cold pressed','Coconut oil · 1 L',330,img.oilCoconut],['Cold pressed','Castor oil · 500 ml',245],['Cold pressed','Mustard oil · 1 L',280],
    ['Bulk oil','Groundnut oil · 5 L',1160],['Bulk oil','Sesame oil · 5 L',1850],['Bulk oil','Coconut oil · 5 L',1570],['Bulk oil','Groundnut oil · 15 L tin',3320],
    ['Seeds','Groundnut kernels · 5 kg',650],['Seeds','Sesame seeds · 1 kg',210],['Seeds','Copra · 5 kg',1120],['Seeds','Groundnut kernels · 25 kg',3125],
    ['By-products','Groundnut cake · 5 kg',320],['By-products','Coconut cake · 5 kg',260],['By-products','Sesame cake · 5 kg',375],['Packaged','Coconut oil · 500 ml',175],['Packaged','Sesame oil · 500 ml',205],['Packaged','Groundnut oil · 500 ml',135],['Packaged','Oil sample bottle · 200 ml',75]]},
  cosmetics: {name:'Cosmetics store', rows:[
    ['Makeup','Nykaa So Creme matte lipstick · Day Dreaming',425,img.cosmetic],['Skin care','Deconstruct brightening shield trio',799,img.skincare],['Skin care','Gentle cleanser · 100 ml',349],['Skin care','Sunscreen SPF 50 · 50 g',599],['Skin care','Moisturiser · 100 ml',449],['Skin care','Vitamin C serum · 30 ml',599],['Skin care','Micellar water · 100 ml',249],
    ['Makeup','Compact powder',390],['Makeup','Eyeliner',220],['Makeup','Mascara',399],['Makeup','Lip balm · SPF 30',199],['Makeup','Liquid concealer',499],['Hair care','Hair serum · 50 ml',299],['Hair care','Shampoo · 200 ml',260],['Hair care','Conditioner · 180 ml',280],['Hair care','Hair mask · 200 g',449],['Fragrance','Body mist · 150 ml',499],['Fragrance','Travel perfume · 20 ml',699],['Tools','Makeup brush set',550],['Tools','Beauty blender',199]]},
  clothing: {name:'Clothing retail', rows:[
    ['Shirts','Oxford shirt · Regular fit · Pink',1199,img.shirt],['Shirts','Relaxed cotton shirt · Light blue',1999,img.casualShirt],['Shirts','Oxford shirt · Regular fit · Blue',1799],['Shirts','Jack & Jones checked shirt · style 248495501',899,img.checkShirt],['T-shirts','Cotton tee · M / Black',399],['T-shirts','Cotton tee · L / Navy',399],['T-shirts','Cotton tee · S / White',399],['T-shirts','Graphic tee · XL / Green',499],['Denim','Levi’s denim jeans · style 248690155 · size 32',1299,img.denimLook],['Denim','Denim jeans · 34',1299],['Denim','Straight jeans · 30',1399],['Knitwear','Hoodie · M',1199],['Knitwear','Sweater · L',1099],['Trousers','Chinos · 32 / Stone',999],['Trousers','Joggers · L / Grey',899],['Accessories','Canvas belt',349],['Accessories','Cotton cap',299],['Accessories','Socks · 3 pair',249],['Accessories','Everyday tote',399],['Outerwear','Lightweight jacket · L',1799]]},
  drone: {name:'Drone accessories', rows:[
    ['Frames','Simplifly carbon-fibre drone frame',3059,img.drone],['Frames','S500 quadcopter frame kit',1999],['Frames','S550 hexacopter frame',4229],['Parts','S500 replacement arm · 233 mm',249],['Parts','Landing gear set',950],['Parts','Propeller set · 10 inch',790],['Parts','Brushless motor · 2212',1450],['Parts','ESC · 30 A',1190],['Parts','Camera mount',490],['Power','Flight battery · 5200 mAh',6490],['Power','Battery charger · balance port',2490],['Power','LiPo battery bag',690],['Power','Power distribution board',850],['Accessories','Carrying case',2190],['Accessories','Landing pad · 55 cm',990],['Accessories','Controller strap',490],['Accessories','Lens cover',390],['Cables','USB-C cable',290],['Tools','Propeller wrench',320],['Tools','Field repair kit',1190]]},
  computer: {name:'PC and laptop hardware', rows:[
    ['Graphics','MSI RTX 5060 Shadow 2X OC · 8 GB',37170,img.gpu],['CPU','Ryzen 5 7600',14990],['CPU','Ryzen 7 7700',26990],['Motherboards','B650 motherboard · WiFi',15990],['Motherboards','B760 motherboard · DDR5',12990],['Memory','DDR5 16 GB',4990],['Memory','DDR5 32 GB kit',8990],['Storage','1 TB NVMe SSD',6490],['Storage','2 TB NVMe SSD',10990],['Power','650 W power supply',5990],['Power','750 W gold PSU',8990],['Laptops','Business laptop · 16 GB / 512 GB',57990],['Laptops','Gaming laptop · RTX graphics',89990],['Displays','24 inch monitor · 100 Hz',9490],['Displays','27 inch QHD monitor',18990],['Peripherals','USB keyboard',650],['Peripherals','Wireless mouse',490],['Cases','Mid-tower cabinet',3990],['Cooling','240 mm liquid cooler',5990],['Networking','Wi-Fi 6 adapter',1490]]},
  wholesale: {name:'Computer accessories wholesale', rows:[
    ['Bundles','Six-piece PC accessories combo',899,img.peripherals],['Keyboards','USB keyboard · wired',650],['Keyboards','Mechanical keyboard · TKL',2490],['Mice','Wireless mouse · 2.4 GHz',490],['Mice','Optical mouse · USB',290],['Cables','HDMI cable · 2 m',280],['Cables','USB-C cable · 1 m',190],['Cables','DisplayPort cable · 2 m',420],['Accessories','USB-C hub · 5-in-1',1490],['Accessories','Laptop stand · aluminium',1190],['Accessories','Mouse pad · large',450],['Power','65 W laptop adapter',1890],['Power','Extension board · 4 socket',690],['Storage','64 GB flash drive',590],['Storage','128 GB flash drive',890],['Displays','HDMI adapter',490],['Displays','USB-C to HDMI adapter',790],['Audio','USB headset · mic',990],['Webcams','1080p webcam',1590],['Bulk packs','USB keyboard carton · 10 pcs',5900]]},
  refurbished: {name:'Refurbished workstations', rows:[
    ['Servers','Dell PowerEdge R810 refurbished rack server',88999,img.server],['Workstations','HP Z640 workstation',28900,img.workstation],['Workstations','ThinkStation tower',34500],['Workstations','Dell Precision tower',31900],['Workstations','HP Z620 workstation',26899],['Displays','24 inch monitor · refurbished',5400],['Displays','27 inch monitor · refurbished',8900],['Memory','ECC RAM · 32 GB',6900],['Memory','ECC RAM · 16 GB',3400],['Storage','1 TB SSD',4200],['Storage','2 TB HDD',3500],['Servers','Dell PowerEdge R620',53899],['Servers','Dell PowerEdge R630',114999],['Servers','HP ProLiant DL380 Gen10',570699],['Servers','HPE ProLiant DL360 Gen9',56999],['Servers','Dell PowerEdge R730',115999],['Peripherals','USB keyboard',650],['Power','Workstation PSU',5800],['Networking','Dual-port server NIC',2400],['Accessories','Server rail kit',3900]]},
  restaurant: {name:'Restaurant', rows:[
    ['Breakfast','Idli plate · 2 pcs',45,img.idli],['Breakfast','Masala dosa',90,img.dosa],['Breakfast','Ven pongal',75],['Breakfast','Onion uthappam',85],['Meals','South Indian meals',140],['Meals','Curd rice',85],['Meals','Veg biryani',125],['Meals','Lemon rice',90],['Snacks','Vegetable cutlet',55],['Snacks','Samosa',25],['Snacks','Paneer 65',130],['Snacks','Masala vada · 2 pcs',35],['Desserts','Payasam',70],['Desserts','Fruit bowl',65],['Desserts','Gulab jamun · 2 pcs',55],['Drinks','Filter coffee',35],['Drinks','Tea',20],['Drinks','Lime juice',45],['Drinks','Buttermilk',30],['Combos','Idli + coffee combo',70]]}
};

const brands = {
  grocery:'Daily Basket', oil:'Nallennai Mill', cosmetics:'Blush & Bloom',
  clothing:'Thread & Tide', drone:'SkyForge Drones', computer:'ByteCraft Systems',
  wholesale:'PlugPoint Supply', refurbished:'Reboot Server Co.', restaurant:'Pepper & Plate'
};
const variants = {
  grocery:['250 g pack','500 g pack','1 kg pack','2 kg pack','family pack'],
  oil:['250 ml bottle','500 ml bottle','1 L bottle','2 L bottle','5 L tin'],
  cosmetics:['travel size','30 ml','50 ml','100 ml','combo pack'],
  clothing:['XS / Black','S / Navy','M / White','L / Olive','XL / Beige'],
  drone:['single unit','pair pack','3-piece kit','S500 compatible','S550 compatible'],
  computer:['8 GB configuration','16 GB configuration','32 GB configuration','black edition','white edition'],
  wholesale:['single pack','5-piece pack','10-piece carton','bulk carton','retail bundle'],
  refurbished:['16 GB / 512 GB','32 GB / 1 TB','64 GB / 1 TB','tower configuration','rack configuration'],
  restaurant:['single portion','regular portion','large portion','meal combo','family combo']
};
// Only explicitly matched product photos are attached below. Variants without their
// own verified product photo intentionally keep the POS fallback instead of inheriting
// a visually unrelated image from another item.
for (const [id, demo] of Object.entries(clientShowrooms)) {
  catalogues[id]={name:demo.name,rows:demo.rows}; brands[id]=demo.brand;
  palettes[id]=demo.accent; source[id]={name:'Illustrative client catalog',url:''};
}
for (const catalog of Object.values(catalogues)) {
  const industry=Object.keys(catalogues).find(id=>catalogues[id]===catalog);
  if (clientShowrooms[industry]) continue;
  const photographed = {cosmetics:cosmeticsCatalog, clothing:clothingCatalog, computer:computerCatalog, wholesale:wholesaleCatalog, restaurant:restaurantCatalog, oil:oilCatalog, drone:droneCatalog, grocery:groceryCatalog, refurbished:refurbishedCatalog}[industry];
  if (photographed?.length>=100) { catalog.rows=photographed; continue; }
  const baseRows=catalog.rows.slice();
  catalog.rows=baseRows.flatMap(row=>[
    row,
    ...variants[industry].map((label,variantIndex)=>[
      row[0],
      row[1]+' · '+label,
      Math.max(1,Math.round(row[2]*(1+variantIndex*0.07))),
      ''
    ])
  ]).slice(0,120);
}
export const showroomIndustries = Object.keys(catalogues);
export const showroomMeta = Object.fromEntries(Object.entries(catalogues).map(([id,c]) => [id, {
  name:c.name, accent:palettes[id], image:c.rows.find(r=>r[3])?.[3] || '',
  sourceName:source[id].name, sourceUrl:source[id].url, productCount:c.rows.length
}]));

export function buildIndustryShowroom(industry) {
  const c = catalogues[industry];
  if (!c) throw new Error('Unknown demo industry.');
  // DailyMart starts with the existing, paired grocery photographs. Remaining
  // illustrative entries have no photo until an accurately matched one is supplied.
  const photoRows=industry==='dailymart' ? groceryCatalog.filter(r=>r[3] && r[1].length<=120).slice(0,120) : [];
  const rows=photoRows.length ? [...photoRows,...c.rows.slice(photoRows.length)] : c.rows;
  const products=rows.map(([category,name,price,imageUrl],i)=>{
    const serialized=['computer','refurbished'].includes(industry) && [0,1].includes(i);
    const sku='DEMO-'+industry.toUpperCase()+'-'+String(i+1).padStart(3,'0');
    return {sku, name, category, deviceSerial:serialized?sku:'',warrantyMonths:serialized?12:0,
    unit:'pc', price, cost:Math.round(price*.72), taxRate:0, stock: serialized?1:i===10 ? 4 : 25+i*3,
    reorderLevel:8, isActive:true, emoji:industry==='restaurant'?'🍽️':industry==='grocery'?'🛒':'📦', imageUrl:imageUrl||''
  };});
  const db=buildDemoDb({products, settings:{storeName:brands[industry],brandTagline:demoIdentity(industry).tagline,productImageMode:'photo',themeColor:palettes[industry],
    pluginTableService:JSON.stringify({enabled:industry==='restaurant',tables:industry==='restaurant'?['Table 1','Table 2','Table 3','Table 4']:[],menuCategories:industry==='restaurant'?[...new Set(products.map(p=>p.category))]:[]}),
    industryClothingEnabled:industry==='clothing'?'true':'false',
    industryComputerEnabled:['computer','wholesale','refurbished'].includes(industry)?'true':'false'}});
  for(const name of ['Asha Kumar','Ravi Menon','Meera Devi','Sample Trade Customer']) {
    saveCustomer(db,{customer:{name,email:name.toLowerCase().replace(/ /g,'.')+'@example.invalid'}});
  }
  if(industry==='restaurant') seedShowroomRestaurant(db);
  return db;
}
