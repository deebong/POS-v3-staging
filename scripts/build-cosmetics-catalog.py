"""Build a self-hosted, product-matched cosmetics demo catalog from public storefront feeds."""
import json, pathlib, re, urllib.request
from urllib.parse import urlparse, urlsplit, urlunsplit, parse_qsl, urlencode

ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / "industry-preview" / "assets" / "cosmetics"
OUT = ROOT / "industry-preview" / "js" / "data" / "cosmetics-catalog.js"
FEEDS = [
    ("Deconstruct", "https://thedeconstruct.in/products.json?limit=250"),
    ("Earth Rhythm", "https://earthrhythm.com/products.json?limit=250"),
]
ASSETS.mkdir(parents=True, exist_ok=True)
rows, seen = [], set()
def get(url):
    req = urllib.request.Request(url, headers={"User-Agent":"Mozilla/5.0 (compatible; MarvelsDemoCatalog/1.0)"})
    with urllib.request.urlopen(req, timeout=20) as res:
        return res.read(), res.headers.get("Content-Type","")
for brand, feed in FEEDS:
    data, _ = get(feed)
    for product in json.loads(data)["products"]:
        title = str(product.get("title") or "").strip()
        if not title or title.startswith("🎁") or "freebie" in str(product.get("tags", "")).lower():
            continue
        category = str(product.get("product_type") or "Beauty").strip() or "Beauty"
        images = product.get("images") or []
        variant = next((v for v in product.get("variants", []) if v.get("available") and float(v.get("price") or 0) > 0), None)
        if not variant or not images: continue
        src = (variant.get("featured_image") or {}).get("src") or images[0].get("src")
        if not src or urlparse(src).hostname != "cdn.shopify.com": continue
        if src in seen: continue
        seen.add(src)
        name = brand + " · " + title
        if variant.get("title") not in (None, "Default Title"): name += " · " + str(variant["title"])
        rows.append((category[:48], name[:160], round(float(variant["price"])), src))
rows = rows[:120]
if len(rows) < 100: raise SystemExit(f"Only {len(rows)} unique photographed products; refusing incomplete replacement")
built = []
for i, (category, name, price, src) in enumerate(rows):
    parts = urlsplit(src)
    q = dict(parse_qsl(parts.query)); q["width"] = "360"
    resized = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(q), ""))
    body, content_type = get(resized)
    if not content_type.startswith("image/") or not (1000 < len(body) < 500000): raise SystemExit(f"Bad image: {src}")
    ext = ".webp" if "webp" in content_type else ".png" if "png" in content_type else ".jpg"
    filename = f"{i+1:03d}{ext}"
    (ASSETS / filename).write_bytes(body)
    built.append([category, name, price, "https://deebong.github.io/POS-v3-staging/industry-preview/assets/cosmetics/" + filename])
OUT.write_text("export const cosmeticsCatalog = " + json.dumps(built, ensure_ascii=False, separators=(",",":")) + ";\n", encoding="utf-8")
print(f"Saved {len(built)} matched cosmetics photos and catalog entries")
