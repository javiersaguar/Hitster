# Selección de canciones e incorporación de audio

La biblioteca familiar reside en `D:\Hitster`, accesible desde Ubuntu como `/mnt/d/Hitster`.

| Ruta | Contenido |
| --- | --- |
| `catalogo/catalogo-5000.csv` | Selección con artista, título, año candidato, fuente y estado. |
| `catalogo/catalogo-5000.sqlite` | La misma selección para consultas e importación futura. |
| `catalogo/informe-seleccion.json` | Cuotas, cobertura de los datos y atribución de fuentes. |
| `catalogo/revision-audio.csv` | Coincidencias locales y columnas que se revisan antes de publicar audio. |
| `musica/` | Biblioteca local a inventariar. También se puede indicar otra carpeta. |
| `clips/` | Dos MP3 por cada canción importada y aprobada. |
| `trabajo/` | Copias temporales de los lotes. |

El CSV es una selección editorial pendiente de audio. `year_source` distingue una primera aparición hallada en listas de un metadato de edición o un sencillo hallado en MusicBrainz. La fecha final se aprueba sobre la grabación concreta. Los géneros son la mejor clasificación disponible para cada artista y grabación. El informe indica los campos sin resolver y el grado de cumplimiento de las cuotas.

## Inventariar y revisar

Hace falta `uv`, Node.js y acceso a `ffprobe` y `ffmpeg`. Si D: no está montada en Ubuntu, el catálogo se puede abrir directamente en el Explorador de archivos. Para procesarlo desde WSL, montar D: en `/mnt/d`.

Desde la raíz del worktree del motor:

```bash
uv run tools/catalog/acquire.py inventario \
  --catalog /mnt/d/Hitster/catalogo/catalogo-5000.csv \
  --library /mnt/d/Hitster/musica \
  --output /mnt/d/Hitster/catalogo/revision-audio.csv \
  --suggest
```

El inventario busca por etiquetas y, como alternativa, por el nombre `Artista - Título.ext`. Omite coincidencias aproximadas y deja las distintas versiones para revisión. La sugerencia del corte icónico se calcula a partir de repeticiones armónicas y nivel del audio. Escucharla antes de fijar el inicio definitivo.

En una copia de la revisión, confirmar `local_file` o `download_url`, la procedencia `source`, la referencia `release_source` y el año de la grabación en `reviewed_year`. Revisar `genre`, `language` y los dos fragmentos. Escribir el inicio icónico definitivo en `iconic_start_ms` y marcar `family_friendly` y `approved` con `sí`. Se aceptan enlaces HTTPS que apunten directamente a un archivo y cuyo uso esté autorizado. Cada fila usa un origen.

## Procesar un lote

```bash
docker compose up -d --wait db
uv run tools/catalog/acquire.py preparar \
  --review /mnt/d/Hitster/catalogo/revision-audio.csv \
  --library /mnt/d/Hitster/musica \
  --work /mnt/d/Hitster/trabajo \
  --clips /mnt/d/Hitster/clips \
  --apply
```

Omitir `--apply` para verificar las entradas sin publicar. Añadir `--allow-downloads` exclusivamente si las filas aprobadas incluyen descargas directas. Por defecto se procesan lotes de 25. Tras verificar y publicar los cortes en PostgreSQL, se elimina la carpeta temporal del lote. Los archivos originales se conservan. Si falla un lote, la herramienta indica dónde quedan sus copias para revisión.

Para que la API use esos clips, arrancarla con `HITSTER_AUDIO_DIR=/mnt/d/Hitster/clips npm run dev:api`.

## Regenerar la selección

`select-library.py` conserva las cuotas por década y busca acercarse a los objetivos de género, idioma y origen sin convertir datos estimados en verificaciones. Requiere `billboard.csv`, `tsort.rda`, `los40.csv` y `chart-research.parquet`. Usa además `promusicae.csv`, el archivo `spotify-2021.zip` y los metadatos de MusicBrainz que estén disponibles. `promusicae.py` convierte las listas públicas en CSV. `artist-index.py` contrasta el origen de artistas de las listas españolas aplicando el límite de peticiones de MusicBrainz. El informe enlaza los conjuntos usados y conserva las atribuciones.

```bash
uv run tools/catalog/select-library.py \
  --sources .runtime/catalog-work/sources \
  --output /mnt/d/Hitster/catalogo
```

Regenerar la selección no modifica el CSV de revisión de audio hasta volver a ejecutar el inventario con esa ruta de salida.

## Ampliar el catálogo

`select-extra.py` elige canciones nuevas con las mismas fuentes y el mismo criterio. Pide el mismo número de canciones para cada año del intervalo y descarta todas las familias que ya están en el catálogo indicado. Las cuotas de género, idioma y origen se reducen en proporción al total. Genera un CSV con las mismas columnas y un informe `.json` al lado.

```bash
uv run tools/catalog/select-extra.py \
  --sources .runtime/catalog-work/sources \
  --exclude /mnt/d/Hitster/catalogo-5000.csv \
  --output /mnt/d/Hitster/catalogo-2000-1980-2020.csv \
  --from 1980 --to 2020 --total 2000
```
