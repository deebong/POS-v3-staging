"""Build first-party photo catalogs from public Shopify storefront feeds.

Titles, variants, prices, and image URLs come from the same product record. The
staging demo stock and transaction history remain fictional. This is not a live
inventory or price feed.
"""
import json
import pathlib
import sys
import urllib.request
from urllib.parse import urlparse, urlsplit, urlunsplit, parse_qsl, urlencode

ROOT = pathlib.Path(__file__).resolve().parents[1]
BASE = ROOT / "industry-preview"
SOURCES = {
    "clothing": [("Levi's", "https://levi.in/products.json?limit=250"), ("Jack & Jones", "https://www.jackjones.in/products.json?limit=250")],
    "wholesale": [("Bestor", "https://bestor.in/products.json?limit=250"), ("Portronics", "https://www.portronics.com/products.json?limit=250")],
    "refurbished": [("ServerDukan", "https://serverdukan.com/products.json?limit=250")],
    "oil": [("Urban Mills", "https://urbanmills.in/products.json?limit=250"), ("Harappa Farms", "https://harappafarms.com/products.json?limit=250")],
    "computer": [("EliteHubs", "https://elitehubs.com/products.json?limit=250"), ("Computech", "https://computechstore.in/products.json?limit=250")],
    "drone": [("Robu", "https://robu.in/products.json?limit=250"), ("UAV Marketplace", "https://www.uavmarketplace.in/products.json?limit=250")],
}
def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; MarvelsDemoCatalog/1.0)"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read(), response.headers.get("Content-Type", "")
def collect(industry):
    rows, seen = [], set()
    for brand, feed in SOURCES[industry]:
        try:
            data, _ = get(feed)
            products = json.loads(data)["products"]
        except Exception as exc:
            print(f"{industry}: skipped {brand}: {exc}", flush=True)
            continue
        print(f"{industry}: {brand} feed contains {len(products)} products", flush=True)
        for product in products:
            title = str(product.get("title") or "").strip()
            if not title or "gift card" in title.lower(): continue
            images = product.get("images") or []
            variants = product.get("variants") or []
            variant = next((v for v in variants if float(v.get("price") or 0) > 0), None)
            if not variant or not images: continue
            featured = variant.get("featured_image") or {}
            if isinstance(featured, str): featured = {"src": featured}
            src = featured.get("src") or images[0].get("src")
            if not src or src in seen or urlparse(src).scheme != "https": continue
            seen.add(src)
            name = brand + " · " + title
            if variant.get("title") not in (None, "Default Title"): name += " · " + str(variant["title"])
            category = str(product.get("product_type") or industry.title()).strip() or industry.title()
            rows.append((category[:48], name[:160], round(float(variant["price"])), src))
    return rows
def build(industry):
    candidates = collect(industry)
    print(f"{industry}: {len(candidates)} unique pictured candidates", flush=True)
    if len(candidates) < 100:
        print(f"{industry}: skipped incomplete catalog (needs 100 unique products)", flush=True)
        return
    assets = BASE / "assets" / industry
    assets.mkdir(parents=True, exist_ok=True)
    output = []
    for category, name, price, src in candidates:
        if len(output) >= 120: break
        try:
            parts = urlsplit(src)
            params = dict(parse_qsl(parts.query)); params["width"] = "360"
            resized = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(params), ""))
            body, content_type = get(resized)
            if not content_type.startswith("image/") or not (1000 < len(body) < 500000): continue
            extension = ".webp" if "webp" in content_type else ".png" if "png" in content_type else ".jpg"
            filename = f"{len(output)+1:03d}{extension}"
            (assets / filename).write_bytes(body)
            output.append([category, name, price, f"https://deebong.github.io/POS-v3-staging/industry-preview/assets/{industry}/{filename}"])
        except Exception as exc:
            print(f"{industry}: skipped photo: {exc}", flush=True)
    if len(output) < 100:
        for file in assets.iterdir(): file.unlink()
        print(f"{industry}: skipped incomplete photos ({len(output)})", flush=True)
        return
    path = BASE / "js" / "data" / f"{industry}-catalog.js"
    path.write_text(f"export const {industry}Catalog = " + json.dumps(output, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"{industry}: published {len(output)} unique matched photos", flush=True)
for category in sys.argv[1:] or SOURCES:
    if category not in SOURCES: raise SystemExit(f"Unknown industry {category}")
    build(category)
