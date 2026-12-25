"""Build remaining catalog photos from public product APIs. Prices are illustrative."""
import json, pathlib, urllib.request, concurrent.futures, hashlib
from urllib.parse import urlencode, urlsplit
ROOT=pathlib.Path(__file__).resolve().parents[1]/"industry-preview"
def get(url):
 req=urllib.request.Request(url,headers={"User-Agent":"MarvelsPOSDemo/1.0 (+https://github.com/deebong/POS-v3-staging)"})
 with urllib.request.urlopen(req,timeout=20) as r:return r.read(15000000),r.headers.get("Content-Type","")
def js(url): return json.loads(get(url)[0])
def food(industry):
 rows=[]
 params={"fields":"product_name,brands,selected_images,image_front_small_url,image_front_url,categories_tags","page_size":100,"sort_by":"unique_scans_n"}
 if industry=="oil": params["categories_tags"]="en:vegetable-oils"
 else: params["countries_tags"]="en:india"
 for page in range(1,5):
  try: products=js("https://world.openfoodfacts.org/api/v2/search?"+urlencode(dict(params,page=page))).get("products",[])
  except Exception as e: print(industry,"food feed",e,flush=True);break
  if not products:break
  for p in products:
   name=(p.get("product_name") or "").strip(); img=p.get("image_front_small_url") or p.get("image_front_url")
   if not name or not img:continue
   brand=(p.get("brands") or "").split(",")[0].strip()
   rows.append(("Edible oils" if industry=="oil" else "Packaged groceries",(brand+" · " if brand else "")+name,99,img))
 return rows
def shop(industry):
 sources={"grocery":[("Shastha","https://shasthaonline.com"),("ezeeBASKET","https://ezeebasket.com")],"drone":[("Pyrodrone","https://pyrodrone.com"),("GetFPV","https://www.getfpv.com")],
 "refurbished":[("KahnServers","https://kahnservers.co.uk"),("Server Superstore","https://serversuperstore.com"),("Serverwale","https://serverwale.com"),("ServerDukan","https://serverdukan.com"),("TechMikeNY","https://techmikeny.com"),("UnixSurplus","https://unixsurplus.com")]}
 rows=[]
 for brand,base in sources[industry]:
  for page in range(1,4):
   try: products=js(base+"/products.json?"+urlencode({"limit":250,"page":page})).get("products",[])
   except Exception as e: print(industry,brand,e,flush=True);break
   if not products:break
   for p in products:
    title=(p.get("title") or "").strip(); imgs=p.get("images") or []
    if not title or not imgs:continue
    if industry=="refurbished" and not any(s in (title+" "+str(p.get("product_type",""))).lower() for s in ["server","dell","hpe","hp ","lenovo","cisco","xeon","sas","workstation","network"]):continue
    src=imgs[0].get("src")
    if src: rows.append((str(p.get("product_type") or industry.title())[:48],brand+" · "+title[:130],round(float((p.get("variants") or [{}])[0].get("price") or 99)),src))
   if len(products)<250 or len(rows)>=180:break
 return rows
def image(row):
 try:
  src=row[3]; parts=urlsplit(src)
  if parts.scheme!="https":return None
  if parts.hostname=="cdn.shopify.com" or "/cdn/shop/" in parts.path:src=src.split("?")[0]+"?width=360"
  b,t=get(src)
  if not t.startswith("image/") or not 1000<len(b)<500000:return None
  return row,b,(".webp" if "webp" in t else ".png" if "png" in t else ".jpg"),hashlib.sha256(b).hexdigest()
 except Exception:return None
def build(i):
 rows=(shop(i)+food(i) if i=="grocery" else food(i) if i=="oil" else shop(i))
 seen=set(); unique=[]
 for r in rows:
  k=r[3].split("?")[0]
  if k not in seen:seen.add(k);unique.append(r)
 print(i,"candidates",len(unique),flush=True)
 if len(unique)<100:return
 with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: results=list(pool.map(image,unique[:180]))
 out=[];files=[];seen=set()
 for result in results:
  if not result:continue
  r,b,ext,h=result
  if h in seen:continue
  seen.add(h);name=h[:20]+ext;files.append((name,b));out.append([r[0],r[1][:160],r[2],"https://deebong.github.io/POS-v3-staging/industry-preview/assets/"+i+"/"+name])
  if len(out)==120:break
 if len(out)<100:print(i,"insufficient photos",len(out),flush=True);return
 dest=ROOT/"assets"/i;dest.mkdir(parents=True,exist_ok=True)
 for name,b in files:(dest/name).write_bytes(b)
 (ROOT/"js"/"data"/(i+"-catalog.js")).write_text("export const "+i+"Catalog = "+json.dumps(out,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf-8")
 print(i,"published",len(out),flush=True)
for i in ["refurbished"]:build(i)
