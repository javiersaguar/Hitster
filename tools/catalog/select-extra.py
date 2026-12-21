# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas", "pyreadr", "pyarrow", "orjson", "scipy", "numpy"]
# ///
"""Elige canciones nuevas, el mismo número por año, que no estén ya en un catálogo existente."""
import argparse
from collections import Counter
import csv
from difflib import SequenceMatcher
import importlib.util
import json
from pathlib import Path
import re

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import lil_matrix

spec = importlib.util.spec_from_file_location("library", Path(__file__).with_name("select-library.py"))
library = importlib.util.module_from_spec(spec)
spec.loader.exec_module(library)


SUFFIX = re.compile(r"\s*[(\[].*$|\s+-\s+.*$")
ARTISTS = re.compile(r"\s*(?:,|&|/|\+|\bfeat\.?|\bfeaturing\b|\bft\.?|\bwith\b|\bcon\b|\bx\b|\by\b|\band\b)\s*", re.I)


def loose(title, artist):
    """Título sin versiones ni colaboraciones y cada artista por separado, para cazar duplicados mal escritos."""
    core = library.norm(SUFFIX.sub("", title)) or library.norm(title)
    parts = (re.sub(r"^the\s+", "", part.strip(), flags=re.I) for part in ARTISTS.split(artist))
    return core, {name for part in parts if (name := library.norm(part))}


def same_artist(names, other):
    """«Steve Miller Band» y «The Steve Miller Band», «Rita Lee» y «Rita Lee y Roberto», o una errata como «Withney»."""
    return any(a == b or (min(len(a), len(b)) >= 4 and (a in b or b in a or SequenceMatcher(None, a, b).ratio() >= 0.85))
               for a in names for b in other)


class Seen:
    def __init__(self):
        self.titles = {}

    def has(self, title, artist):
        core, names = loose(title, artist)
        return any(same_artist(names, other) for other in self.titles.get(core, []))

    def add(self, title, artist):
        core, names = loose(title, artist)
        self.titles.setdefault(core, []).append(names)


def year_targets(pool, first, last, total):
    years = list(range(first, last + 1))
    availability = Counter(song.year for song in pool)
    annual, rest = divmod(total, len(years))
    targets = {year: min(availability[year], annual + (i >= len(years) - rest)) for i, year in enumerate(years)}
    shortage = total - sum(targets.values())
    while shortage:
        room = [year for year in years if targets[year] < availability[year]]
        if not room:
            raise ValueError(f"Faltan candidatos: {shortage} sin cubrir.")
        targets[min(room, key=lambda y: targets[y])] += 1
        shortage -= 1
    return targets


def choose(pool, targets, total):
    """Misma optimización que el catálogo principal, con las cuotas a escala."""
    scale = total / 5000
    groups = [
        (round(1250 * scale), lambda song: song.artist_country == "ES"),
        (round(2000 * scale), lambda song: song.language == "es"),
        *((round(count * scale), lambda song, genre=genre: song.genre == genre) for genre, count in library.GENRES.items()),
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
        bounds=Bounds(0, [1] * count + [total] * (variables - count)),
        constraints=LinearConstraint(matrix.tocsr(), goals, goals),
        options={"time_limit": 60, "mip_rel_gap": 0.002},
    )
    if result.x is None:
        raise RuntimeError(f"No se encontró una selección: {result.message}")
    selected = [song for i, song in enumerate(pool) if result.x[i] > 0.5]
    if Counter(song.year for song in selected) != targets:
        raise RuntimeError("La selección no respetó las cuotas de años.")
    return sorted(selected, key=lambda item: (item.year, -item.score, item.artist, item.title))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--exclude", type=Path, required=True, help="CSV del catálogo actual")
    parser.add_argument("--output", type=Path, required=True, help="CSV que se genera")
    parser.add_argument("--from", dest="first", type=int, default=1980)
    parser.add_argument("--to", dest="last", type=int, default=2020)
    parser.add_argument("--total", type=int, default=2000)
    args = parser.parse_args()

    with args.exclude.open(newline="", encoding="utf-8-sig") as file:
        current = list(csv.DictReader(file))
    existing = {row["familyId"] for row in current}
    seen = Seen()
    for row in current:
        seen.add(row["title"], row["artist"])
    pool = library.candidates(args.sources)
    pool = {key: song for key, song in pool.items()
            if song.first_chart >= args.first and library.family_id(song.title, song.artist) not in existing
            and not seen.has(song.title, song.artist)}
    print(f"{len(pool):,} candidatos nuevos desde {args.first}", flush=True)
    library.enrich(args.sources, pool)
    eligible = []
    ranked = sorted((song for song in pool.values() if args.first <= song.year <= args.last), key=lambda song: -song.score)
    for song in ranked:
        if not seen.has(song.title, song.artist):
            seen.add(song.title, song.artist)
            eligible.append(song)
    targets = year_targets(eligible, args.first, args.last, args.total)
    records = [library.record(song) for song in choose(eligible, targets, args.total)]

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=list(records[0]))
        writer.writeheader()
        writer.writerows(records)
    report = {
        "recuento": len(records),
        "excluidas_por_estar_ya": len(existing),
        "por_año": dict(sorted(Counter(row["year"] for row in records).items())),
        "por_género": Counter(row["genre"] or "por revisar" for row in records),
        "artistas_asociados_a_España": sum(row["artistCountry"] == "ES" for row in records),
        "en_castellano": sum(row["language"] == "es" for row in records),
        "procedencia_del_año": Counter(row["year_source"] for row in records),
        "fuentes": library.LINKS,
    }
    args.output.with_suffix(".json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if key not in {"por_año", "fuentes"}}, ensure_ascii=False))


if __name__ == "__main__":
    main()
