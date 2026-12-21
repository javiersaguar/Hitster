# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas", "pyreadr", "pyarrow", "orjson", "scipy", "numpy"]
# ///
"""Selecciona el repertorio familiar y genera CSV y SQLite a partir de metadatos."""
import argparse
import ast
from collections import Counter, defaultdict
import csv
from dataclasses import dataclass, field
import hashlib
import io
import json
import math
from pathlib import Path
import re
import sqlite3
import tarfile
from tempfile import TemporaryDirectory
import zipfile
import unicodedata

import numpy as np
import orjson
import pyarrow.parquet as pq
import pyreadr
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import lil_matrix

PERIODS = {1950: 100, 1960: 200, 1970: 300, 1980: 500, 1990: 700, 2000: 900, 2010: 1200, 2020: 1100}
GENRES = {
    "Pop": 1100, "Rock y alternativo": 1050, "Soul, R&B, funk y disco": 700,
    "Música latina": 550, "Hip-hop, rap y trap": 500, "Electrónica y dance": 500,
    "Jazz, blues, country y folk": 400, "Canción de autor, flamenco y copla": 200,
}
VERSION = re.compile(r"\s*[-(\[]\s*(?:.*?\b)?(?:remaster(?:ed)?|radio edit|single version|album version|sped up|slowed|remix|en directo|live at|live version)\b.*$", re.I)
FEATURE = re.compile(r"\s+(?:featuring|feat\.?|ft\.?)\s+|\s*[/,]\s*", re.I)
SKIP_TITLE = re.compile(r"\b(?:sped up|slowed|nightcore|karaoke|tribute to)\b", re.I)
LANGUAGE = {"spa": "es", "eng": "en", "por": "pt", "fra": "fr", "cat": "ca", "deu": "de", "ita": "it", "jpn": "ja", "kor": "ko"}
HISPANIC = set("ES AR BO CL CO CR CU DO EC GT HN MX NI PA PE PR PY SV UY VE".split())
LINKS = {
    "Billboard": "https://github.com/utdata/rwd-billboard-data/blob/main/data-out/hot-100-current.csv",
    "Tsort": "https://tsort.info/music/faq_spider.htm",
    "LOS40": "https://www.listbase.org/es/music/es-numeros-uno-los40/",
    "Promusicae": "https://www.promusicae.es/listas-anuales/",
    "Listas de streaming": "https://huggingface.co/datasets/DCDCgrupoG/spotify-moral-values-charts",
    "Catálogo histórico de Spotify": "https://www.kaggle.com/datasets/yamaerenay/spotify-dataset-19212020-600k-tracks",
    "MusicBrainz": "https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261219-001001/",
}


def norm(text):
    return "".join(char for char in unicodedata.normalize("NFKD", text.casefold()) if char.isalnum())


def primary(artist):
    return norm(FEATURE.split(artist, maxsplit=1)[0])


def family(title, artist):
    return norm(VERSION.sub("", title)), primary(artist)


def rows(path):
    with path.open(newline="", encoding="utf-8-sig") as file:
        yield from csv.DictReader(file)


def year_from(value):
    match = re.match(r"(19\d{2}|20[0-2]\d)", str(value))
    return int(match.group()) if match else None


@dataclass
class Track:
    title: str
    artist: str
    first_chart: int
    rank: dict = field(default_factory=dict)
    metadata_year: int | None = None
    single_year: int | None = None
    edition_source: str = 'listas de streaming'
    language: str = ""
    countries: str = ""
    artist_country: str = ""
    origin_status: str = ""
    mbid: str = ""
    recording_mbid: str = ""
    single_mbid: str = ""
    genre: str = ""
    esp_rank: bool = False
    language_state: str = ""
    year: int = 0

    @property
    def score(self):
        scores = sorted(self.rank.values(), reverse=True)
        return scores[0] + sum(scores[1:]) * 0.3


def add(pool, source, title, artist, year, rank, in_spain=False, metadata_year=None, lang="", countries=""):
    title = VERSION.sub("", title.strip()).strip()
    artist = artist.strip()
    if not title or not artist or not year or SKIP_TITLE.search(title):
        return
    key = family(title, artist)
    if not all(key):
        return
    track = pool.setdefault(key, Track(title, artist, year))
    if title.isupper() and source == "Promusicae" and len(title) > 3 and not track.rank:
        track.title, track.artist = title.capitalize(), artist.title()
    track.first_chart = min(track.first_chart, year)
    track.rank[source] = max(track.rank.get(source, 0), rank)
    track.esp_rank |= in_spain
    if metadata_year and (not track.metadata_year or metadata_year < track.metadata_year):
        track.metadata_year = metadata_year
    if lang and not track.language:
        track.language = lang
        track.language_state = "fuente"
    if countries:
        track.countries = countries


def candidates(root):
    pool = {}
    for row in rows(root / "billboard.csv"):
        pos = int(row["current_week"])
        weeks = int(row["wks_on_chart"]) if row["wks_on_chart"].isdigit() else 1
        add(pool, "Billboard", row["title"], row["performer"], year_from(row["chart_week"]),
            (101 - pos) * 0.75 + min(weeks, 45) * 0.38)
    historical = next(iter(pyreadr.read_r(str(root / "tsort.rda")).values()))
    for row in historical[historical["type"] == "song"].itertuples():
        if isinstance(row.name, str) and isinstance(row.artist, str) and math.isfinite(row.year):
            value = max(0, row.score) if math.isfinite(row.score) else 0
            notes = str(row.notes)
            in_spain = bool(re.search(r"spain|españa|spanish", notes, re.I))
            add(pool, "Tsort", row.name, row.artist, int(row.year), 18 * math.log1p(value), in_spain)
    for row in rows(root / "los40.csv"):
        match = re.search(r"\b(?:19|20)\d{2}\b", row["Fecha"])
        if match:
            add(pool, "LOS40", row["Cancion"], row["Artista"], int(match.group()), 83, True)

    chart = pq.read_table(root / "chart-research.parquet", columns=[
        "track_name", "artist", "first_chart_date", "release_date", "countries", "peak_rank", "lang", "total_streams",
    ])
    for row in chart.to_pylist():
        regions = row["countries"] or ""
        in_spain = "Spain" in regions.split(";")
        original = year_from(row["release_date"])
        first = year_from(row["first_chart_date"]) or original
        add(pool, "Listas de streaming", row["track_name"], row["artist"], first,
            1.3 * math.log10(max(1, row["total_streams"] or 0)) + (101 - row["peak_rank"]) * 0.44 + (34 if in_spain else 0),
            in_spain, original, row["lang"], regions)
    if (root / "promusicae.csv").exists():
        for row in rows(root / "promusicae.csv"):
            add(pool, "Promusicae", row["title"], row["artist"], int(row["year"]),
                100 - int(row["rank"]) * 0.55, True)
    return pool


def entities(path, kind):
    if not path.exists():
        return
    try:
        with tarfile.open(path, "r|xz") as archive:
            for item in archive:
                if item.name == f"mbdump/{kind}":
                    for line in archive.extractfile(item):
                        yield orjson.loads(line)
                    return
    except (EOFError, tarfile.ReadError, orjson.JSONDecodeError):
        if path.suffix != '.part':
            raise
        print(f"Solo se usaron documentos completos de la descarga parcial {kind}.", flush=True)


def snapshot(root, kind):
    complete = root / f"mb-{kind}.tar.xz"
    return complete if complete.exists() else root / f"mb-{kind}.part"


def genre_for(tags):
    mapping = [
        ("Música latina", r"reggaet[oó]n|salsa|bachata|merengue|cumbia|latin pop|música latina|latin music|vallenato|urbano latino"),
        ("Hip-hop, rap y trap", r"hip hop|hip-hop|rap\b|\btrap\b|grime"),
        ("Canción de autor, flamenco y copla", r"flamenco|copla|nueva canci[oó]n|canci[oó]n de autor|trova"),
        ("Soul, R&B, funk y disco", r"soul|r&b|rhythm and blues|funk\b|\bdisco\b|motown|doo.wop"),
        ("Electrónica y dance", r"electroni[ck]|edm|dance music|techno|house\b|trance|dubstep|drum and bass"),
        ("Jazz, blues, country y folk", r"jazz|blues\b|country\b|bluegrass|folk\b"),
        ("Rock y alternativo", r"rock|punk|metal\b|grunge|indie\b|shoegaze"),
        ("Pop", r"\bpop\b|chanson|easy listening|new wave|bubblegum"),
    ]
    ordered = sorted(tags, key=lambda tag: tag.get("count", 0), reverse=True)
    for tag in ordered:
        if tag.get("count", 1) <= 0:
            continue
        for genre, regex in mapping:
            if re.search(regex, tag["name"].lower()):
                return genre
    return ""


def historical_metadata(root, pool):
    path = root / 'spotify-2021.zip'
    if not path.exists() or not zipfile.is_zipfile(path):
        return
    year_map = {}
    with zipfile.ZipFile(path) as archive:
        names = {Path(name).name: name for name in archive.namelist()}
        if 'tracks.csv' not in names or 'artists.csv' not in names:
            return
        with io.TextIOWrapper(archive.open(names['tracks.csv']), encoding='utf-8-sig', newline='') as file:
            for row in csv.DictReader(file):
                year = year_from(row['release_date'])
                if not year or year < 1950:
                    continue
                artist = ast.literal_eval(row['artists'])
                if not artist:
                    continue
                identity = family(row['name'], artist[0])
                if identity not in pool:
                    continue
                ids = ast.literal_eval(row['id_artists'])
                if ids and (identity not in year_map or year < year_map[identity][0]):
                    year_map[identity] = year, ids[0]
        keys = {artist for _, artist in year_map.values()}
        genres = {}
        with io.TextIOWrapper(archive.open(names['artists.csv']), encoding='utf-8-sig', newline='') as file:
            for row in csv.DictReader(file):
                if row['id'] in keys:
                    genres[row['id']] = genre_for([{'name': tag} for tag in ast.literal_eval(row['genres'])])
    for key, (year, artist) in year_map.items():
        track = pool[key]
        if not track.metadata_year or year < track.metadata_year:
            track.metadata_year = year
            track.edition_source = 'catálogo histórico de Spotify'
        track.genre = track.genre or genres.get(artist, '')


def enrich(root, pool):
    by_artist = defaultdict(list)
    for (_, name), track in pool.items():
        by_artist[name].append(track)

    for recording in entities(root / "mb-recording.tar.xz", "recording"):
        credit = recording.get("artist-credit") or []
        if not credit:
            continue
        artist = credit[0]["artist"]
        names = {primary(credit[0]["name"]), primary(artist["name"])}
        for name in names:
            track = pool.get((norm(VERSION.sub("", recording["title"])), name))
            if not track:
                continue
            track.recording_mbid = track.recording_mbid or recording["id"]
            track.artist_country = track.artist_country or artist.get("country") or ""
            track.mbid = track.mbid or artist["id"]
            track.genre = track.genre or genre_for(recording.get("genres", []) + artist.get("tags", []))
            if not track.language:
                languages = {code for rel in recording.get("relations", []) for code in rel.get("work", {}).get("languages", [])}
                if len(languages) == 1 and (code := LANGUAGE.get(next(iter(languages)))):
                    track.language, track.language_state = code, "fuente"

    cache = root / "artist-index.json"
    if cache.exists():
        artists = json.loads(cache.read_text())
    else:
        artists = {}
        for artist in entities(snapshot(root, "artist"), "artist"):
            names = {primary(artist["name"])}
            names.update(primary(alias["name"]) for alias in artist.get("aliases", []) if alias.get("name"))
            match = names.intersection(by_artist)
            if not match:
                continue
            tags = artist.get("genres", []) + artist.get("tags", [])
            strength = sum(max(0, tag.get("count", 0)) for tag in tags)
            country = artist.get("country") or ""
            for name in match:
                priority = strength * (1 if name == primary(artist["name"]) else 0.7)
                if (name not in artists or priority > artists[name][3]) and (country or tags):
                    artists[name] = country, genre_for(tags), artist["id"], priority
        if artists and snapshot(root, "artist").suffix != ".part":
            cache.write_text(json.dumps(artists, ensure_ascii=False))
    for name, (country, genre, mbid, _) in artists.items():
        for track in by_artist.get(name, []):
            track.artist_country = track.artist_country or country
            track.genre = track.genre or genre
            track.mbid = track.mbid or mbid

    api_cache = root / "artist-api.json"
    if api_cache.exists():
        lookup = json.loads(api_cache.read_text())["artists"]
        for name, artist in lookup.items():
            for track in by_artist.get(name, []):
                track.artist_country = track.artist_country or artist["country"]
                track.mbid = track.mbid or artist["id"]
                track.genre = track.genre or genre_for(artist["tags"])
    editorial = Path(__file__).with_name("artistas-es.txt").read_text(encoding="utf-8").splitlines()
    for name in editorial:
        if name.startswith("#") or not name.strip():
            continue
        for track in by_artist.get(primary(name), []):
            if track.esp_rank and not track.artist_country:
                track.artist_country, track.origin_status = "ES", "editorial"
    historical_metadata(root, pool)

    cache = root / "single-index.json"
    if cache.exists():
        singles = json.loads(cache.read_text())
    else:
        singles = {}
        for group in entities(snapshot(root, "release-group"), "release-group"):
            if group.get("primary-type") != "Single" or "Compilation" in group.get("secondary-types", []):
                continue
            when = year_from(group.get("first-release-date"))
            credit = group.get("artist-credit") or []
            if not when or not credit:
                continue
            for name in {credit[0]["name"], credit[0]["artist"]["name"]}:
                key = family(group["title"], name)
                if key not in pool:
                    continue
                identity = "|".join(key)
                if identity not in singles or singles[identity][0] > when:
                    singles[identity] = when, group["id"]
        if singles and snapshot(root, "release-group").suffix != ".part":
            cache.write_text(json.dumps(singles, ensure_ascii=False))
    for key, track in pool.items():
        if single := singles.get("|".join(key)):
            if track.first_chart - 6 <= single[0] <= track.first_chart + 1 and single[0] >= 1950:
                track.single_year, track.single_mbid = single
        references = [x for x in (track.first_chart, track.metadata_year, track.single_year) if x]
        track.year = min(references)
        if not track.language and track.artist_country in HISPANIC and track.esp_rank:
            track.language, track.language_state = "es", "estimado"


def year_targets(pool):
    availability = Counter(song.year for song in pool)
    result = {}
    for start, count in PERIODS.items():
        years = list(range(start, min(start + 10, 2027)))
        annual, rest = divmod(count, len(years))
        targets = {year: min(availability[year], annual + (i >= len(years) - rest)) for i, year in enumerate(years)}
        shortage = count - sum(targets.values())
        while shortage:
            room = [year for year in years if targets[year] < availability[year]]
            if not room:
                break
            year = min(room, key=lambda y: targets[y])
            targets[year] += 1
            shortage -= 1
        result.update(targets)
    if sum(result.values()) != 5000:
        raise ValueError(f"Faltan candidatos para las cuotas temporales: {result}")
    return result


def choose(pool):
    targets = year_targets(pool)
    groups = [
        (1250, lambda song: song.artist_country == "ES"),
        (2000, lambda song: song.language == "es"),
        *((count, lambda song, genre=genre: song.genre == genre) for genre, count in GENRES.items()),
    ]
    count = len(pool)
    variables = count + 2 * len(groups)
    matrix = lil_matrix((len(targets) + len(groups), variables), dtype=float)
    year_rows = {year: offset for offset, year in enumerate(targets)}
    for index, song in enumerate(pool):
        matrix[year_rows[song.year], index] = 1
        for i, (_, fits) in enumerate(groups, start=len(targets)):
            if fits(song):
                matrix[i, index] = 1
    for i in range(len(groups)):
        matrix[len(targets) + i, count + i * 2] = 1
        matrix[len(targets) + i, count + i * 2 + 1] = -1
    goals = [*targets.values(), *(goal for goal, _ in groups)]
    preferences = [-song.score - (6 if song.esp_rank else 0) - (3 if song.single_mbid else 0) for song in pool]
    deviations = [weight for i in range(len(groups)) for weight in [55 if i < 2 else 32] * 2]
    result = milp(
        c=np.array(preferences + deviations),
        integrality=np.array([1] * count + [0] * (variables - count)),
        bounds=Bounds(0, [1] * count + [5000] * (variables - count)),
        constraints=LinearConstraint(matrix.tocsr(), goals, goals),
        options={"time_limit": 30, "mip_rel_gap": 0.002},
    )
    if result.x is None:
        raise RuntimeError(f"No se encontró una selección: {result.message}")
    selected = [song for i, song in enumerate(pool) if result.x[i] > 0.5]
    if len(selected) != 5000 or Counter(song.year for song in selected) != targets:
        raise RuntimeError("La selección no respetó las cuotas de años.")
    return sorted(selected, key=lambda item: (item.year, -item.score, item.artist, item.title))


def family_id(title, artist):
    return hashlib.sha256("|".join(family(title, artist)).encode()).hexdigest()[:20]


def record(track):
    year_source = "edición candidata MusicBrainz" if track.year == track.single_year else (
        "metadato de edición" if track.year == track.metadata_year else "primera aparición hallada en listas"
    )
    return {
        "familyId": family_id(track.title, track.artist),
        "title": track.title, "artist": track.artist, "year": track.year, "year_source": year_source,
        "edition_source": track.edition_source if track.metadata_year == track.year else "", "genre": track.genre, "language": track.language, "language_status": track.language_state,
        "artistCountry": track.artist_country, "origin_status": track.origin_status or ("MusicBrainz" if track.artist_country else ""), "recording_mbid": track.recording_mbid,
        "artist_mbid": track.mbid, "release_group_mbid": track.single_mbid,
        "sources": " | ".join(sorted(track.rank)), "state": "audio_pendiente",
    }


def export(output, items):
    output.mkdir(parents=True, exist_ok=True)
    records = [record(track) for track in items]
    fields = list(records[0])

    with (output / "catalogo-5000.csv").open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        writer.writerows(records)

    table = "familia_candidata"
    placeholders = ", ".join(["?"] * len(fields))
    with TemporaryDirectory(prefix='seleccion-', dir=output) as temp:
        database = Path(temp) / 'catalogo-5000.sqlite'
        with sqlite3.connect(database) as db:
            db.execute(f"CREATE TABLE IF NOT EXISTS {table} (" + ", ".join(
                f"{name} " + ("INTEGER" if name == "year" else "TEXT") + (" PRIMARY KEY" if name == "familyId" else "") for name in fields
            ) + ")")
            db.execute(f"DELETE FROM {table}")
            db.executemany(f"INSERT INTO {table} ({', '.join(fields)}) VALUES ({placeholders})",
                           [tuple(row[name] for name in fields) for row in records])
            db.execute(f"CREATE INDEX IF NOT EXISTS por_año ON {table}(year)")
        database.replace(output / 'catalogo-5000.sqlite')

    report = {
        "recuento": len(records),
        "por_año": dict(sorted(Counter(row["year"] for row in records).items())),
        "por_década": dict(sorted(Counter(row["year"] // 10 * 10 for row in records).items())),
        "por_género": Counter(row["genre"] or "por revisar" for row in records), "cuotas_género": GENRES,
        "artistas_asociados_a_España": sum(row["artistCountry"] == "ES" for row in records),
        "origen_España_editorial": sum(row["artistCountry"] == "ES" and row["origin_status"] == "editorial" for row in records),
        "castellano_con_fuente": sum(row["language"] == "es" and row["language_status"] == "fuente" for row in records),
        "castellano_estimado": sum(row["language"] == "es" and row["language_status"] == "estimado" for row in records),
        "procedencia_del_año": Counter(row["year_source"] for row in records),
        "fuentes": LINKS,
        "atribución": {
            "Tsort": "Steve Hawtin et al., tsort.info, versión 2-8-0025 en fjodor/tsortmusicr.",
            "Listas de streaming": "DCDCgrupoG, Spotify Moral Values × Charts, CC BY-SA 4.0, DOI 10.57967/hf/10707. Solo metadatos.",
            "LOS40": "ListBase, datos de anexos de Wikipedia en español. Se conservan únicamente metadatos de ranking.",
            "MusicBrainz": "MetaBrainz Foundation, volcado JSON 20261219-001001, CC0.",
        },
    }
    (output / "informe-seleccion.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if key not in {"por_año", "fuentes", "atribución"}}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    pool = candidates(args.sources)
    print(f"{len(pool):,} candidatos iniciales", flush=True)
    enrich(args.sources, pool)
    export(args.output, choose([song for song in pool.values() if 1950 <= song.year <= 2026]))


if __name__ == "__main__":
    main()
