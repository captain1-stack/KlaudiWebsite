"""Submit only approved public Klaudi pages after verifying production."""
import argparse
import json
import re
import subprocess
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

HOST = "klaudi.app"
ORIGIN = "https://" + HOST
KEY = "3431de3a53a47a6ae89fdb2a3091524c"
KEY_PATH = KEY + ".txt"
DEPLOY_PATH = "indexnow-deploy-version.txt"
APPROVED = {
    "/": "index.html",
    "/faq.html": "faq.html",
    "/vergleich.html": "vergleich.html",
    "/presse.html": "presse.html",
    "/kontakt.html": "kontakt.html",
    "/agb.html": "agb.html",
    "/datenschutz.html": "datenschutz.html",
    "/impressum.html": "impressum.html",
    "/widerrufsbelehrung.html": "widerrufsbelehrung.html",
}
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonicals = []
        self.noindex = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and "canonical" in (attrs.get("rel") or "").lower().split():
            self.canonicals.append(attrs.get("href"))
        if tag == "meta" and (attrs.get("name") or "").lower() in {"robots", "bingbot"}:
            self.noindex |= bool(re.search(r"\b(noindex|none)\b", attrs.get("content") or "", re.I))


def validate_html(body, url):
    head = Head()
    head.feed(body.decode("utf-8-sig"))
    if head.noindex or head.canonicals != [url]:
        raise ValueError(f"Not an indexable canonical page: {url}")


def approved_urls():
    urls = {e.text.strip() for e in ET.parse("sitemap.xml").findall("s:url/s:loc", NS) if e.text}
    result = {}
    for path, file in APPROVED.items():
        url = ORIGIN + path
        if url in urls:
            validate_html(Path(file).read_bytes(), url)
            result[url] = file
    return result


def select_urls(pages, changed, all_pages=False):
    if all_pages or KEY_PATH in changed or "netlify.toml" in changed:
        return list(pages)
    return [url for url, file in pages.items() if file in changed]


def get(url, check_indexable=True):
    request = urllib.request.Request(url, headers={"User-Agent": "Klaudi-IndexNow/1.0", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(request, timeout=15) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError(f"Unexpected redirect/status: {url}")
        if check_indexable and re.search(r"\b(noindex|none)\b", response.headers.get("X-Robots-Tag", ""), re.I):
            raise ValueError(f"X-Robots-Tag prohibits indexing: {url}")
        return response.read()


def verify_version(expected_commit):
    marker = f"{ORIGIN}/{DEPLOY_PATH}?commit={expected_commit}"
    if get(marker, check_indexable=False).decode("utf-8-sig").strip() != expected_commit:
        raise ValueError("Production deploy version does not match the current commit")


def verify_live(urls, expected_commit):
    verify_version(expected_commit)
    if get(f"{ORIGIN}/{KEY_PATH}").decode("utf-8-sig").strip() != KEY:
        raise ValueError("Production ownership key not available")
    live_sitemap = ET.fromstring(get(f"{ORIGIN}/sitemap.xml"))
    live_urls = {e.text.strip() for e in live_sitemap.findall("s:url/s:loc", NS) if e.text}
    for url in urls:
        if url not in live_urls:
            raise ValueError(f"URL missing from live sitemap: {url}")
        validate_html(get(url), url)
    # Guard against a concurrent publication while checking pages.
    verify_version(expected_commit)


def submit(urls):
    payload = json.dumps({"host": HOST, "key": KEY, "keyLocation": f"{ORIGIN}/{KEY_PATH}", "urlList": urls}).encode()
    request = urllib.request.Request("https://api.indexnow.org/indexnow", data=payload, headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": "Klaudi-IndexNow/1.0"}, method="POST")
    with urllib.request.urlopen(request, timeout=30) as response:
        if response.status not in (200, 202):
            raise RuntimeError(f"Unexpected IndexNow response: {response.status}")
        print(f"IndexNow HTTP {response.status}: {len(urls)} URL(s) submitted; indexing is not guaranteed.")


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    pages = approved_urls()
    if Path(KEY_PATH).read_text().strip() != KEY:
        raise ValueError("Repository key does not match")
    changed = set()
    if args.before and not args.all:
        if not re.fullmatch(r"[a-f0-9]{40}", args.before):
            raise ValueError("Invalid previous commit")
        changed = set(git("diff", "--name-only", args.before, "HEAD").splitlines())
    urls = select_urls(pages, changed, args.all)
    print("Selected URLs:", *urls, sep="\n")
    if args.dry_run or not urls:
        return
    expected_commit = git("rev-parse", "HEAD")
    for attempt in range(12):
        try:
            verify_live(urls, expected_commit)
            break
        except (OSError, ValueError, ET.ParseError) as error:
            print(f"Waiting for the live deployment ({attempt + 1}/12): {error}", flush=True)
            if attempt == 11:
                raise
            time.sleep(20)
    # A newer production commit must run its own submission, not submit from a stale job.
    if git("ls-remote", "origin", "refs/heads/master").split()[0] != expected_commit:
        raise RuntimeError("Production branch moved; refusing stale submission")
    submit(urls)


if __name__ == "__main__":
    main()
