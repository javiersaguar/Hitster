# /// script
# requires-python = ">=3.12"
# dependencies = ["pyarrow"]
# ///
"""Contrasta en MusicBrainz el origen de artistas presentes en listas de España."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import pyarrow.parquet as pq

ENDPOINT = "https://musicbrainz.org/ws/2/artist/"
USER_AGENT = "HitsterCatalog/0.1 (+https://github.com/javiersaguar/Hitster)"


def name_main(value):
    return re.split(r"\s+(?:featuring|feat\.?|ft\.?)\s+|\s*[/,]\s*", value, maxsplit=1, flags=re.I)[0].strip()


def key(value):
    return "".join(char for char in unicodedata.normalize("NFKD", name_main(value).casefold()) if char.isalnum())


def candidates(root):
    counts = Counter()
    for file, field in [("los40.csv", "Artista"), ("promusicae.csv", "artist")]:
        with (root / file).open(newline="", encoding="utf-8-sig") as handle:
            counts.update(name_main(row[field]) for row in csv.DictReader(handle) if row[field])
    table = pq.read_table(root / "chart-research.parquet", columns=["artist", "countries", "lang"])
    counts.update(name_main(row["artist"]) for row in table.to_pylist() if row["lang"] == "es" or "Spain" in (row["countries"] or ""))
    seen = set()
    for name, _ in counts.most_common():
        if normalized := key(name):
            if normalized not in seen:
                seen.add(normalized)
                yield name


def fetch(items, country):
    terms = [f'artist:"{name.replace(chr(34), "").replace(chr(92), "")}"' for name in items]
    query = " OR ".join(terms)
    if country:
        query = f"country:{country} AND ({query})"
    query_url = ENDPOINT + "?" + urlencode({"query": query, "fmt": "json", "limit": 100})
    for attempt in range(3):
        time.sleep(1.15)
        try:
            request = Request(query_url, headers={"User-Agent": USER_AGENT})
            with urlopen(request, timeout=16) as response:
                return json.load(response)["artists"]
        except (HTTPError, URLError, TimeoutError) as error:
            if attempt == 2:
                raise
            delay = int(error.headers.get("Retry-After", "3")) if isinstance(error, HTTPError) and (error.headers.get("Retry-After", "3")).isdigit() else 3
            time.sleep(max(delay, 1 << attempt))
    return []


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    parser.add_argument("--limit", type=int, default=1600)
    args = parser.parse_args()
    file = args.sources / "artist-api.json"
    progress = json.loads(file.read_text()) if file.exists() else {"artists": {}, "checked": []}
    by_name = progress["artists"]
    checked = set(progress["checked"])
    names = [name for name in list(candidates(args.sources))[:args.limit] if key(name) not in checked]

    for index in range(0, len(names), 16):
        batch = names[index:index + 16]
        expected = {key(name) for name in batch}
        try:
            artists = fetch(batch, "ES")
        except (HTTPError, URLError, TimeoutError) as error:
            print(f"Búsqueda aplazada: {error}", flush=True)
            continue
        for artist in artists:
            if artist.get("country") != "ES":
                continue
            aliases = [artist["name"], *(alias["name"] for alias in artist.get("aliases", []))]
            hits = expected.intersection(map(key, aliases))
            for hit in hits:
                priority = sum(tag.get("count", 0) for tag in artist.get("tags", []))
                if hit not in by_name or priority > by_name[hit]["priority"]:
                    by_name[hit] = {"id": artist["id"], "country": "ES", "tags": artist.get("tags", []), "priority": priority}
        checked.update(expected)
        progress["checked"] = sorted(checked)
        temporary = file.with_suffix(".tmp")
        temporary.write_text(json.dumps(progress, ensure_ascii=False))
        temporary.replace(file)
        if index % 160 == 0:
            print(f"{len(checked)} nombres contrastados, {len(by_name)} asociados a España", flush=True)

    print(f"{len(checked)} nombres contrastados, {len(by_name)} asociados a España", flush=True)


if __name__ == "__main__":
    main()
