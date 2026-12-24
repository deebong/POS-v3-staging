import { buildDemoDb } from './sample.js';
import { saveCustomer } from './engine.js';
import { seedShowroomRestaurant } from './showroom-restaurant.js';

// Fictional catalogues. Prices and tax rates are illustrative only.
const catalogues = {
  grocery: {name:'Grocery store', rows:[['Produce','Bananas',48],['Produce','Tomatoes',40],['Produce','Onions',38],['Dairy','Milk 1 L',62],['Dairy','Curd 400 g',45],['Staples','Basmati rice 1 kg',112],['Staples','Toor dal 1 kg',148],['Snacks','Peanut mix',60],['Snacks','Potato chips',20],['Beverages','Filter coffee 200 g',265],['Household','Dishwash 500 ml',99],['Bakery','Brown bread',50]]},
  oil: {name:'Oil mill', rows:[['Cold pressed','Groundnut oil 1 L',245],['Cold pressed','Sesame oil 1 L',390],['Cold pressed','Coconut oil 1 L',330],['Bulk oil','Groundnut oil 5 L',1160],['Bulk oil','Sesame oil 5 L',1850],['Seeds','Groundnut kernels 5 kg',650],['Seeds','Sesame seeds 1 kg',210],['By-products','Groundnut cake 5 kg',320],['By-products','Coconut cake 5 kg',260],['Packaged','Coconut oil 500 ml',175],['Packaged','Sesame oil 500 ml',205],['Bulk oil','Coconut oil 5 L',1570]]},
  cosmetics: {name:'Cosmetics store', rows:[['Skin care','Gentle cleanser',349],['Skin care','Sunscreen SPF 50',599],['Skin care','Moisturiser',449],['Makeup','Matte lipstick',425],['Makeup','Compact powder',390],['Makeup','Eyeliner',220],['Hair care','Hair serum',299],['Hair care','Shampoo',260],['Hair care','Conditioner',280],['Fragrance','Body mist',499],['Fragrance','Travel perfume',699],['Tools','Makeup brush set',550]]},
  clothing: {name:'Clothing retail', rows:[['T-shirts','Cotton tee M Black',399],['T-shirts','Cotton tee L Navy',399],['T-shirts','Cotton tee S White',399],['Denim','Denim jeans 32',1299],['Denim','Denim jeans 34',1299],['Shirts','Linen shirt M',899],['Shirts','Oxford shirt L',999],['Knitwear','Hoodie M',1199],['Knitwear','Sweater L',1099],['Accessories','Canvas belt',349],['Accessories','Cotton cap',299],['Accessories','Socks pair',149]]},
  drone: {name:'Drone accessories', rows:[['Parts','Propeller set',790],['Parts','Landing gear',950],['Power','Flight battery',6490],['Power','Battery charger',2490],['Accessories','Carrying case',2190],['Accessories','Landing pad',990],['Cables','USB-C cable',290],['Parts','Motor set',2890],['Accessories','Controller strap',490],['Power','Battery bag',690],['Tools','Repair kit',1190],['Accessories','Lens cover',390]]},
  computer: {name:'PC and laptop hardware', rows:[['CPU','Ryzen 5 7600',14990],['CPU','Ryzen 7 7700',26990],['Motherboards','B650 motherboard',15990],['Memory','DDR5 16 GB',4990],['Memory','DDR5 32 GB',8990],['Storage','1 TB NVMe SSD',6490],['Storage','2 TB NVMe SSD',10990],['Power','650 W power supply',5990],['Laptops','Business laptop',57990],['Displays','24 inch monitor',9490],['Peripherals','USB keyboard',650],['Peripherals','Wireless mouse',490]]},
  wholesale: {name:'Computer accessories wholesale', rows:[['Keyboards','USB keyboard',650],['Keyboards','Mechanical keyboard',2490],['Mice','Wireless mouse',490],['Mice','Optical mouse',290],['Cables','HDMI cable 2 m',280],['Cables','USB-C cable',190],['Accessories','USB-C hub',1490],['Accessories','Laptop stand',1190],['Power','65 W adapter',1890],['Power','Extension board',690],['Storage','64 GB flash drive',590],['Displays','HDMI adapter',490]]},
  refurbished: {name:'Refurbished workstations', rows:[['Workstations','Z-series workstation',28900],['Workstations','ThinkStation tower',34500],['Workstations','Precision tower',31900],['Displays','24 inch monitor',5400],['Displays','27 inch monitor',8900],['Memory','ECC RAM 32 GB',6900],['Memory','ECC RAM 16 GB',3400],['Storage','1 TB SSD',4200],['Storage','2 TB HDD',3500],['Servers','Rack server',48900],['Peripherals','USB keyboard',650],['Power','Workstation PSU',5800]]},
  restaurant: {name:'Restaurant', rows:[['Breakfast','Idli plate',45],['Breakfast','Masala dosa',90],['Breakfast','Ven pongal',75],['Meals','South Indian meals',140],['Meals','Curd rice',85],['Snacks','Vegetable cutlet',55],['Snacks','Samosa',25],['Desserts','Payasam',70],['Desserts','Fruit bowl',65],['Drinks','Filter coffee',35],['Drinks','Tea',20],['Drinks','Lime juice',45]]}
};
export const showroomIndustries = Object.keys(catalogues);
export function buildIndustryShowroom(industry) {
  const c = catalogues[industry];
  if (!c) throw new Error('Unknown demo industry.');
  const products=c.rows.map(([category,name,price],i)=>{
    const serialized=['computer','refurbished'].includes(industry) && [0,1].includes(i);
    const sku='DEMO-'+industry.toUpperCase()+'-'+String(i+1).padStart(3,'0');
    return {sku, name, category, deviceSerial:serialized?sku:'',warrantyMonths:serialized?12:0,
    unit:'pc', price, cost:Math.round(price*.72), taxRate:0, stock: serialized?1:i===10 ? 4 : 25+i*3,
    reorderLevel:8, isActive:true
  };});
  const db=buildDemoDb({products, settings:{storeName:'Marvels '+c.name+' Demo',brandTagline:c.name,
    pluginTableService:JSON.stringify({enabled:industry==='restaurant',tables:industry==='restaurant'?['Table 1','Table 2','Table 3','Table 4']:[],menuCategories:industry==='restaurant'?['Breakfast','Meals','Snacks','Desserts','Drinks']:[]}),
    industryClothingEnabled:industry==='clothing'?'true':'false',
    industryComputerEnabled:['computer','wholesale','refurbished'].includes(industry)?'true':'false'}});
  for(const name of ['Asha Kumar','Ravi Menon','Meera Devi','Sample Trade Customer']) {
    saveCustomer(db,{customer:{name,email:name.toLowerCase().replace(/ /g,'.')+'@example.invalid'}});
  }
  if(industry==='restaurant') seedShowroomRestaurant(db);
  return db;
}
