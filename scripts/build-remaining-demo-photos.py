"""Build remaining demo catalogs from public product feeds. No live store data."""
import concurrent.futures, hashlib, json, pathlib, urllib.request
from urllib.parse import urlencode, urlsplit, urlunsplit, parse_qsl

ROOT=pathlib.Path(__file__).resolve().parents[1]/"industry-preview"
SHOP={
 "grocery":[("ezeeBASKET","https://cr-ezeebasket.myshopify.com")],
 "oil":[("Varam","https://varamshop.com"),("Harappa Farms","https://harappafarms.com")],
 "refurbished":[("ServerDukan","https://serverdukan.com"),("ServerStore","https://serverstore.in"),("ServerShop","https://www.servershop.in")],
 "drone":[("TechHobby","https://techhobby.in")],
}
def get(url):
 req=urllib.request.Request(url,headers={"User-Agent":"MarvelsDemoCatalog/1.0 (public catalog demo builder)","Accept":"application/json,image/*;q=0.8,*/*;q=0.5"})
 with urllib.request.urlopen(req,timeout=15) as r: return r.read(2000000),r.headers.get("Content-Type","")
def fetch_json(url):
 return json.loads(get(url)[0])
def shop_rows(industry):
 rows=[]
 for brand,base in SHOP.get(industry,[]):
  for page in range(1,9):
   try:
    data=fetch_json(base+"/products.json?"+urlencode({"limit":250,"page":page}))
    products=data.get("products",[])
   except Exception as exc:
    print(industry,brand,"feed unavailable",exc,flush=True);break
   if not products: break
   for p in products:
    images=p.get("images") or []
    v=next((v for v in p.get("variants",[]) if float(v.get("price") or 0)>0),None)
    if not images or not v: continue
    image=v.get("featured_image") or {}
    src=(image.get("src") if isinstance(image,dict) else image) or images[0].get("src")
    title=str(p.get("title") or "").strip()
    if not title or not src or "gift card" in title.lower(): continue
    name=brand+" · "+title
    if v.get("title") not in (None,"Default Title"): name+=" · "+str(v["title"])
    rows.append((str(p.get("product_type") or industry.title())[:48],name[:160],round(float(v["price"])),src))
   if len(products)<250 or len(rows)>=180: break
 if industry=="drone" and len(rows)<100:
  for page in range(1,9):
   try: products=fetch_json("https://techhobby.in/wp-json/wc/store/v1/products?"+urlencode({"per_page":100,"page":page}))
   except Exception as exc: print(industry,"public store API unavailable",exc,flush=True);break
   if not isinstance(products,list) or not products: break
   for p in products:
    images=p.get("images") or []; price=p.get("prices") or {}
    if not images or not price: continue
    cats=p.get("categories") or []
    amount=float(price.get("price") or 0)/(10**int(price.get("currency_minor_unit",2)))
    if amount>0: rows.append((cats[0]["name"] if cats else "Drone parts",str(p.get("name",""))[:160],round(amount),images[0]["src"]))
   if len(products)<100 or len(rows)>=180: break
 return rows
def meals():
 rows=[]
 for letter in "abcdefghijklmnopqrstuvwxyz":
  try: data=fetch_json("https://www.themealdb.com/api/json/v1/1/search.php?f="+letter)
  except Exception as exc: print("meal feed",letter,exc,flush=True);continue
  for m in data.get("meals") or []:
   if m.get("strMealThumb") and m.get("strMeal"):
    rows.append((m.get("strCategory") or "Meals",m["strMeal"],199,m["strMealThumb"],m.get("strArea") or ""))
 rows.sort(key=lambda x: x[4]!="Indian")
 return [(a,b,c,d) for a,b,c,d,_ in rows]
def download(row):
 cat,name,price,src=row
 if urlsplit(src).scheme!="https": return None
 try:
  parts=urlsplit(src); q=dict(parse_qsl(parts.query))
  if parts.hostname in ("cdn.shopify.com",) or "/cdn/shop/" in parts.path: q["width"]="360"
  url=urlunsplit((parts.scheme,parts.netloc,parts.path,urlencode(q),""))
  body,typ=get(url)
  if not typ.startswith("image/") or not 1000<len(body)<500000: return None
  ext=".webp" if "webp" in typ else ".png" if "png" in typ else ".jpg"
  return row,body,ext,hashlib.sha256(body).hexdigest()
 except Exception as exc:
  print("photo unavailable",exc,flush=True);return None
def build(industry):
 rows=meals() if industry=="restaurant" else shop_rows(industry)
 seen_src=set(); seen_name=set(); unique=[]
 for row in rows:
  if row[3] in seen_src or row[1].casefold() in seen_name: continue
  seen_src.add(row[3]);seen_name.add(row[1].casefold());unique.append(row)
 print(industry,"candidates",len(unique),flush=True)
 if len(unique)<100: print(industry,"skipped: fewer than 100",flush=True);return
 with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
  results=list(pool.map(download,unique[:180]))
 out=[]; files=[]; hashes=set()
 for result in results:
  if not result: continue
  row,body,ext,h=result
  if h in hashes: continue
  hashes.add(h);cat,name,price,src=row
  filename=h[:20]+ext
  files.append((filename,body))
  out.append([cat,name,price,"https://deebong.github.io/POS-v3-staging/industry-preview/assets/"+industry+"/"+filename])
  if len(out)>=120: break
 if len(out)<100: print(industry,"skipped: insufficient valid photos",len(out),flush=True);return
 folder=ROOT/"assets"/industry;folder.mkdir(parents=True,exist_ok=True)
 for filename,body in files: (folder/filename).write_bytes(body)
 (ROOT/"js"/"data"/(industry+"-catalog.js")).write_text("export const "+industry+"Catalog = "+json.dumps(out,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf-8")
 print(industry,"published",len(out),flush=True)
for industry in ["grocery","oil","refurbished","drone","restaurant"]: build(industry)
