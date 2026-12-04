// Curated starter headings, NOT the complete GSTN HSN directory.
 // Rates are historical notification candidates, not a certified consolidated schedule.
 export const TAX_MASTER=Object.freeze({
 version:"2026.12.04-preview.1", jurisdiction:"IN", coverage:"starter", rateStatus:"review-required",
 sources:{
   directory:"https://tutorial.gst.gov.in/userguide/taxpayersdashboard/Search_HSN_SAC_Tax_Rates_manual.htm",
   schedule:"https://www.gstcouncil.gov.in/cgst-rate-notification",
   reform:"https://www.pib.gov.in/PressReleasePage.aspx?PRID=2163555&lang=2&reg=3",
   amendments:"https://taxinformation.cbic.gov.in/"
 },
 reviewedThrough:null,
 headings:[
 ["0401","Milk and cream, not concentrated","Dairy","milk,cream,paal"],
 ["0402","Concentrated or sweetened milk and cream","Dairy","milk powder,condensed milk"],
 ["0403","Yogurt and fermented milk","Dairy","curd,yogurt,thayir,buttermilk"],
 ["0405","Butter and milk fats","Dairy","butter,ghee,nei"],
 ["0406","Cheese and curd","Dairy","cheese,paneer,chena"],
 ["0701","Potatoes","Vegetables","potato"],
 ["0702","Tomatoes","Vegetables","tomato"],
 ["0703","Onions and related vegetables","Vegetables","onion,garlic"],
 ["0803","Bananas and plantains","Fruit","banana,plantain"],
 ["0808","Apples, pears and quinces","Fruit","apple,pear"],
 ["0901","Coffee","Beverages","coffee"],
 ["0902","Tea","Beverages","tea"],
 ["0904","Pepper and capsicum","Spices","pepper,chilli,chili"],
 ["0910","Ginger, turmeric and other spices","Spices","ginger,turmeric"],
 ["1001","Wheat and meslin","Grains","wheat"],
 ["1005","Maize","Grains","corn,maize"],
 ["1006","Rice","Grains","rice,arisi"],
 ["1101","Wheat or meslin flour","Flour","atta,maida,wheat flour"],
 ["1102","Other cereal flours","Flour","rice flour"],
 ["1507","Soybean oil","Cooking oil","soybean oil"],
 ["1511","Palm oil","Cooking oil","palm oil"],
 ["1512","Sunflower, safflower or cottonseed oil","Cooking oil","sunflower oil"],
 ["1513","Coconut, palm kernel or babassu oil","Cooking oil","coconut oil"],
 ["1701","Cane or beet sugar","Sweeteners","sugar"],
 ["1905","Bread, pastry, biscuits and other bakery goods","Bakery","bread,biscuit,cookie,cake,roti,parotta"],
 ["2101","Coffee and tea extracts or preparations","Beverages","instant coffee,tea extract"],
 ["2201","Water without added sugar or flavour","Beverages","water,mineral water"],
 ["2202","Other non-alcoholic beverages","Beverages","soft drink,juice drink"],
 ["3305","Hair preparations","Personal care","shampoo,hair oil,conditioner"],
 ["3306","Oral and dental preparations","Personal care","toothpaste,mouthwash"],
 ["3401","Soap and certain skin-washing preparations","Personal care","soap,toilet soap,hand wash"],
 ["3402","Surface-active and cleaning preparations","Cleaning","detergent,washing powder"],
 ["9603","Brooms, brushes and similar goods","Household","toothbrush,broom,brush"]
 ],
 // Narrow descriptions only, effective from the 2025 reform. Do not promote
 // to an automatic rate until consolidated legal review is completed.
 candidates:[
 {hsn:"3305",description:"Hair oil or shampoo",rate:5,from:"2025-09-22",to:null,condition:"Only hair oil or shampoo; not all preparations under the heading.",source:"reform"},
 {hsn:"3401",description:"Toilet soap bars",rate:5,from:"2025-09-22",to:null,condition:"Toilet soap in bar form; other soaps require separate classification.",source:"reform"},
 {hsn:"1905",description:"Indian breads such as roti or parotta",rate:0,from:"2025-09-22",to:null,condition:"Qualifying exempt Indian bread; not all bakery goods.",source:"reform"},
 {hsn:"0401",description:"UHT milk",rate:0,from:"2025-09-22",to:null,condition:"Qualifying UHT milk; verify exact composition and exemption.",source:"reform"}
 ]
});
