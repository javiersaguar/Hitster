# /// script
# requires-python = ">=3.12"
# dependencies = ["pyarrow"]
# ///
"""Vincula grabaciones con identificadores de YouTube a partir de índices de metadatos."""
import argparse
from collections import Counter, defaultdict
import csv
from dataclasses import dataclass
import io
import json
import math
from pathlib import Path
import re
import sqlite3
import tarfile
import tempfile
import unicodedata
from urllib.parse import parse_qs, urlencode, urlsplit
import zipfile

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

LAION = "https://huggingface.co/datasets/laion/LAION-DISCO-12M"
WIKIDATA = "https://huggingface.co/datasets/akbargherbal/youtube-music-hits"
SPOTIFY_YOUTUBE = "https://www.kaggle.com/datasets/salvatorerastelli/spotify-and-youtube"
MUSICBRAINZ = "https://musicbrainz.org/"
ID = re.compile(r"[A-Za-z0-9_-]{11}")
DISPLAY = re.compile(r"\s*(?:\(|\[|-|–|—)\s*(?:(?:the\s+)?official\s+(?:music\s+)?(?:video|audio)|lyrics?(?:\s+video)?|video oficial|audio oficial|visualizer|(?:digital(?:ly)? )?remaster(?:ed)?(?: \d{4})?|\d{4} remaster(?:ed)?|radio edit|single version|mono(?: version)?|stereo(?: version)?)(?:\)|\])?\s*$", re.I)
FEAT = re.compile(r"\s*(?:\(|\[)?\s+\b(?:feat\.?|featuring|ft\.?)\s+.+$", re.I)
EXCLUDE = re.compile(r"(?:\(|\[|\s[-–—]\s)\s*(?:live\b|en vivo\b|en directo\b|acoustic version|unplugged|karaoke|cover\b|tribute\b|alternate take|re-recorded|sped up|slowed|remix\b)", re.I)
EXCLUDE_ALBUM = re.compile(r"\bk[aà]raoke\b|\btribute to\b|\blive (?:at|from|in)\b|\ben directo\b|\ben vivo\b", re.I)
ARTIST_SPLIT = re.compile(r"\s+(?:and|y|con|with|featuring|feat\.?|ft\.?|x)\s+|\s*[&,;/+]\s*", re.I)
FIELDS = {
    "youtube_url": "TEXT",
    "youtube_video_id": "TEXT",
    "youtube_source": "TEXT",
    "youtube_status": "TEXT",
    "youtube_match": "TEXT",
    "youtube_title": "TEXT",
    "youtube_artist": "TEXT",
}


def norm(value):
    return "".join(char for char in unicodedata.normalize("NFKD", value.casefold()) if char.isalnum())


def core_title(value):
    previous = value.strip()
    while clean := DISPLAY.sub("", previous).strip():
        if clean == previous:
            return FEAT.sub("", clean)
        previous = clean
    return value


def title_keys(value):
    key = norm(core_title(value))
    sans_article = norm(re.sub(r"^(?:the|el|la)\s+", "", core_title(value), flags=re.I))
    return {key, sans_article} - {""}


def artist_key(value):
    return norm(re.sub(r"^(?:the|los|las)\s+", "", value.strip(), flags=re.I))


def artists_split(value):
    return {artist_key(x) for x in ARTIST_SPLIT.split(value) if artist_key(x)}


def video_id(value):
    if ID.fullmatch(value):
        return value
    url = urlsplit(value)
    if url.hostname in ("youtu.be", "www.youtu.be"):
        candidate = url.path.strip("/")
    elif url.hostname in ("www.youtube.com", "youtube.com", "m.youtube.com", "music.youtube.com"):
        candidate = parse_qs(url.query).get("v", [""])[0]
    else:
        return ""
    return candidate if ID.fullmatch(candidate) else ""


def read_csv(path):
    with path.open(newline="", encoding="utf-8-sig") as file:
        return list(csv.DictReader(file))


def write_csv(path, fields, rows):
    with path.open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


@dataclass(frozen=True)
class Candidate:
    identifier: str
    title: str
    artists: tuple[str, ...]
    source: str
    points: float
    match: str
    status: str


class Matcher:
    def __init__(self, tracks):
        self.by_title = defaultdict(list)
        self.by_mbid = defaultdict(list)
        self.results = defaultdict(dict)
        for track in tracks:
            for title in title_keys(track["title"]):
                self.by_title[title].append(track)
            if track.get("recording_mbid"):
                self.by_mbid[track["recording_mbid"]].append(track)

    def store(self, track, candidate):
        results = self.results[track["familyId"]]
        previous = results.get(candidate.identifier)
        if previous is None or candidate.points > previous.points:
            results[candidate.identifier] = candidate

    def inspect(self, value, title, artists, source, mass=0, album="", duration=None, official=False):
        identifier = video_id(value)
        if not identifier or not artists or not title or (duration is not None and not 20 <= duration <= 1800):
            return
        if EXCLUDE_ALBUM.search(album or ""):
            return
        variants = title_keys(title)
        joined = artist_key(" ".join(artists))
        names = {artist_key(name) for name in artists}
        name_parts = set().union(*(artists_split(name) for name in artists))
        for variant in variants:
            for track in self.by_title.get(variant, []):
                if EXCLUDE.search(title) and not EXCLUDE.search(track["title"]):
                    continue
                full = artist_key(track["artist"])
                parts = artists_split(track["artist"])
                if full in names or full == joined or (parts and parts == name_parts):
                    confidence, match = 24, "título y artista"
                elif len(parts) > 1 and len(name_parts) == 1 and bool(parts.intersection(name_parts)):
                    if artist_key(ARTIST_SPLIT.split(track["artist"], maxsplit=1)[0]) not in names:
                        continue
                    confidence, match = 11, "título y artista principal"
                elif len(parts) == 1 and artists and full == artist_key(artists[0]):
                    confidence, match = 11, "título y artista principal"
                else:
                    continue
                points = mass + confidence + (5 if norm(track["title"]) == norm(title) else 0)
                status = "fuente oficial indexada" if official and match == "título y artista" else "coincidencia indexada"
                self.store(track, Candidate(identifier, title, tuple(artists), source, points, match, status))


def arrow_key(values):
    stripped = pc.utf8_lower(pc.utf8_normalize(values, form="NFKD"))
    return pc.replace_substring_regex(stripped, r"[^\p{L}\p{N}]", "")


def laion(path, matcher):
    file = pq.ParquetFile(path)
    keys = pa.array(list(matcher.by_title))
    columns = ["song_id", "title", "artist_names", "views", "album_name", "duration"]
    for batch in file.iter_batches(batch_size=65536, columns=columns):
        titles = batch.column("title")
        base = pc.replace_substring_regex(titles, r"(?i)\s*(?:\([^()]*\)|\[[^\[\]]*\])\s*$", "")
        variants = pc.replace_substring_regex(base, r"(?i)^(?:the|el|la)\s+", "")
        mask = pc.or_(
            pc.or_(pc.is_in(arrow_key(titles), value_set=keys), pc.is_in(arrow_key(base), value_set=keys)),
            pc.is_in(arrow_key(variants), value_set=keys),
        )
        for row in batch.filter(mask).to_pylist():
            views = re.sub(r"[^0-9]", "", row["views"] or "")
            popularity = math.log10(max(1, int(views))) if views else 0
            matcher.inspect(
                row["song_id"], row["title"], row["artist_names"], LAION,
                mass=52 + min(popularity, 10), duration=row["duration"], album=row["album_name"],
            )


def wikidata(path, matcher):
    data = pq.read_table(path, columns=["youtubeId", "itemLabel", "performerLabel"])
    for row in data.to_pylist():
        if row["youtubeId"] and row["itemLabel"] and row["performerLabel"]:
            matcher.inspect(row["youtubeId"], row["itemLabel"], [row["performerLabel"]], WIKIDATA, mass=51)


def spotify(path, matcher):
    with zipfile.ZipFile(path) as archive:
        name = next(entry for entry in archive.namelist() if entry.lower().endswith(".csv"))
        with io.TextIOWrapper(archive.open(name), encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                if not (row.get("Url_youtube") and row.get("Track") and row.get("Artist")):
                    continue
                if EXCLUDE.search(row.get("Title", "")):
                    continue
                official = row.get("official_video", "").casefold() == "true"
                licensed = row.get("Licensed", "").casefold() == "true"
                if official or licensed:
                    matcher.inspect(row["Url_youtube"], row["Track"], [row["Artist"]], SPOTIFY_YOUTUBE,
                                    mass=61 + 5 * official, album=row.get("Album"), official=official)


def musicbrainz(path, matcher):
    with tarfile.open(path, "r|xz") as archive:
        for entry in archive:
            if entry.name != "mbdump/recording":
                continue
            for line in archive.extractfile(entry):
                if b"youtube.com/" not in line and b"youtu.be/" not in line:
                    continue
                record = json.loads(line)
                for relation in record.get("relations", ()):
                    link = (relation.get("url") or {}).get("resource", "")
                    identifier = video_id(link)
                    if not identifier or EXCLUDE.search(record.get("disambiguation", "")):
                        continue
                    artists = [part["name"] for part in record.get("artist-credit", ()) if part.get("name")]
                    exact = matcher.by_mbid.get(record["id"], ())
                    for track in exact:
                        candidate = Candidate(identifier, record["title"], tuple(artists), MUSICBRAINZ,
                                              110, "MBID de grabación", "coincidencia indexada")
                        matcher.store(track, candidate)
                    if not exact:
                        matcher.inspect(identifier, record["title"], artists, MUSICBRAINZ, mass=58)


def manual(path, matcher):
    for row in read_csv(path):
        url = row["url"]
        if not video_id(url) or not row["artist"] or not row["title"]:
            continue
        matcher.inspect(url, row["title"], [row["artist"]], "YouTube, búsqueda pública", mass=76,
                        official=row.get("official", "") in {"1", "true", "sí"})


def export(path, database, report, tracks, matcher):
    taken = set()
    resolved = {}
    ranked = sorted(
        ((max(options.values(), key=lambda x: x.points).points, family, options)
         for family, options in matcher.results.items() if options),
        key=lambda item: (-item[0], item[1]),
    )
    for _, family, options in ranked:
        candidate = next((x for x in sorted(options.values(), key=lambda x: (-x.points, x.identifier))
                          if x.identifier not in taken), None)
        if candidate:
            resolved[family] = candidate
            taken.add(candidate.identifier)

    output = []
    pending = []
    for track in tracks:
        candidate = resolved.get(track["familyId"])
        fields = dict.fromkeys(FIELDS, "")
        if candidate:
            fields.update(
                youtube_url=f"https://www.youtube.com/watch?v={candidate.identifier}",
                youtube_video_id=candidate.identifier, youtube_source=candidate.source,
                youtube_status=candidate.status, youtube_match=candidate.match, youtube_title=candidate.title,
                youtube_artist=" / ".join(candidate.artists),
            )
        else:
            fields["youtube_status"] = "pendiente"
            pending.append({
                "familyId": track["familyId"], "artist": track["artist"], "title": track["title"],
                "year": track["year"], "buscar": "https://www.youtube.com/results?" +
                urlencode({"search_query": f'{track["artist"]} {track["title"]} audio oficial'}),
            })
        output.append(track | fields)

    identifiers = {track["familyId"] for track in tracks}
    if database:
        if not database.is_file():
            raise ValueError(f"No existe la base de datos actual: {database}")
        with sqlite3.connect(database) as db:
            if {row[0] for row in db.execute("SELECT familyId FROM familia_candidata")} != identifiers:
                raise ValueError("El CSV y la base de datos contienen catálogos diferentes.")
            known = {row[1] for row in db.execute("PRAGMA table_info(familia_candidata)")}
            for name, kind in FIELDS.items():
                if name not in known:
                    db.execute(f"ALTER TABLE familia_candidata ADD COLUMN {name} {kind}")
            statement = ", ".join(f"{name} = ?" for name in FIELDS)
            db.executemany(f"UPDATE familia_candidata SET {statement} WHERE familyId = ?",
                           [(*[row[name] or None for name in FIELDS], row["familyId"]) for row in output])
            db.execute("CREATE UNIQUE INDEX IF NOT EXISTS unique_youtube_video ON familia_candidata(youtube_video_id)")

    with tempfile.TemporaryDirectory(prefix="youtube-", dir=path.parent) as temp:
        staging = Path(temp) / path.name
        write_csv(staging, output[0].keys(), output)
        staging.replace(path)
    write_csv(path.with_name("youtube-pendientes.csv"), ["familyId", "artist", "title", "year", "buscar"], pending)
    summary = {
        "catálogo": len(tracks), "enlaces": len(resolved), "pendientes": len(pending),
        "fuentes": Counter(item.source for item in resolved.values()),
        "estado": Counter(row["youtube_status"] for row in output),
        "pendientes_por_década": Counter(int(row["year"]) // 10 * 10 for row in pending),
        "observaciones": "Coincidencia de metadatos. La disponibilidad de cada vídeo y sus permisos de reproducción pueden cambiar.",
        "atribución": {LAION: "LAION-DISCO-12M, Apache-2.0.", WIKIDATA: "Wikidata vía akbargherbal.",
                        SPOTIFY_YOUTUBE: "Spotify and Youtube, salvatorerastelli."},
    }
    report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps(summary, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--database", type=Path)
    parser.add_argument("--laion", type=Path, nargs="*", default=[])
    parser.add_argument("--wikidata", type=Path)
    parser.add_argument("--spotify", type=Path)
    parser.add_argument("--musicbrainz", type=Path)
    parser.add_argument("--manual", type=Path)
    args = parser.parse_args()
    tracks = read_csv(args.catalog)
    if not tracks:
        parser.error("El catálogo está vacío.")
    matcher = Matcher(tracks)
    for shard in args.laion:
        laion(shard, matcher)
        print(f"{shard.name}: {len(matcher.results)} familias con candidatos", flush=True)
    for path, loader in [(args.wikidata, wikidata), (args.spotify, spotify), (args.musicbrainz, musicbrainz), (args.manual, manual)]:
        if path:
            loader(path, matcher)
            print(f"{path.name}: {len(matcher.results)} familias con candidatos", flush=True)
    if not matcher.results:
        parser.error("No se encontró ninguna coincidencia. Se conserva el catálogo.")
    export(args.catalog, args.database, args.catalog.with_name("informe-youtube.json"), tracks, matcher)


if __name__ == "__main__":
    main()
