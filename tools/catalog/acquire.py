# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy"]
# ///
"""Busca grabaciones locales y prepara cortes aprobados sin alterar sus originales."""
import argparse
from collections import defaultdict
import csv
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unicodedata
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
AUDIO = {".mp3", ".flac", ".wav", ".m4a", ".ogg", ".opus", ".aac"}
ACCEPTED = {".mp3", ".flac", ".wav"}
OPTIONAL = ["local_file", "download_url", "source", "release_source", "reviewed_year", "iconic_suggested_ms",
            "iconic_start_ms", "family_friendly", "approved", "match", "options"]
UNSUPPORTED_HOSTS = ("youtube.com", "youtu.be", "youtube-nocookie.com", "googlevideo.com", "spotify.com")
MAX_DOWNLOAD = 100 * 1024 * 1024


def probe(file):
    args = [os.environ.get("HITSTER_FFPROBE", "ffprobe"), "-v", "error", "-show_entries",
            "format=duration:format_tags", "-of", "json", str(file)]
    result = json.loads(subprocess.check_output(args, timeout=30))
    tags = {key.lower(): str(value) for key, value in result["format"].get("tags", {}).items()}
    return tags, float(result["format"]["duration"])


def identity(title, artist):
    def normalized(text):
        return "".join(char for char in unicodedata.normalize("NFKD", text.casefold()) if char.isalnum())

    main = re.split(r"\s+(?:featuring|feat\.?|ft\.?)\s+|\s*[/,]\s*", artist, maxsplit=1, flags=re.I)[0]
    return normalized(title), normalized(main)


def csv_rows(file):
    with file.open(newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def write_csv(file, items):
    file.parent.mkdir(parents=True, exist_ok=True)
    with file.open("w", newline="", encoding="utf-8-sig") as handle:
        fields = list(items[0]) if items else OPTIONAL
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(items)


def local_path(root, filename):
    if Path(filename).is_absolute():
        raise ValueError("La ruta del audio debe ser relativa a la carpeta indicada.")
    path = (root / filename).resolve(strict=True)
    if not path.is_relative_to(root) or not path.is_file() or path.suffix.lower() not in AUDIO:
        raise ValueError("El archivo debe ser un audio dentro de la biblioteca.")
    return path


def iconic_suggestion(file, seconds):
    rate = 4_000
    args = [os.environ.get("HITSTER_FFMPEG", "ffmpeg"), "-nostdin", "-v", "error", "-i", str(file),
            "-t", "480", "-map", "0:a:0", "-ar", str(rate), "-ac", "1", "-f", "f32le", "-"]
    samples = np.frombuffer(subprocess.check_output(args, timeout=60), dtype="<f4")
    half = rate // 2
    frames = samples[: len(samples) // half * half].reshape(-1, half)
    window = 20
    first = 20
    last = len(frames) - window - 4
    if last < first:
        return 10_000 if seconds >= 20 else None

    power = np.sqrt(np.mean(frames ** 2, axis=1))
    frequency = np.fft.rfftfreq(half, 1 / rate)
    mask = (frequency >= 45) & (frequency <= 1_800)
    pitch = np.round(69 + 12 * np.log2(frequency[mask] / 440)).astype(int) % 12
    spectrum = np.sqrt(np.abs(np.fft.rfft(frames * np.hanning(half), axis=1)[:, mask]))
    chroma = np.column_stack([spectrum[:, pitch == note].sum(axis=1) for note in range(12)])
    chroma /= np.maximum(1e-8, np.linalg.norm(chroma, axis=1, keepdims=True))
    offsets = np.arange(first, last + 1, 2)
    snapshots = np.stack([chroma[i:i + window].ravel() for i in offsets])
    snapshots /= np.maximum(1e-8, np.linalg.norm(snapshots, axis=1, keepdims=True))
    similarity = snapshots @ snapshots.T
    similarity[np.abs(offsets[:, None] - offsets) < 30] = 0
    loudness = np.array([power[i:i + window].mean() for i in offsets])
    loudness /= max(float(loudness.max()), 0.0001)
    center = 1 - abs(offsets / len(frames) - 0.55)
    score = 0.62 * similarity.max(axis=1) + 0.28 * loudness + 0.1 * center
    return int(offsets[score.argmax()] * 500)


def inventory(library, catalog, target, suggest):
    source = csv_rows(catalog)
    families = {identity(row["title"], row["artist"]): row["familyId"] for row in source}
    matches = defaultdict(list)
    scanned = 0
    unidentified = 0
    errors = 0
    for candidate in library.rglob("*"):
        if not candidate.is_file() or candidate.suffix.lower() not in AUDIO:
            continue
        if not candidate.resolve().is_relative_to(library):
            continue
        scanned += 1
        try:
            tags, duration = probe(candidate)
            artist, title = tags.get("artist"), tags.get("title")
            if not (artist and title) and " - " in candidate.stem:
                artist, title = candidate.stem.split(" - ", 1)
            key = identity(title or "", artist or "")
            if key in families and duration >= 20:
                matches[families[key]].append((candidate, duration))
            else:
                unidentified += 1
        except (OSError, ValueError, subprocess.SubprocessError, KeyError):
            errors += 1

    output = []
    for row in source:
        found = matches.get(row["familyId"], [])
        entry = dict(row) | dict.fromkeys(OPTIONAL, "")
        entry["match"] = "varias versiones" if len(found) > 1 else "local" if found else "pendiente"
        entry["options"] = json.dumps([str(path.relative_to(library)) for path, _ in found], ensure_ascii=False)
        if len(found) == 1:
            path, duration = found[0]
            entry["local_file"] = str(path.relative_to(library))
            if suggest:
                try:
                    entry["iconic_suggested_ms"] = iconic_suggestion(path, duration) or ""
                except (OSError, ValueError, subprocess.SubprocessError):
                    errors += 1
        output.append(entry)
    write_csv(target, output)
    return {"archivos": scanned, "familias_coincidentes": len(matches), "sin_coincidencia": unidentified, "errores": errors}


def audio_url(url):
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    if parsed.scheme != "https" or not host or parsed.username or parsed.password:
        raise ValueError("Se requiere una URL HTTPS directa autorizada.")
    if any(host == name or host.endswith("." + name) for name in UNSUPPORTED_HOSTS):
        raise ValueError("Usa una descarga directa autorizada del proveedor o un archivo local.")
    return parsed


class AudioRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        audio_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download(url, output):
    audio_url(url)
    with build_opener(AudioRedirect()).open(url, timeout=30) as response, output.open("wb") as file:
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > MAX_DOWNLOAD:
                raise ValueError("El audio supera los 100 MiB por grabación.")
            file.write(chunk)


def stage(entry, directory, library, allow_downloads):
    local = entry.get("local_file", "").strip()
    url = entry.get("download_url", "").strip()
    if bool(local) == bool(url):
        raise ValueError("Indica un archivo local o una descarga directa para cada canción.")

    family = entry["familyId"]
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,127}", family):
        raise ValueError("Identificador de canción inválido.")
    if local:
        source = local_path(library, local)
        input_format = source.suffix.lower()
        staged = directory / (family + input_format)
        shutil.copyfile(source, staged)
    else:
        if not allow_downloads:
            raise ValueError("Las descargas se habilitan con --allow-downloads.")
        input_format = Path(audio_url(url).path).suffix.lower()
        if input_format not in AUDIO:
            raise ValueError("El enlace debe apuntar a un archivo de audio con una extensión admitida.")
        staged = directory / (family + input_format)
        download(url, staged)

    if input_format not in ACCEPTED:
        wav = directory / (family + ".wav")
        subprocess.run([os.environ.get("HITSTER_FFMPEG", "ffmpeg"), "-nostdin", "-v", "error",
                        "-i", str(staged), "-map", "0:a:0", str(wav)], check=True, timeout=90)
        staged = wav
    return staged.name


def manifest_entry(row, filename):
    required = ("reviewed_year", "iconic_start_ms", "source", "release_source", "genre", "language")
    if any(not row.get(field, "").strip() for field in required):
        raise ValueError("Completa año, corte icónico, procedencia, fuente del año, género e idioma.")
    if row.get("family_friendly", "").lower() not in {"sí", "si", "yes", "true", "1"}:
        raise ValueError("Los cortes de la biblioteca familiar requieren revisión del contenido.")
    entry = {
        "file": filename, "familyId": row["familyId"], "artist": row["artist"], "title": row["title"],
        "year": int(row["reviewed_year"]), "source": row["source"], "releaseSource": row["release_source"],
        "genre": row["genre"], "language": row["language"], "familyFriendly": True,
        "iconicStartMs": int(row["iconic_start_ms"]),
    }
    if row.get("artistCountry"):
        entry["artistCountry"] = row["artistCountry"]
    return entry


def prepare(review, library, work, clips, batch_size, allow_downloads, apply):
    rows = [row for row in csv_rows(review) if row.get("approved", "").lower() in {"sí", "si", "yes", "true", "1"}]
    if not rows:
        print("No hay canciones aprobadas para preparar.")
        return
    if len({row["familyId"] for row in rows}) != len(rows):
        raise ValueError("La revisión contiene familias aprobadas por duplicado.")
    work.mkdir(parents=True, exist_ok=True)
    env = os.environ | {"HITSTER_AUDIO_DIR": str(clips)}
    for index in range(0, len(rows), batch_size):
        batch = rows[index:index + batch_size]
        directory = Path(tempfile.mkdtemp(prefix="lote-", dir=work))
        try:
            entries = []
            for row in batch:
                entry = manifest_entry(row, "")
                entry["file"] = stage(row, directory, library, allow_downloads)
                entries.append(entry)
            manifest = directory / "manifest.json"
            manifest.write_text(json.dumps({"tracks": entries}, ensure_ascii=False), encoding="utf-8")
            command = ["npm", "run", "catalog:import", "--", "--root", str(directory), "--manifest", str(manifest)]
            if apply:
                command.append("--apply")
            subprocess.run(command, cwd=ROOT, env=env, check=True)
        except Exception:
            print(f"Se conserva el lote fallido en {directory} para revisarlo.")
            raise
        shutil.rmtree(directory)
        print(f"Lote {1 + index // batch_size}: {len(batch)} canciones, archivos temporales eliminados.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    find = modes.add_parser("inventario")
    find.add_argument("--catalog", type=Path, required=True)
    find.add_argument("--library", type=Path, required=True)
    find.add_argument("--output", type=Path, required=True)
    find.add_argument("--suggest", action="store_true")
    cut = modes.add_parser("preparar")
    cut.add_argument("--review", type=Path, required=True)
    cut.add_argument("--library", type=Path, required=True)
    cut.add_argument("--work", type=Path, required=True)
    cut.add_argument("--clips", type=Path, required=True)
    cut.add_argument("--batch-size", type=int, default=25)
    cut.add_argument("--allow-downloads", action="store_true")
    cut.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    library = args.library.resolve(strict=True)
    if not library.is_dir():
        parser.error("La biblioteca debe ser una carpeta.")
    if args.mode == "inventario":
        print(json.dumps(inventory(library, args.catalog, args.output, args.suggest), ensure_ascii=False))
    elif not 1 <= args.batch_size <= 100:
        parser.error("El tamaño del lote debe estar entre 1 y 100.")
    else:
        prepare(args.review, library, args.work.resolve(), args.clips.resolve(), args.batch_size,
                args.allow_downloads, args.apply)


if __name__ == "__main__":
    main()
