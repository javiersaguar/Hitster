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
      "familyFriendly": true,
      "iconicStartMs": 42000
    }
  ]
}
```

```bash
npm run catalog:import -- --root /ruta/musica --manifest /ruta/catalogo.json
npm run catalog:import -- --root /ruta/musica --manifest /ruta/catalogo.json --apply
npm run catalog:import -- --retire artista-cancion
```

El segmento inicial se toma desde 0:00. El corte icónico se elige a partir de los primeros diez segundos para que aporte una pista adicional. Ambas salidas duran 30 s, o lo que quede hasta el final del archivo si es menos (nunca menos de 10 s), con margen de codificación de ±100 ms, y se nivelan con FFmpeg. La mesa elige al configurar cuántos segundos suenan (5, 10, 15, 20 o 30) y el reproductor corta ahí. Escuchar el resultado al revisar el lote.

Se aceptan `titleAliases` y `artistAliases` para respuestas alternativas y `validUntil` con fecha y zona horaria cuando haya vencimiento. Retirar una familia la excluye de los próximos sorteos y bloquea la entrega de sus clips. Las partidas conservan su puntuación histórica. El estado local se guarda en PostgreSQL y el audio preparado por defecto en `.runtime/audio`.
