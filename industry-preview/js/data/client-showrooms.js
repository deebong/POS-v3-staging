// Illustrative client proposals. These fixtures never connect to a client sheet.
const departments = {
  Rice: ["Sona masoori rice","Basmati rice","Idli rice","Pon rice","Brown rice"],
  Pulses: ["Toor dal","Moong dal","Urad dal","Chana dal","Masoor dal"],
  Flour: ["Wheat flour","Rice flour","Ragi flour","Besan","Maida"],
  Oils: ["Groundnut oil","Sunflower oil","Sesame oil","Coconut oil","Mustard oil"],
  Dairy: ["Milk","Curd","Paneer","Butter","Ghee"],
  Snacks: ["Banana chips","Murukku","Ribbon pakoda","Peanut mixture","Roasted chana"],
  Beverages: ["Filter coffee","Tea powder","Green tea","Malt drink","Fruit squash"],
  Spices: ["Turmeric powder","Chilli powder","Coriander powder","Sambar powder","Cumin"],
  Bakery: ["White bread","Wheat bread","Rusk","Butter biscuits","Oat biscuits"],
  Personal: ["Bath soap","Shampoo","Toothpaste","Hand wash","Hair oil"],
  Household: ["Dishwash liquid","Laundry powder","Floor cleaner","Tissue pack","Cleaning cloth"],
  Produce: ["Onions","Potatoes","Tomatoes","Carrots","Green chillies"]
};
const labels=["Northfield","Harvest Lane","Green Grove","Morning Mill","River Pantry","Sun Basket","Coastal Goods","Field House","Market Select","Everyday Choice"];
const packs=["250 g","500 g","1 kg","2 kg","5 kg"];
const nuts=["Almonds","Cashews","Pistachios","Walnuts","Pecan nuts","Brazil nuts","Hazelnuts","Macadamias","Raisins","Black raisins","Golden raisins","Dates","Medjool dates","Dried figs","Dried apricots","Dried cranberries","Pumpkin seeds","Sunflower seeds","Chia seeds","Mixed nuts"];
const nutPacks=["100 g","200 g","250 g","500 g","1 kg","2 kg"];
export const clientShowrooms = {
  dailymart: {name:"DailyMart supermarket",brand:"DailyMart",accent:"#19734d",
    rows:Object.entries(departments).flatMap(([category,items],c)=>items.flatMap((item,i)=>labels.flatMap((label,b)=>packs.map((pack,k)=>[
      category, label+" "+item+" · "+pack, Math.round((35+c*14+i*9+b*3)*(k+1)), ""
    ]))))},
  villagefresh: {name:"VillageFresh dry fruits & nuts",brand:"VillageFresh",accent:"#88602d",
    rows:nuts.flatMap((name,i)=>nutPacks.map((pack,k)=>[
      i<8?"Nuts":i<16?"Dried fruits":i<19?"Seeds":"Blends",name+" · "+pack,Math.round((110+i*13)*(k+1)), ""
    ]))}
};
