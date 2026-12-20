"""Convierte tablas públicas de Promusicae en un CSV de referencia para el piloto."""
import argparse
import csv
import re
import subprocess
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import urlopen

BASE = "https://www.promusicae.es/"
ANNUAL = re.compile(r'href="(descarga-anual/[^"]*(?:canciones|singles)[^"]*)"', re.I)
WEEKLY = re.compile(r'href="(descarga-semanal/canciones_[^"]+)"', re.I)
YEAR = re.compile(r"(?:19|20)\d{2}")


def fetch(url, target):
    if not target.is_file():
        with urlopen(url, timeout=30) as response:
            content = response.read(10_000_001)
        if len(content) > 10_000_000:
            raise ValueError(f"Tamaño inesperado en {url}")
        target.write_bytes(content)
    return target


def rows_for(pdf, url, year):
    text = subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"], text=True)
    for line in text.splitlines():
        columns = re.split(r"\s{2,}", line.strip())
        if len(columns) < 4 or not re.fullmatch(r"\d{1,3}", columns[0]):
            continue
        rank = int(columns[0])
        if not 1 <= rank <= 100:
            continue
        fields = [value for value in columns[1:] if not re.fullmatch(r"[\d .EReR▲▼●-]+", value)]
        if len(fields) >= 3 and fields[0] and fields[1]:
            yield {"year": year, "rank": rank, "artist": fields[0], "title": fields[1], "source": url}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    charts = {}
    for page, pattern, filename in [
        ("listas-anuales/", ANNUAL, "promusicae-anual.html"),
        ("listas-semanales/", WEEKLY, "promusicae-semanal.html"),
    ]:
        page_html = fetch(urljoin(BASE, page), args.cache / filename).read_text()
        for link in pattern.findall(page_html):
            years = YEAR.findall(link)
            if years:
                charts[urljoin(BASE, link)] = int(years[0])

    count = 0
    target = args.cache / "promusicae.csv"
    with target.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=["year", "rank", "artist", "title", "source"])
        writer.writeheader()
        for i, (url, year) in enumerate(charts.items()):
            try:
                extracted = list(rows_for(fetch(url, args.cache / f"promusicae-{i:03}.pdf"), url, year))
            except (OSError, ValueError, subprocess.SubprocessError) as error:
                print(f"No se pudo leer {url}: {error}")
                continue
            if len(extracted) < 8:
                print(f"Tabla omitida por formato no reconocido: {url}")
                continue
            writer.writerows(extracted)
            count += len(extracted)
    if not count:
        raise SystemExit("No se pudo extraer ninguna tabla.")
    print(f"{count} apariciones de lista en {target}")


if __name__ == "__main__":
    main()
