# Aprovisionamiento del piloto y del catálogo completo

## Primer lote familiar

El lote conserva el orden de las primeras 40 canciones del CSV de selección. `fuentes-40.csv` contiene fichas de compra de iTunes Store España con artista, título, edición, precio indicativo y alternativas. Las fechas comerciales corresponden a las ediciones listadas. La columna `ano_de_referencia` reúne fuentes independientes para las grabaciones que se pudieron contrastar.

Apple vende las canciones como archivos AAC sin DRM descargables en Windows. Su servicio contempla el uso personal y no comercial. Qobuz España también vende archivos descargables sin suscripción. Los adelantos promocionales quedan fuera de la biblioteca de audio. [Compra y descarga en iTunes para Windows](https://support.apple.com/es-es/guide/music-windows/mus3e2346c2/windows) · [Términos de Apple España](https://www.apple.com/legal/internet-services/itunes/es/terms.html) · [Compra de pistas en Qobuz](https://help.qobuz.com/es/articles/10169-como-comprar-o-pedir-por-anticipado-y-descargar-la-musica) · [Condiciones de los adelantos de iTunes](https://performance-partners.apple.com/search-api)

Para elegir una edición conviene comprobar artista, sello, duración y año de la grabación. Por ejemplo, la grabación de Wilbert Harrison de `Kansas City` corresponde a 1959. La de Marty Robbins de `El Paso` corresponde a 1959. Algunos catálogos incluyen tomas alternativas, regrabaciones o fechas heredadas de un recopilatorio. [Sencillo original de Kansas City](https://music.apple.com/us/album/kansas-city/353321200) · [El Paso en la Library of Congress](https://www.loc.gov/static/programs/national-recording-preservation-board/documents/GunfighterBalladsAndTrailSongs.pdf)

`revision-40.csv` está preparado para el importador. Depositar los archivos aptos en `D:\Hitster\musica`, cotejar la grabación, confirmar el año y revisar los dos fragmentos según la [guía de biblioteca](BIBLIOTECA.md). Al aprobar cada lote, el importador genera los cortes en `D:\Hitster\clips` y elimina sus copias temporales. Los archivos adquiridos o aportados se mantienen en la biblioteca de origen.

## Escala de 5.000 grabaciones

Para ampliar la biblioteca, la vía preferente es pedir cobertura y condiciones para un lote completo a un proveedor de catálogo o a los titulares. MassiveMusic, antes 7digital, documenta búsqueda por ISRC y territorio, así como entrega de audio y gestión de retiradas. Es un candidato para consultar. El soporte de descarga de su API depende de los derechos contratados. Hay que confirmar expresamente que la cobertura para España permite el uso en el juego y la preparación de ambos cortes antes de integrar su entrega. [Plataforma MassiveMusic](https://docs.massivemusic.com/reference/introduction) · [Búsqueda por ISRC y país](https://docs.massivemusic.com/reference/track-search) · [Condiciones de entrega](https://docs.massivemusic.com/docs/building-a-content-delivery-service)

`consulta-cobertura-5000.csv` ya contiene las 5.000 filas, las 40 del piloto identificadas y los campos para que el proveedor devuelva el ISRC, la edición, las condiciones y la entrega.

1. **Conciliar la grabación.** Enviar `familyId`, artista, título, año candidato y los identificadores MusicBrainz que tengamos. Mapear la respuesta al ISRC y al identificador del proveedor. Revisar conflictos de año, directos, versiones y tomas alternativas antes de activar la fila.
2. **Pedir dos formas de entrega.** Preferir ambos clips autorizados ya preparados. Si el proveedor entrega audio completo, exigir cobertura para recortarlo, almacenarlo y reproducir los fragmentos. Pedir el inicio icónico elegido por el proveedor si está disponible.
3. **Probar la cobertura con 40 pistas.** Medir cuántos másteres coinciden, cuántos pueden entregarse para el uso familiar previsto y el coste real por canción o paquete. Acordar cómo se reciben las caducidades y retiradas. Evaluar por separado cualquier versión distribuida a terceros.
4. **Procesar por bloques.** Aplicar la entrada local o las URL directas autorizadas en lotes de 25. Preparar `0:00–0:10` y el intervalo icónico aprobado, mantener evidencia de ambos y limpiar los temporales tras una importación correcta. Reintentar por `familyId` sin duplicar la pista.
5. **Publicar solo pistas completas.** Escalar a 300, 1.000 y 5.000 según cobertura y QA. Los 10.000 clips de diez segundos a 128 kb/s ocupan alrededor de 1,6 GB. El reproductor familiar puede seguir leyendo los clips locales del anfitrión.

La búsqueda de ofertas de consumo se puede repetir por bloques con `find-downloads.py`. Mantiene una caché de metadatos y respeta el ritmo de peticiones documentado por Apple. La búsqueda ayuda a encontrar ediciones. La adquisición y los permisos de uso se validan en su origen.

## Consulta breve para el proveedor

> Buscamos audio para un juego de cronología musical en España. El piloto familiar local incluye 40 grabaciones y estimamos hasta 5.000 a largo plazo. Necesitamos dos fragmentos por canción, uno de 0:00 a 0:10 y otro de diez segundos en una posición distinta. ¿Podéis responder a la lista con disponibilidad, ISRC, primera publicación de la grabación, edición, territorio, usos cubiertos y precio? Nos interesa saber si podéis entregar ambos cortes o, en su defecto, el audio completo con autorización expresa para recortarlo, almacenarlo y reproducirlo en el ámbito acordado.
