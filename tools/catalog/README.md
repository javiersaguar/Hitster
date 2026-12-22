# Biblioteca familiar local

La [automatización de la biblioteca](BIBLIOTECA.md) cubre el catálogo de 5.000 candidatos, la búsqueda local y el recorte por lotes.

El importador trabaja con archivos locales MP3, FLAC o WAV cuya procedencia y uso se hayan verificado. Requiere `ffmpeg` y `ffprobe` en el PATH. Las variables `HITSTER_FFMPEG` y `HITSTER_FFPROBE` admiten rutas a esos binarios.

1. Preparar una carpeta de audio fuera del repositorio. Guardar junto a ella un manifiesto con las grabaciones, el año verificado y el milisegundo inicial del corte icónico.
2. Marcar `familyFriendly` tras escuchar ambos fragmentos y comprobar que son adecuados para la mesa. Usar el mismo `familyId` para revisiones de la misma canción.
3. Ejecutar primero la simulación. Resuelve rutas, verifica la duración del original, comprueba los cortes y detecta familias y archivos duplicados dentro del lote.
4. Si el informe coincide con lo esperado, aplicar la importación. Los dos cortes se guardan bajo identificadores opacos. PostgreSQL conserva la procedencia y las revisiones. Reimportar los mismos datos activa la misma revisión. Los archivos originales permanecen en la carpeta de la biblioteca.

```json
{
  "tracks": [
    {
      "file": "carpeta/cancion.flac",
      "familyId": "artista-cancion",
      "artist": "Artista",
      "title": "Canción",
      "year": 2014,
      "source": "Referencia de adquisición o licencia del archivo",
      "releaseSource": "Referencia de la primera edición de la grabación",
      "genre": "Pop",
      "language": "es",
      "artistCountry": "ES",
      "fame": 7,
      "familyFriendly": true,
      "iconicStartMs": 42000
    }
  ]
}
```

```bash
npm run catalog:import -- --root /ruta/musica --manifest /ruta/catalogo.json
npm run catalog:import -- --root /ruta/musica --manifest /ruta/catalogo.json --apply
npm run catalog:import -- --root /ruta/musica --manifest /ruta/catalogo.json --apply --jobs 6 --skip-invalid
npm run catalog:import -- --retire artista-cancion
```

El segmento inicial empieza en `introStartMs`, o en 0:00 si falta, para saltar el silencio del principio. El corte icónico se elige a partir de los primeros diez segundos para que aporte una pista adicional. Ambas salidas duran 30 s, o lo que quede hasta el final del archivo si es menos (nunca menos de 10 s), con margen de codificación de ±100 ms. Se nivelan con FFmpeg a −16 LUFS y llevan un fundido de 10 ms al principio y al final para que el corte no chasquee. La mesa elige al configurar cuántos segundos suenan (de 1 a 30) y el reproductor corta ahí. Escuchar el resultado al revisar el lote.

`coverFile` apunta a una imagen JPG, PNG o WebP de la biblioteca. El importador recorta su centro en un cuadrado de 320 px y la guarda junto a los cortes como `<revisión>-cover.jpg`. La API la sirve en `/covers/` y la carta la muestra al destaparse. `genre` y `language` son opcionales: una canción sin género solo sale cuando la mesa deja todos los géneros. `fame`, también opcional, dice de 0 a 10 lo conocida que es la canción en España: sin él, la canción solo sale cuando la mesa no acota ese tramo.

`--jobs` indica cuántos archivos se analizan y cortan a la vez (4 por defecto). Con `--skip-invalid`, una canción con problemas se anota en `skipped` y el resto del lote se publica. Una revisión ya publicada con sus cortes no se vuelve a renderizar.

Se aceptan `titleAliases` y `artistAliases` para respuestas alternativas y `validUntil` con fecha y zona horaria cuando haya vencimiento. Retirar una familia la excluye de los próximos sorteos y bloquea la entrega de sus clips. Las partidas conservan su puntuación histórica. El estado local se guarda en PostgreSQL y el audio preparado por defecto en `.runtime/audio`.

## Paquete para jugar sin conexión

`pack.ts` junta en un solo `.tar` el catálogo elegible, sus cortes y sus fundas, con el mismo audio que sirve la API. El paquete se pasa al iPad (AirDrop o cable, a la app Archivos) y se importa en la web desde «Canciones sin conexión». Desde ese momento la app juega con esas canciones en el propio dispositivo, sin red.

```sh
node_modules/.bin/tsx tools/catalog/pack.ts --audio /mnt/d/Hitster/clips --out /mnt/d/Hitster/paquete/hitster.tar
```

`--limit N` hace un paquete pequeño para probar. Solo entran canciones con sus dos cortes en disco, y el resumen final dice cuántas faltaban. Se escribe en `<out>.parcial` y se renombra al terminar, así que un paquete a medias nunca parece completo. Importar otra vez el mismo paquete no repite lo ya copiado, y al actualizarlo se borra lo que ya no está.

En el iPad la app tiene que abrirse por HTTPS e instalarse en la pantalla de inicio: el service worker y la caché no funcionan en una dirección `http://` de la red local.
