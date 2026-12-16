#!/usr/bin/env python3
"""Keep loopface.app's Garmin Connect IQ rating current.

Fetches LoopFace's averageRating / reviewCount from the public store API and
rewrites index.html:
  - the reviews heading ("5.0" and its aria-label)
  - ratingValue / ratingCount in the AggregateRating JSON-LD

Runs daily from .github/workflows/refresh-ratings.yml, which commits the page
when a number changed. By hand, from the repo root:
  python3 .github/scripts/refresh-ratings.py            # edit index.html
  python3 .github/scripts/refresh-ratings.py --dry-run  # print, change nothing

Anything unexpected (store down, a rating outside 1-5, the review count
falling by more than a few, a page element not found) stops it before it
writes, so a bad answer from the store never reaches the page.
"""
import json, os, re, sys, urllib.request

API = "https://apps.garmin.com/api/appsLibraryExternalServices/api/asw/apps/{}"
STORE_ID = "df1d472a-ffc8-4890-8820-12cee16da2db"   # LoopFace

dry = "--dry-run" in sys.argv
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
path = os.path.join(root, "index.html")

req = urllib.request.Request(API.format(STORE_ID), headers={"User-Agent": "Mozilla/5.0"})
d = json.load(urllib.request.urlopen(req, timeout=20))
avg_raw, n = d.get("averageRating"), d.get("reviewCount")
if not isinstance(n, int) or n < 1 or not isinstance(avg_raw, (int, float)) or not 1 <= avg_raw <= 5:
    sys.exit(f"unexpected rating {avg_raw!r} ({n!r}); nothing written")
avg = f"{avg_raw:.1f}"
print(f"LoopFace {avg} ({n})")
if dry:
    sys.exit(0)

html = open(path, encoding="utf-8").read()
original = html
m = re.search(r'"ratingCount": "(\d+)"', html)
if not m:
    sys.exit("ratingCount not found; nothing written")
if n < int(m.group(1)) - 5:
    sys.exit(f"reviews fell from {m.group(1)} to {n}; nothing written")

def sub1(pattern, repl, label):
    global html
    html, k = re.subn(pattern, repl, html)
    if k != 1:
        sys.exit(f"{label} found {k}x (expected 1); nothing written")

sub1(r'("ratingValue": ")[\d.]+(")', lambda m: m.group(1) + avg + m.group(2), "ratingValue")
sub1(r'("ratingCount": ")\d+(")', lambda m: m.group(1) + str(n) + m.group(2), "ratingCount")
sub1(r'(aria-label="Rated )[\d.]+( out of 5 on the Connect IQ Store")', lambda m: m.group(1) + avg + m.group(2), "reviews aria-label")
sub1(r'(<span class="reviews__score">)[\d.]+(</span>)', lambda m: m.group(1) + avg + m.group(2), "reviews score")

if html == original:
    print("no change")
    sys.exit(0)
open(path, "w", encoding="utf-8").write(html)
print("updated", path)
