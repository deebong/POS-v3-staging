// Lightweight catalog metadata for the public industry selector.
// Keep this independent from POS/IndexedDB imports for static-host MIME compatibility.
export const showcaseMeta = {
  dailymart:{name:'DailyMart supermarket',accent:'#19734d',image:demoArt('#19734d','DM'),sourceName:'',sourceUrl:'',productCount:3000},
  villagefresh:{name:'VillageFresh dry fruits & nuts',accent:'#88602d',image:demoArt('#88602d','VF'),sourceName:'',sourceUrl:'',productCount:120},
  grocery: {name:'Grocery store',accent:'#16835d',image:'https://cdn.grofers.com/da/cms-assets/cms/product/90177780-dee7-435e-ba10-9f7ca73d2155.jpg',sourceName:'Blinkit',sourceUrl:'https://blinkit.com/prn/desi-tomato-by-deep-rooted-tamatar/prid/559186',productCount:120},
  oil: {name:'Oil mill',accent:'#a66b16',image:'https://urbanmills.in/cdn/shop/files/Image_Front.jpg?v=1739862322&width=600',sourceName:'Urban Mills',sourceUrl:'https://urbanmills.in/products/groundnut-oil',productCount:120},
  cosmetics: {name:'Cosmetics store',accent:'#ad477a',image:'https://images-static.nykaa.com/media/catalog/product/7/b/7b8686c8904245710965_1.jpg',sourceName:'Nykaa',sourceUrl:'https://www.nykaa.com/nykaa-so-creme-creamy-matte-lipstick-day-dreaming/p/683155',productCount:120},
  clothing: {name:'Clothing retail',accent:'#8059a5',image:'https://image.hm.com/assets/hm/f2/98/f29884c8477173ec86d32f81aac3c8a5ee14e0b5_xxl-1.jpg?imwidth=800',sourceName:'H&M India',sourceUrl:'https://www2.hm.com/en_in/productpage.0544054003.html',productCount:120},
  drone: {name:'Drone accessories',accent:'#2764c5',image:'https://cdn11.bigcommerce.com/s-yo2n39m6g3/images/stencil/1280x1280/products/1896/3856/65575__49509.1583851563.jpg?c=2',sourceName:'Robu.in',sourceUrl:'https://robu.in/product-category/drone-parts/',productCount:120},
  computer: {name:'PC & laptop hardware',accent:'#3659b8',image:'https://mdcomputers.in/image/catalog/2026/feb/19-02-26/rtx-5060-shadow-2x-oc.webp',sourceName:'MDComputers',sourceUrl:'https://mdcomputers.in',productCount:120},
  wholesale: {name:'Computer accessories wholesale',accent:'#147b89',image:'https://bestor.in/cdn/shop/files/Artboard1_9.png?v=1720258035',sourceName:'Bestor',sourceUrl:'https://bestor.in/products/6-in-1-pc-accessories-combo',productCount:120},
  refurbished: {name:'Refurbished workstations',accent:'#42566d',image:'https://www.serverbasket.net/eg/wp-content/uploads/2023/08/Dell-PowerEdge-R810-Server.jpg',sourceName:'ServerBasket',sourceUrl:'https://www.serverbasket.com/',productCount:120},
  restaurant: {name:'Restaurant',accent:'#c35c3d',image:'https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy%2Cf_auto%2Cq_auto%2Cw_300%2Ch_300%2Cc_fit/FOOD_CATALOG/IMAGES/CMS/2026/2/27/455af2c9-90fd-4abb-ab00-4a7db96c1c04_90758f56-f145-4f3d-8644-d6558a2c385b.jpg',sourceName:'District dining · Coimbatore',sourceUrl:'https://www.district.in/dining/coimbatore/restaurants',productCount:120}
};

function demoArt(color,initials){
  return "data:image/svg+xml,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 180"><rect width="300" height="180" rx="18" fill="${color}"/><path d="M76 65h148v75H76zM65 65l20-27h130l20 27z" fill="#fff" opacity=".9"/><path d="M92 80h48v46H92zm63 0h51v46h-51z" fill="${color}" opacity=".8"/><text x="150" y="163" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="16" fill="white">${initials}</text></svg>`);
}

