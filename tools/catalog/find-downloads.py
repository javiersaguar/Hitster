"""Coteja títulos con la tienda española y exporta fichas de compra, sin abrir los adelantos."""
import argparse
import csv
import json
from pathlib import Path
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

STORE = "https://itunes.apple.com/search"
FORBIDDEN_VERSION = re.compile(r"\b(live|alternate(?: take)?|alt take|re-record(?:ed|ing)?|karaoke|tribute|remix|sped up|demo|instrumental version)\b", re.I)
EDITION = re.compile(r"\s*\((?:[^)]*\b)?(?:remaster(?:ed)?|stereo|mono|single version|original recording)(?:[^)]*)\)\s*", re.I)
FIELDS = [
    "artistName", "trackName", "collectionName", "trackId", "trackViewUrl", "releaseDate",
    "currency", "trackPrice", "trackTimeMillis", "trackExplicitness",
]


def norm(value):
    return "".join(char for char in unicodedata.normalize("NFKD", value.casefold()) if char.isalnum())


def normal_title(value):
    compact = EDITION.sub("", value)
    return norm(re.sub(r"^the\s+", "", compact, flags=re.I))


def normal_artist(value):
    return norm(re.sub(r"^the\s+", "", value.replace(" and ", " & "), flags=re.I))


def checked_url(value):
    parsed = urlsplit(value)
    return parsed.scheme == "https" and parsed.hostname == "music.apple.com" and parsed.path.startswith("/es/")


def query(term, cache):
    if term in cache:
        return cache[term]
    url = STORE + "?" + urlencode({"term": term, "country": "ES", "media": "music", "entity": "song", "limit": 35})
    for attempt in range(3):
        time.sleep(3.35)
        try:
            request = Request(url, headers={"User-Agent": "HitsterCatalog/0.1 (+https://github.com/javiersaguar/Hitster)"})
            with urlopen(request, timeout=16) as response:
                data = json.load(response)["results"]
            cache[term] = [{key: value.get(key) for key in FIELDS} for value in data if value.get("trackId")]
            return cache[term]
        except (HTTPError, URLError, TimeoutError) as error:
            if attempt == 2:
                raise
            delay = error.headers.get("Retry-After", "4") if isinstance(error, HTTPError) else "4"
            time.sleep(int(delay) if delay.isdigit() else 4)
    return []


def alternatives(track, payload, reference=None):
    artist = normal_artist(track["artist"])
    title = normal_title(track["title"])
    good = []
    for row in payload:
        offered_artist = row.get("artistName") or ""
        offered_title = row.get("trackName") or ""
        edition = row.get("collectionName") or ""
        link = row.get("trackViewUrl") or ""
        price = row.get("trackPrice")
        if (normal_artist(offered_artist) != artist or normal_title(offered_title) != title
                or FORBIDDEN_VERSION.search(offered_title)
                or re.search(r"\b(?:re-recorded|karaoke|tribute to)\b", edition, re.I)
                or not checked_url(link) or row.get("currency") != "EUR"
                or not isinstance(price, (float, int)) or price < 0
                or (row.get("trackTimeMillis") or 0) < 20_000):
            continue
        good.append(row)

    def preference(row):
        date = row.get("releaseDate") or ""
        year_text = date[:4]
        year = int(year_text) if year_text.isdigit() else 9999
        expected = int(reference["year"] if reference else track["year"])
        hint = norm(reference["edition"]) if reference else ""
        wanted = hint and hint in norm(row["trackName"] + (row.get("collectionName") or ""))
        return (not wanted, abs(year - expected), bool(EDITION.search(row["trackName"])), row["trackPrice"], row["trackId"])

    return sorted(good, key=preference)


def build_row(rank, song, matches, reference=None, error=""):
    best = matches[0] if matches else {}
    return {
        "orden": rank, "familyId": song["familyId"], "artista": song["artist"], "cancion": song["title"],
        "ano_catalogo": song["year"], "fuente_ano_catalogo": song["year_source"],
        "ano_de_referencia": reference["year"] if reference else "",
        "fuente_referencia": reference["source"] if reference else "",
        "edicion_a_buscar": reference["edition"] if reference else "",
        "estado_tienda": "oferta encontrada" if best else "búsqueda aplazada" if error else "sin coincidencia exacta",
        "titulo_tienda": best.get("trackName", ""), "artista_tienda": best.get("artistName", ""),
        "edicion_tienda": best.get("collectionName", ""), "fecha_tienda": best.get("releaseDate", ""),
        "duracion_ms": best.get("trackTimeMillis", ""), "precio_eur": best.get("trackPrice", ""),
        "ficha_itunes_es": best.get("trackViewUrl", ""), "id_itunes": best.get("trackId", ""),
        "otras_ediciones": " | ".join(x["trackViewUrl"] for x in matches[1:4]),

        "estado_audio": "pendiente de archivo completo",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--years", type=Path)
    parser.add_argument("--limit", type=int, default=40)
    parser.add_argument("--offset", type=int, default=0)
    args = parser.parse_args()
    if args.limit < 1 or args.offset < 0:
        parser.error("Indica un tamaño de lote positivo y un inicio no negativo.")
    with args.catalog.open(newline="", encoding="utf-8-sig") as handle:
        songs = list(csv.DictReader(handle))[args.offset:args.offset + args.limit]
    if not songs:
        parser.error("No hay candidatos en el intervalo indicado.")
    args.cache.parent.mkdir(parents=True, exist_ok=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    cache = json.loads(args.cache.read_text()) if args.cache.exists() else {}
    references = {}
    if args.years:
        with args.years.open(newline="", encoding="utf-8-sig") as file:
            references = {(normal_artist(row["artist"]), normal_title(row["title"])): row for row in csv.DictReader(file)}
    output = []
    for rank, song in enumerate(songs, start=args.offset + 1):
        reference = references.get((normal_artist(song["artist"]), normal_title(song["title"])))
        try:
            term = f'{song["artist"]} {song["title"]}'
            matches = alternatives(song, query(term, cache), reference)
            if not matches and (key := EDITION.sub("", song["title"])) != song["title"]:
                matches = alternatives(song, query(f'{song["artist"]} {key}', cache), reference)
            row = build_row(rank, song, matches, reference)
        except (HTTPError, URLError, TimeoutError) as error:
            print(f"{rank} · Búsqueda aplazada: {error}", flush=True)
            row = build_row(rank, song, [], reference, str(error))
        output.append(row)
        args.cache.write_text(json.dumps(cache, ensure_ascii=False))
        print(f'{rank:>2} · {song["artist"]} — {song["title"]} · {row["estado_tienda"]}', flush=True)

    with args.output.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=output[0].keys())
        writer.writeheader()
        writer.writerows(output)
    found = [row for row in output if row["ficha_itunes_es"]]
    price = sum(float(row["precio_eur"]) for row in found)
    print(f"{len(found)}/{len(output)} ofertas. Precio orientativo de esas ofertas: {price:.2f} EUR.")


if __name__ == "__main__":
    main()
