"""Prepara una revisión del lote y una consulta de cobertura del catálogo completo."""
import argparse
import csv
from collections import Counter
import json
from pathlib import Path


def load(path):
    with path.open(newline="", encoding="utf-8-sig") as file:
        return list(csv.DictReader(file))


def write(path, rows):
    with path.open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--offers", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    catalog = load(args.catalog)
    offers = load(args.offers)
    ids = {row["familyId"]: row for row in catalog}
    if not offers or any(row["familyId"] not in ids for row in offers):
        parser.error("Las ofertas deben pertenecer al catálogo seleccionado.")
    args.output.mkdir(parents=True, exist_ok=True)

    review = []
    for offer in offers:
        track = ids[offer["familyId"]]
        review.append({
            **track,
            "link_compra": offer["ficha_itunes_es"],
            "estado_tienda": offer["estado_tienda"],
            "ano_de_referencia": offer["ano_de_referencia"],
            "edicion_a_buscar": offer["edicion_a_buscar"],
            "release_source": offer["fuente_referencia"],
            "local_file": "",
            "download_url": "",
            "source": "",
            "reviewed_year": "",
            "iconic_suggested_ms": "",
            "iconic_start_ms": "",
            "family_friendly": "",
            "approved": "",
        })
    write(args.output / "revision-40.csv", review)

    pilot_ids = {row["familyId"] for row in offers}
    write(args.output / "consulta-cobertura-5000.csv", [{
        "familyId": row["familyId"], "artist": row["artist"], "title": row["title"],
        "year_candidate": row["year"], "year_source": row["year_source"],
        "recording_mbid": row["recording_mbid"], "release_group_mbid": row["release_group_mbid"],
        "territory": "ES", "lot": "piloto" if row["familyId"] in pilot_ids else "ampliación",
        "supplier_track_id": "", "isrc": "", "original_release": "", "master_version": "",
        "rights_reference": "", "covered_uses": "", "valid_until": "", "delivery": "",
    } for row in catalog])

    changes = [row for row in offers if row["ano_de_referencia"] and row["ano_de_referencia"] != row["ano_catalogo"]]
    report = {
        "lote": len(offers),
        "estado_tienda": Counter(row["estado_tienda"] for row in offers),
        "precio_total_orientativo_eur": round(sum(float(row["precio_eur"]) for row in offers if row["precio_eur"]), 2),
        "con_referencia_independiente": sum(bool(row["ano_de_referencia"]) for row in offers),
        "años_discrepantes": [{
            "cancion": row["cancion"], "artista": row["artista"], "catálogo": int(row["ano_catalogo"]),
            "referencia": int(row["ano_de_referencia"]), "fuente": row["fuente_referencia"],
        } for row in changes],
        "estado_audio": "Las fichas son ofertas de compra. El lote sigue pendiente de archivos completos utilizables.",
    }
    (args.output / "informe-aprovisionamiento.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps({key: value for key, value in report.items() if key != "años_discrepantes"}))


if __name__ == "__main__":
    main()
