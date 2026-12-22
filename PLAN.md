# Plan de desarrollo del juego de cronología musical

## 1. Objetivo del piloto

Construir un juego web de mesa para **2 o más equipos**. Se escucha un fragmento, se intenta colocar la canción en una línea temporal y los rivales pueden impugnar la colocación antes de que se revele el año. El piloto tendrá dos modos de escucha, una economía de comodines y un catálogo aleatorio de **5.000 canciones únicas y jugables publicadas entre 1950 y 2026, ambos incluidos**.

El proyecto arranca en `javiersaguar/Hitster`, cuya rama `main` contiene el README inicial. El juego usará nombre comercial, textos, cartas, iconos e identidad visual propios. Las reglas públicas de Hitster sirven de referencia para la lógica de colocación y desafío. [Repositorio de trabajo](https://github.com/javiersaguar/Hitster) · [Reglas oficiales de Hitster Original en España](https://hitstergame.com/es-es/pages/como-jugar-original)

### Alcance y supuestos de partida

- **Piloto familiar cerrado.** Primera versión en el ordenador anfitrión, con una pantalla y un altavoz compartidos. Web responsive para móvil, tableta y ordenador, utilizable también en una TV conectada al dispositivo. El servicio y la biblioteca de audio se ejecutan en local. La partida funciona sin cuentas de jugadores, sin Spotify y sin llamadas a proveedores de música durante la reproducción.
- **Configuración inicial propuesta.** 2–8 equipos con nombres editables, una carta de salida por equipo, 2 comodines por equipo y objetivo de 10 cartas, contando la inicial. El motor admite cualquier número de equipos a partir de dos. El límite de ocho se aplica inicialmente a la interfaz y se revisa tras probar el ritmo.
- **Público y repertorio.** Familias en España e interfaz en español. Priorizar éxitos comerciales reconocibles y una mayoría de canciones a partir de 2000, con presencia moderada de artistas españoles. Las 5.000 canciones son el objetivo de catálogo a escala. La primera prueba familiar se puede jugar con un lote menor debidamente preparado.
- **Para una evolución posterior.** Mandos en varios móviles, salas remotas, filtros para mazos temáticos y elección de dificultad. El piloto tendrá los dos modos de audio completos desde el lanzamiento.

## 2. Reglamento digital

### Preparación y turno

1. Crear la partida, elegir el modo de audio, introducir los nombres y hacer una prueba de sonido con un audio de prueba propio.
2. Sortear el primer equipo. Repartir a cada equipo 2 comodines y una carta visible distinta con artista, título y año. Cada equipo parte con 1/10 cartas.
3. Abrir la ventana entre turnos para las compras. Al iniciar el turno, el equipo activo recibe una carta oculta y pulsa **Escuchar**. Los equipos oyen el mismo fragmento.
4. El equipo activo puede introducir artista y título con respuesta libre, dejarlos en blanco o gastar la pista cuando proceda. El sistema guarda el intento cuando se confirma la colocación y comunica su resultado en la revelación.
5. El equipo activo elige un hueco de su línea temporal y pulsa **Confirmar posición**. Puede mover la carta hasta confirmar. Después, se bloquean su hueco y su respuesta, y se abre el desafío.
6. Los rivales con saldo y un hueco libre pueden confirmar un desafío o pasar. La persona que opera la pantalla registra las decisiones y pulsa **Revelar** cuando cada rival elegible ha pasado o confirmado. Si nadie puede desafiar, **Revelar** está disponible directamente. El piloto usa este cierre explícito de la mesa, sin un cronómetro obligatorio.
7. Revelar el año, el artista y el título. Otorgar la carta y los comodines que correspondan, explicar el resultado y verificar la victoria. Si nadie gana, avanzar al siguiente equipo en el orden de mesa.
8. Gana el primer equipo que llega a 10 cartas por colocación, desafío o compra. La partida se cierra en la misma operación que adjudica la décima, incluso cuando gana un equipo que estaba desafiando.

### Colocación y desafío

- La línea temporal se ordena de la canción más antigua a la más reciente. Un hueco vale si el año de la carta es mayor o igual al de su vecina izquierda y menor o igual al de su vecina derecha. En los extremos se comprueba la única vecina. En `[1984, 1991, 2003]`, una canción de 1991 encaja a ambos lados de la carta de 1991.
- Un rival gasta **1 comodín** al confirmar un hueco alternativo **en la línea del equipo activo**. Se admite un intento por rival y un desafío por hueco. Los rivales pueden elegir huecos distintos. La interfaz muestra el coste y el hueco antes de confirmar.
- Si el equipo activo acertó, se queda la carta. Los desafiantes gastan su ficha aunque hayan elegido otro hueco válido para ese mismo año.
- Si el equipo activo falló y hay desafíos válidos, el primero confirmado entre los acertantes gana la carta. Se inserta ordenada en la línea del equipo ganador. Todos los desafíos confirmados cobran su ficha. Si nadie acertó, la carta se descarta y queda fuera del mazo de esa partida.
- La mesa elige al crear la partida las cartas para ganar (3–20), las de salida (1–5) y cuándo se compra: antes de cada turno o la canción que suena. En este segundo caso, el equipo del turno paga 2 comodines, se queda esa carta ya colocada y termina su turno, sin desafíos.
- En la compra entre turnos, una compra nunca impugna ni sustituye la carta del turno. Se concede una carta distinta del mazo, visible y colocada automáticamente.
- Las reglas de año empatado y prioridad del equipo activo siguen el criterio de la referencia. Para el piloto se usa el orden de **confirmación registrado** para resolver los desafíos rivales. [Reglas oficiales de Hitster Original](https://hitstergame.com/es-es/pages/como-jugar-original)

### Economía de comodines

| Acción | Saldo | Momento y efecto |
| --- | ---: | --- |
| Empezar | 2 | Cada equipo recibe su saldo y su carta inicial. |
| Comprar una canción | −2 | Cualquier equipo entre turnos, incluida la ventana previa al primero. Propuesta de una compra por equipo en cada ventana. Añade la carta directamente y puede cerrar la partida. |
| Desafiar | −1 | Solo un rival tras la confirmación de la posición y antes de la revelación. El coste se aplica al confirmar una posición válida como elección, independientemente de si acierta el año. |
| Escuchar el fragmento icónico | −1 | Solo el equipo activo en el modo Primeros 10 s, tras escuchar el corte inicial y antes de confirmar la posición. Se desbloquea para toda la mesa una vez por turno. |
| Acertar artista y canción | +1 | Solo el equipo activo, máximo una vez por turno, incluso si falla la posición. Se necesitan las dos respuestas correctas. |
| Recuperar la pista por fallo técnico | +1 | Devuelve el coste si se cobró y el clip extra falla de forma definitiva antes de completar la primera reproducción. Se retira el acceso al extra para ese turno. |

**Propuestas de balance**. Saldo máximo de 5, como en la referencia. El saldo nunca baja de cero. Las compras se tramitan de una en una y se deshabilitan al iniciar el turno. Una operación rechazada por saldo, fase, hueco ocupado o falta de cartas conserva el saldo. El registro de movimientos permite verificar el total y aplicar devoluciones una sola vez. [Reglas oficiales de Hitster Original](https://hitstergame.com/es-es/pages/como-jugar-original)

**Validación de respuestas**. Comparar artista y título por separado mediante normalización Unicode, mayúsculas, tildes, espacios y puntuación, con alias editoriales para abreviaturas, títulos alternativos y colaboraciones. Aceptar el artista principal cuando esté marcado como respuesta válida. Aplicar coincidencia exacta tras normalizar y mantener los alias de títulos cortos bajo revisión para evitar falsos positivos. No mostrar autocompletado de canciones durante la ronda. En el resultado, ofrecer **Avisar de una respuesta válida** para revisión del catálogo.

### Modos de audio

| Modo | Primer fragmento | Pista adicional |
| --- | --- | --- |
| **Primeros 10 s** | Del 0:00 al 0:10 de la grabación aprobada, incluido el silencio inicial que contenga. | Por 1 comodín, el fragmento icónico de esa misma grabación. |
| **10 s icónicos** | Diez segundos escogidos editorialmente por ser reconocibles. Puede ser un riff, un estribillo, una frase cantada o un motivo instrumental. | El fragmento icónico ya está incluido. |

La propuesta inicial permite una repetición gratuita por fragmento disponible, después de la escucha inicial y antes de confirmar la posición. Un fallo de conexión previo al sonido no consume repetición. Una pausa o reanudación sigue contando como parte de la misma escucha. Tras confirmar posición, se cierra la reproducción del turno. El plan de pruebas verificará si la repetición cambia demasiado la dificultad.

## 3. Catálogo, derechos y audio

### 3.1. Comprobar la fuente antes de comprometer el repertorio

1. Usar **MusicBrainz para metadatos** y verificar la licencia aplicable a cada conjunto importado. Las entidades principales permiten identificar artistas, grabaciones y publicaciones. Los metadatos suplementarios tienen condiciones propias. Para 5.000 canciones, procesar un volcado o usar la API con caché, identificación y límites documentados. [Licencia de datos de MusicBrainz](https://musicbrainz.org/doc/About/Data_License) · [Volcados de MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_Database/Download) · [Límites de la API](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting)
2. **Priorizar éxitos comerciales en una biblioteca local.** Para la primera prueba familiar, Javier aportará archivos de su biblioteca obtenidos legítimamente y utilizables en ese entorno, o descargas autorizadas por sus titulares. Registrar la procedencia y el alcance de uso. Para ampliar el catálogo, evaluar proveedores con cobertura de éxitos comerciales. Si más adelante se alojan o distribuyen clips a terceros, verificar por separado que los permisos cubran ese uso y sus condiciones de recorte, territorio, vigencia y atribución. [OMPI sobre música y videojuegos](https://www.wipo.int/en/web/music/) · [Ley de Propiedad Intelectual española](https://www.boe.es/buscar/act.php?id=BOE-A-1996-8930#a31)
3. Para el primer prototipo, usar audios propios, encargados o con permisos claros. La música con licencias abiertas puede complementar el catálogo tras comprobar los permisos de cada pista y cumplir sus condiciones. Priorizar material con permisos compatibles con la distribución y el tratamiento requeridos. Registrar la atribución y entregarla con la revelación y en los créditos. [Preguntas frecuentes de Creative Commons](https://wiki.creativecommons.org/Frequently_Asked_Questions) · [Condiciones de la API de Jamendo](https://devportal.jamendo.com/api_terms_of_use)
4. **YouTube puede servir de referencia editorial.** La importación del juego parte de archivos locales y descargas autorizadas. YouTube limita la descarga de contenido a los supuestos permitidos por el servicio, las autorizaciones pertinentes o la ley. El ámbito familiar por sí solo no establece que se puedan extraer MP3 de vídeos. La excepción de copia privada en España tiene requisitos específicos. Los adelantos de iTunes se destinan a promoción según sus condiciones. [Condiciones de YouTube](https://www.youtube.com/static?template=terms&hl=es&gl=ES) · [Artículo 31 de la Ley de Propiedad Intelectual](https://www.boe.es/buscar/act.php?id=BOE-A-1996-8930#a31) · [Condiciones del API de búsqueda de iTunes](https://performance-partners.apple.com/search-api)
5. Probar una muestra de **30–50 pistas autorizadas** antes de preparar lotes grandes. Cubrir varias décadas, al menos dos tipos de fragmento icónico, grabaciones con silencio inicial, canciones con el mismo año y variantes de título. Para escalar, comprobar que el proveedor puede entregar los dos cortes o autorizar sus archivos de origen. Un proveedor con una sola vista previa por tema sirve únicamente si cubre el uso y ambos cortes requeridos.
6. Tomar una decisión de continuación con cuatro datos sobre pistas autorizables, cobertura por década, coste total y tiempo real de curación. Si faltan permisos o repertorio suficiente, mantener la demo con el subconjunto verificado y continuar la negociación para el piloto de 5.000.

### 3.2. Definición editorial de una canción jugable

- Tiene `song_id` interno, título visible, artista principal, créditos completos, alias de respuesta, origen del artista, idioma, género principal, etiquetas editoriales y año aprobado de la primera publicación pública de **la versión que se escucha**. Registrar la fuente y el criterio de la fecha.
- En una remasterización de la misma interpretación, conservar el año de la primera edición de esa grabación. Una versión diferente requiere su propia fecha y atribución. Para el piloto se priorizan grabaciones de estudio y una sola versión por familia de canción. Fechas conflictivas, directos y covers se revisan de forma explícita.
- `recording_mbid` e `isrc` identifican o ayudan a cotejar la grabación. Usar el ISRC, los identificadores de origen y el par artista/título normalizado para señalar candidatos a duplicado. Revisar manualmente las colisiones. `repeat_group_id` agrupa reediciones, remasterizaciones y versiones que el grupo percibiría como la misma canción. [Campos de grabación de MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API/Search#Recording)
- Tiene un clip `intro` de 10 segundos y uno `iconic` de 10 segundos procedentes de la grabación aprobada. Registrar el inicio en milisegundos del corte icónico, quién lo revisó y por qué se eligió.
- Si el mejor momento coincide con la introducción, buscar otro corte reconocible para que la pista extra aporte información. Pasar a revisión editorial si se solapan significativamente, el origen no contiene el segundo corte o el año sigue sin verificar. Para el mazo familiar predeterminado, revisar el contenido de ambos clips. Priorizar cortes aptos para distintas edades o una edición limpia de la misma interpretación cuando esté disponible y sea utilizable.
- Ambos clips deben superar controles de duración, reproducción, sonoridad, pico y ausencia de etiquetas reveladoras. La autorización debe cubrir ambos clips en el ámbito del piloto.
- Estados editoriales propuestos `candidate → metadata_verified → rights_verified → clips_reviewed → published`. Un registro puede pasar a `blocked` o `retired` con motivo. Solo se cuenta una familia `published`, utilizable en ambos modos y con permiso vigente en el territorio.

### 3.3. Cadena de producción

1. **Importar** un manifiesto CSV o JSON con esquema documentado, identificador estable, ruta relativa a la carpeta local, origen del archivo y campos editoriales. Admitir inicialmente MP3, FLAC y WAV. Leer etiquetas como punto de partida y cotejar la grabación. Ejecutar primero una simulación y emitir un informe de altas, actualizaciones, duplicados y rechazos.
2. **Cruzar** grabación y ediciones originales. Conservar evidencia de los cambios editoriales e impedir que una reimportación sobrescriba silenciosamente un año o alias aprobados.
3. **Registrar** la procedencia de cada archivo y su ámbito de uso. Si procede de un proveedor o de una licencia, conservar la referencia, el periodo y las obligaciones aplicables en una carpeta privada. La primera prueba usa el ámbito familiar local.
4. **Elegir y revisar** el momento reconocible mediante una herramienta editorial con forma de onda y preescucha. La primera iteración puede usar una plantilla CSV y una herramienta de audio. Tras medir el cuello de botella, añadir interfaz de revisión para lotes. La detección automática de estribillos puede sugerir intervalos si el acuerdo permite el análisis.
5. **Generar** archivos reproducibles mediante FFmpeg. Propuesta inicial MP3 a 128 kb/s con objetivo de −16 LUFS y pico máximo de −1 dBTP, calibrado con la muestra. Respetar el punto inicial y su dinámica. Quitar metadatos, carátulas y nombres descriptivos. Comprobar la duración decodificada de 10 s con tolerancia inicial de ±100 ms por codificación. [Filtros de FFmpeg](https://ffmpeg.org/ffmpeg-filters.html)
6. **Validar** todos los archivos automáticamente y escuchar ambos cortes de cada pista antes de publicarla. En cada lote, revisar además una muestra cruzada y cubrir todas las excepciones. Calcular huellas para detectar archivos idénticos y registrar el motivo de los descartes.
7. **Publicar** lotes versionados. Enviar al almacenamiento privado únicamente el material que deba reproducir el juego. Separar los másteres y expedientes de licencia del repositorio Git y del acceso de los jugadores. Mantener el identificador de canción y de familia estable entre versiones del catálogo.
8. **Retirar** material caducado o revocado del catálogo elegible y del servicio de audio. En turnos abiertos, reemplazar la carta si ya no puede reproducirse y conservar el orden de juego. Si se retiró una carta ya colocada, conservar su puntuación histórica y la presentación mínima permitida, sin audio.

### 3.4. Escalado a 5.000

| Lote acumulado | Objetivo | Salida verificable |
| ---: | --- | --- |
| 30–50 | Validar derechos, recorte, audio y fecha. | 100 % de registros del lote reproducibles en los dos modos. |
| 300 | Prueba cerrada de producto y del proceso editorial. | Informe por década, motivo de rechazo, tiempo por pista y reconocimiento en mesa. |
| 1.000 | Ensayar importación por lotes, retirada y recuperación. | Reporte de calidad, tiempos de audio y repetición con grupos persistentes. |
| 5.000 | Piloto completo. | 5.000 familias distintas, dos clips por canción y evidencia de año, derechos y QA. |

Cuotas iniciales de trabajo, revisables con la disponibilidad licenciada y las pruebas de reconocimiento:

| Periodo | 1950–59 | 1960–69 | 1970–79 | 1980–89 | 1990–99 | 2000–09 | 2010–19 | 2020–26 | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Canciones | 100 | 200 | 300 | 500 | 700 | 900 | 1.200 | 1.100 | 5.000 |
| Referencia por año | 10 | 20 | 30 | 50 | 70 | 90 | 120 | 157–158 | |

Estas cuotas reservan **3.200 canciones al periodo 2000–2026 (64 %)** y **2.300 a 2010–2026 (46 %)**. En 2020–2026, seis años pueden tener 157 canciones y uno 158. Mantener presencia de los 77 años, con ajustes según disponibilidad y reconocimiento.

Como propuesta editorial inicial, contar **1.250 canciones de artistas de España (25 %)** y **2.000 canciones en castellano (40 %)**. Origen e idioma son dimensiones distintas y se pueden solapar. El castellano incluye España y Latinoamérica. Distribuir los éxitos de artistas de España a lo largo del mazo, también entre las décadas recientes.

| Género principal | Canciones |
| --- | ---: |
| Pop | 1.100 |
| Rock, punk, indie y alternativo | 1.050 |
| Soul, R&B, funk y disco | 700 |
| Música latina, como salsa, bachata y reguetón | 550 |
| Hip-hop, rap y trap | 500 |
| Electrónica y dance | 500 |
| Jazz, blues, country y folk | 400 |
| Canción de autor, flamenco y copla | 200 |
| **Total** | **5.000** |

Usar un género principal para contabilizar cada canción y etiquetas secundarias para estilos híbridos. Cruzar las cuotas de género y fecha respetando qué estilos representan cada época. Medir también las décadas efectivamente sorteadas para conservar el peso de la música posterior a 2000 al aplicar los criterios de variedad.

Medir cobertura por año, década, idioma y artista. Dentro de cada intervalo, buscar años representados y mezcla de estilos. 2026 admite publicaciones ya verificadas y disponibles. Como orden de magnitud, 10.000 clips de 10 s a 128 kb/s ocupan **aprox. 1,6 GB**, sin másteres ni sobrecarga. Si cada canción lleva 2–4 minutos de curación, son **unas 167–333 horas editoriales**, antes de negociar licencias y sin contar una segunda revisión. Recalcular con el lote inicial.

## 4. Sorteo aleatorio con memoria

**La unidad de exclusión es la familia de canción.** Un remaster o una reedición no puede reaparecer como si fuese otra canción. El historial pertenece al grupo habitual y se vincula a un identificador opaco del navegador anfitrión. Mantener una sola partida activa por grupo para que dos pestañas compartan las reservas y el progreso. Una revancha conserva el historial, aunque cambie el modo. Jugadores nuevos pueden crear otro grupo desde ese mismo navegador. Otro navegador empieza con su propio historial en el piloto.

### Procedimiento para cada reparto, compra o turno

1. Cargar candidatos de la versión de catálogo de la partida. Excluir permisos no vigentes, pistas retiradas, clips inválidos y familias ya asignadas en esa partida, incluidas las iniciales, compradas, descartadas y reemplazadas.
2. Consultar el historial del grupo. Usar como ventana inicial **hasta las 200 últimas familias distintas expuestas en partidas anteriores**. Una carta se considera expuesta al revelarse por reparto o compra, o al habilitarse su primer clip para escuchar. Una repetición, un clip adicional o una reconexión no generan otra exposición. Una precarga técnica sin entrega al juego tampoco cuenta. Conservar la última exposición de cada familia para priorizar las más antiguas.
3. Elegir al azar entre las familias fuera de la ventana reciente. Para que la partida tenga variedad, ponderar de forma moderada décadas poco representadas y espaciar artistas que hayan salido en las tres cartas anteriores, siempre que haya alternativas dentro de este conjunto. El criterio de repetición tiene prioridad sobre la mezcla.
4. Si se agotan las familias frescas, usar las menos recientes del grupo. Elegir al azar entre un pequeño lote de las más antiguas, empezando por 20 como máximo. Nunca sortear dos veces una familia dentro de la misma partida.
5. Reservar la familia y registrar la selección en la transacción que asigna la carta. Versionar la política y conservar una semilla privada para depurar simulaciones. Guardar las asignaciones efectivas para reanudar la misma partida sin volver a sortear.
6. Si el catálogo disponible en algún momento se agota, deshabilitar compras y cerrar la partida sin declarar un ganador automático. Mostrar las líneas acumuladas y el motivo. Antes de empezar, avisar si hay menos de `equipos + 3 × (objetivo − 1)` familias. Bloquear el inicio si faltan cartas iniciales o si, tras repartirlas, es imposible que siquiera un equipo alcance el objetivo. La cifra de aviso es un margen de prueba, sujeto a simulación.

### Cómo medir la repetición

- **Duplicados por partida.** Objetivo 0 en cualquier configuración, incluso al fallar un clip o cambiar de versión del catálogo.
- **Solapamiento reciente.** Familias expuestas que ya estaban en la ventana del grupo dividido por el total de familias expuestas en la partida. Objetivo 0 mientras existan elegibles frescas al sortear. Etiquetar las selecciones por agotamiento para poder explicarlas.
- **Variedad real.** Simular al menos 10.000 partidas con semilla fija para comprobar avance del mazo, dispersión por década y artista, balance de orden de turno y degradación con mazos pequeños. Medir también el solapamiento entre partidas consecutivas y comparar con un sorteo uniforme sin memoria.
- **Aceptación manual.** Completar cinco partidas consecutivas del mismo grupo con catálogo amplio y verificar el historial tras recargar, cambiar de modo y pulsar **Revancha**.

## 5. Arquitectura y contratos

### 5.1. Estructura propuesta

| Parte | Opción inicial | Responsabilidad |
| --- | --- | --- |
| Interfaz | React + TypeScript + Vite | Pantallas de partida y controlador de audio. CSS propio con tokens. [Guía de Vite](https://vite.dev/guide/) |
| API | Node.js LTS + Fastify + TypeScript | Validar acciones, aplicar reglas y generar un estado público sin respuestas ocultas. Contratos con esquemas de entrada y salida. [Validación y serialización en Fastify](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) |
| Persistencia | PostgreSQL, local con contenedores durante desarrollo | Migraciones, catálogo, historial y partida. Transacciones para compras, resultados, desafíos y selección de cartas. |
| Almacenamiento | Carpeta privada del ordenador anfitrión, fuera de Git | La API local sirve clips por identificador opaco y bajo el mismo origen que la web. Separar originales y clips preparados. Valorar un bucket privado si hay una futura versión alojada con permisos para ese ámbito. |
| Importación | CLI TypeScript y FFmpeg | Validar, importar, preparar y publicar lotes repetibles. |
| Verificación | Vitest y Playwright, más pruebas en dispositivos físicos | Motor determinista, contratos de API y partida completa en navegador. |

```text
apps/web/            Interfaz, audio y pruebas de experiencia
apps/api/            Sesión, comandos de partida y entrega de clips
packages/game/       Motor puro, tipos y pruebas de reglas
packages/contracts/ Esquemas compartidos de comandos y respuestas públicas
db/migrations/      Esquema y cambios versionados
tools/catalog/      Importación, preparación de audio y validación
fixtures/           Datos inventados y audio propio de prueba
```

El motor recibe un estado y una acción y devuelve el nuevo estado y los eventos. La API decide qué acciones corresponden a la fase y cuándo persiste sus efectos. La interfaz desactiva controles inválidos para orientar a la mesa. Las decisiones de cronología y balance se comprueban en el servidor.

### 5.2. Modelo de datos inicial

| Entidad | Campos o invariantes principales |
| --- | --- |
| `songs` | `id`, `repeat_group_id`, `recording_mbid`, ISRC, artista, título y año aprobados, evidencia, estado y revisión. |
| `song_aliases` | Canción, tipo artista/título, valor mostrado y normalizado, y estado de aprobación. |
| `audio_clips` | Grabación/revisión, tipo, inicio, duración, formato, clave privada y resultado de QA. Una revisión tiene como máximo un clip publicado de cada tipo. |
| `rights_grants` | Referencia contractual, vigencia, territorios, usos permitidos y crédito. Asociada a grabaciones y clips cubiertos. |
| `catalog_releases` | Versión del catálogo y revisiones incluidas. Una partida conserva su versión. Las retiradas se comprueban al entregar audio. |
| `groups` y `group_exposures` | Identificador del grupo, familia de canción, partida y fecha de exposición. Una exposición por familia y partida. Índice por grupo y fecha. |
| `games` y `teams` | Grupo, modo, configuración, equipo activo, fase, versión de estado y equipos ordenados. Una única partida no terminada por grupo. |
| `game_cards` y `rounds` | Familia única por partida, revisión de la canción, origen, dueño, turno, huecos, respuesta comprometida y resultado. Índices para recuperar el turno actual y el reparto. |
| `challenges` | Turno, equipo, hueco elegido y orden confirmado. Un desafío por equipo y uno por hueco. |
| `token_movements` | Equipo, acción, importe, resultado y referencia idempotente. El balance se valida con cada movimiento. |

### 5.3. Estado, concurrencia y privacidad de la partida

- Fases de partida `setup → between_turns → listening → placing → challenging → result → between_turns`. `finished` es terminal. La escucha distingue preparado, reproduciendo, pausado, finalizado y error como subestados del reproductor. La confirmación de posición pasa a `challenging`, la revelación resuelve el turno y **Continuar** cambia al siguiente equipo. Si hay victoria, se publica el resultado con estado `finished`.
- API mínima `POST /games`, `GET /games/:id`, `POST /games/:id/commands` y `GET /games/:id/audio/:clipRef`. Los comandos incluyen `StartGame`, `BuyCard`, `StartTurn`, `UnlockHint`, `SubmitPlacement`, `Challenge`, `PassChallenge`, `Reveal` y `Continue`. Añadir los comandos de playback necesarios para confirmación, repetición y recuperación.
- `PassChallenge` registra qué rival renuncia en ese turno. `Reveal` requiere que todos los rivales elegibles hayan pasado o confirmado, o que ya no quede ningún hueco para ellos. Guardar el orden de mesa y deshabilitar nuevas acciones de cada rival cuando confirme o pase.
- Representar un hueco con los identificadores de sus cartas vecinas y usar un extremo vacío cuando corresponda. Persistir la versión sobre la que se confirmó la colocación. Calcular el resultado sobre esa línea al resolver el turno.
- Cada comando de escritura incluye `commandId` y `expectedVersion`. Si el navegador reintenta tras perder la respuesta, devolver el resultado ya registrado para ese comando. Una escritura distinta con versión desactualizada devuelve el estado actual y un error de conflicto. Resolver fase, saldo, carta y ganador en una sola transacción. Almacenar el orden de desafíos que se aceptaron.
- Cookie de sesión de anfitrión y pertenencia comprobada en cada operación. La web recibe `roundId`, una referencia opaca de audio y estados de interfaz. Entregar artista, título, año y créditos al revelar o en cartas ya adjudicadas. Excluir claves internas y respuestas de rutas, HTML, cachés compartidas, archivos de audio y telemetría.
- Tras recargar, recuperar la partida vigente y el saldo confirmado desde el servidor. El reproductor vuelve a pedir una acción explícita. Si un clip había quedado a medias, se ofrece reanudar el mismo corte y se respeta el estado de la repetición.

### 5.4. Reproducción y recuperación

1. Precargar el clip principal del turno actual con referencia opaca y un elemento `<audio>` reutilizable. Habilitar **Escuchar** cuando haya una fuente disponible. Iniciar tras pulsación explícita. Si el navegador bloquea `play()`, mantener una acción visible para reintentar. Probar Safari en iOS y las políticas de audio en cambios de pestaña. [Guía de autoplay de MDN](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)
2. Servir clips de 10 s ya renderizados y probar peticiones de rango si el navegador las usa para reanudar. Permitir pausar y controlar volumen. Mantener el progreso a partir de eventos del elemento de audio, con una sola fuente activa y sin liberar un clip de la siguiente carta durante el turno.
3. Para el extra, comprobar disponibilidad antes de cobrar y persistir cobro y acceso en la misma operación. Si el audio necesita otro gesto, mostrar **Escuchar pista** con su acceso ya concedido. Si falla de forma definitiva antes de completar la primera reproducción, ejecutar una devolución idempotente y permitir seguir con la carta original.
4. Ante fallo del clip principal, permitir reintentar el mismo corte y, si el fallo continúa, ofrecer **Cambiar canción por fallo de audio**. Registrar la causa, anular el turno técnico sin puntuar, revertir cualquier gasto pendiente y emitir otra carta para el mismo equipo. Conservar fuera del mazo la familia reemplazada. Si no queda una carta elegible, aplicar la regla de agotamiento.
5. Al aceptar la posición en `SubmitPlacement`, cerrar el acceso al audio para ese turno. Cancelar y limpiar el reproductor y sus peticiones pendientes antes de abrir el desafío. Al salir de la partida, detener el audio y respetar los estados del navegador al volver. Agrupar errores por versión de clip y navegador para detectar lotes dañados.

## 6. Interfaz, accesibilidad y movimiento

### Dirección visual

Una mesa de escucha con estética de estudio musical. Fondo azul tinta y superficies claras para cartas, violeta para acciones principales, lima para aciertos, coral para desafíos y ámbar para comodines. Usar forma, icono y texto además del color. Cada equipo tiene nombre y distintivo propio, con contrastes comprobados antes de consolidar la paleta. Probar **Bricolage Grotesque** para titulares y **Atkinson Hyperlegible Next** para texto y controles. Fechas con números tabulares para que las cartas mantengan su ancho.

### Pantallas y comportamiento

| Pantalla | Elementos y acción inmediata |
| --- | --- |
| Inicio | **Crear partida** y **Continuar partida** cuando haya una guardada. Acceso corto a las reglas. |
| Configuración | Añadir o renombrar equipos, mostrar ambos modos con un ejemplo de cuándo empieza el corte y probar el audio. Acción principal **Empezar**. |
| Entre turnos | Próximo equipo, marcadores de todos, saldos y **Comprar carta · 2 fichas** para quien pueda hacerlo. Mostrar qué equipo comprará antes de confirmar. |
| Escucha | **Escuchar**, segmento y progreso de 10 s, **Repetir** cuando proceda y **Escuchar parte icónica · 1 ficha** en el primer modo. Mantener el reproductor visible al seleccionar posición. |
| Colocación | Línea del equipo activo, huecos con años vecinos, entradas opcionales para artista y título y **Confirmar posición**. Señalar la selección aunque se salga del área visible. |
| Desafío | Colocación original fijada, equipos que pueden desafiar, huecos ocupados y **Revelar** al cerrar la ventana. Seleccionar explícitamente qué rival gasta la ficha. |
| Revelación | Año, título, artista, acierto o error, equipo ganador de la carta y cambios de saldo. Explicar el criterio con años vecinos y ofrecer **Continuar** o mostrar la victoria. |
| Victoria | Equipo ganador, líneas finales y **Revancha** con el mismo grupo y modo editable antes de empezar. |

- En móvil, priorizar el reproductor y una línea vertical con huecos pulsables. En escritorio, usar una pista horizontal con desplazamiento dentro de la pista y botones visibles antes, entre y después de las cartas. En TV, ofrecer un tablero de lectura a distancia con equipo, tamaño de línea, comodines y año del resultado en primer plano.
- Colocar mediante un botón de hueco funciona con toque, ratón, teclado y lector de pantalla. Un hueco puede anunciarse como *Entre 1984 y 1991*. Implementar primero esta interacción. Si las pruebas muestran que el arrastre ayuda, ofrecerlo como segunda forma de seleccionar el mismo hueco.
- Mantener foco visible, diálogo con foco gestionado, anuncios breves de cambios de turno o saldo y mensajes de error junto al control asociado. Objetivos táctiles de unos 44 × 44 px cuando sea posible. Probar a 320 px de ancho, con zoom al 200 %, contraste AA y reducción de movimiento. [WCAG 2.2 sobre alternativas al arrastre](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) · [Novedades de WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)
- El progreso indica tiempo escuchado, estado de pausa y fin. Mantener accesibles las reglas, el volumen y el estado de audio. Tras la revelación se puede leer todo el resultado sin depender del sonido.

### Recetas iniciales de movimiento

| Momento | Propósito | Implementación propuesta |
| --- | --- | --- |
| Pulsar un control | Confirmar la interacción | Respuesta de estado inmediata. Si hay escala táctil, `transform` durante 100–160 ms. Foco de teclado instantáneo. |
| Seleccionar un hueco | Hacer visible la decisión | Borde y marcador estáticos desde la selección. Los huecos conservan su posición. |
| Revelar una carta | Guiar al año y al resultado | Transición corta de opacidad y desplazamiento, 180–220 ms con salida suave. El resultado textual queda disponible desde el inicio. |
| Adjudicar o comprar | Mostrar a qué equipo va la carta | Animar el cambio de posición con Motion si aporta claridad a la lectura. Con reducción de movimiento, insertar la carta inmediatamente y actualizar el marcador. |
| Ganar la partida | Marcar el cierre | Una celebración breve de una sola ejecución. Con reducción de movimiento, destacar el resultado con una transición suave de opacidad o de forma inmediata. |

Usar transiciones CSS para feedback sencillo y priorizar `transform` y `opacity`. Probar que una segunda acción pueda interrumpir una animación y que la navegación siga disponible desde el teclado. Medir en un Android de gama media, un iPhone real y un navegador de escritorio. Los sonidos decorativos deben respetar el volumen y dejar libre el turno de escucha.

### Skills de frontend instaladas

Los archivos locales están bajo `C:/Users/Javier/.agents/skills/<skill>/SKILL.md`. Consultarlos en la fase indicada para aplicar sus recetas y criterios de revisión al código de este repositorio.

| Skill | Aplicación en el proyecto |
| --- | --- |
| `prototype` | Fase 1. Comparar tres diseños de la misma ronda con datos ficticios. Probar una mesa de vinilos, un panel de estudio y una vista de concurso. Probar escucha, selección de hueco y legibilidad antes de elegir. |
| `design-taste-frontend` | Fases 1 y 5. Identidad propia, contraste, jerarquía, tipografía y calidad visual en inicio y tablero. Aplicar sus pautas según el contexto de una ronda multietapa. |
| `pick-ui-library` | Fases 1 y 5. Base UI para diálogo o menú accesible, Motion para reordenación animada o gestos cuando aporte valor y dnd kit si se añade arrastre. Mantener CSS para transiciones simples. |
| `emil-design-eng` | Fases 1 y 5. Pulir respuesta táctil, duración, interrupción y sensación de control. Revisar la colocación y revelación en un dispositivo real. |
| `apple-design` | Fase 5. Afinar gestos, coherencia espacial, foco y legibilidad móvil. Aplicar resortes interrumpibles a un gesto solo si se incorpora arrastre. |
| `find-animation-opportunities` | Fase 5. Recorrer el prototipo ya jugable, priorizar movimientos con propósito y fijar valores verificables. |
| `animate` | Fase 5. Implementar transiciones justificadas con propiedades, duración, curva y variante para movimiento reducido. |
| `review-animations` | Fases 5 y 6. Revisar el código de movimiento, los estados de entrada y salida, y los cambios rápidos de turno antes de cerrar cada entrega. |
| `improve-animations` | Fase 6. Auditar el movimiento existente tras las partidas de prueba y priorizar problemas observados. |
| `animation-vocabulary` | Apoyo en las especificaciones cuando haga falta nombrar una técnica con precisión. |
| `ask-sonner` | Si hace falta un aviso transitorio, consultar configuración de Sonner. Mantener turnos, errores de audio y saldos junto al control y el marcador correspondientes. |
| `animate-expo` | Reservada para una futura app Expo. |

## 7. Implementación paso a paso

La fuente de audio y la obtención de derechos pueden avanzar en paralelo con el motor, la interfaz y las pruebas con audio propio. Cada fase termina con una partida demostrable, un lote verificable o un resultado medible.

### Fase 0 · Fundaciones y viabilidad

- [ ] **0.1** Añadir este plan al repositorio, registrar supuestos de reglas y fijar el primer guion de una partida con dos equipos.
- [ ] **0.2** Crear una plantilla editorial y probar una primera carpeta de archivos locales con procedencia registrada. Elegir 30–50 pistas prioritariamente comerciales y algunas canciones de distintas generaciones. Si hace falta ampliar la fuente, evaluar catálogos con pista inicial, corte icónico, condiciones y coste.
- [ ] **0.3** Verificar al menos tres clips de 10 s en Safari móvil, Android y escritorio, incluida pausa, reanudación, red lenta y recuperación tras pérdida de conexión.
- [ ] **0.4** Medir el tiempo real de preparar una canción y documentar las condiciones que habilitan una demo y el catálogo comercial.
- **Salida**. Reglas base por escrito, vía de audio de prueba operativa y datos de viabilidad para decidir el repertorio escalable.

### Fase 1 · Primer prototipo visual

- [ ] **1.1** Dibujar el flujo de dos equipos con compra y victoria. Añadir un guion de tres equipos con dos desafíos rivales en la misma ronda.
- [ ] **1.2** Prototipar tres direcciones visuales con la misma ronda. Elegir según legibilidad en móvil y a distancia, descubrimiento del botón de escuchar y claridad al elegir un hueco.
- [ ] **1.3** Definir tokens de color, tipografía, separación y movimiento, y diseñar los estados sin cartas, con saldo insuficiente, con error de audio y con victoria.
- [ ] **1.4** Probar el prototipo con 5 personas. Como referencia inicial, al menos 4 deben iniciar una partida y confirmar una colocación sin ayuda externa.
- **Salida**. Dirección visual elegida, pantalla de ronda usable con teclado y cambios de diseño pendientes identificados.

### Fase 2 · Motor y persistencia

- [ ] **2.1** Inicializar el monorepo, fijar versiones de Node y del gestor de paquetes, y montar CI con comprobación de tipos, pruebas y compilación.
- [ ] **2.2** Implementar el motor de huecos, empates de año, desafío, compras y recompensa. Añadir los casos de aceptación de la sección 8.
- [ ] **2.3** Crear las migraciones de partidas, catálogo y saldos. Generar semillas con datos inventados que permitan completar una partida.
- [ ] **2.4** Implementar los comandos con control de fase, idempotencia y protección frente a doble clic o recarga.
- [ ] **2.5** Montar la pantalla compartida conectada a la API. Jugar una partida completa con dos equipos y una con tres equipos y desafíos simultáneos de mesa.
- **Salida**. Primera partida end-to-end con catálogo ficticio, registro de acciones y recuperación tras recargar.

### Fase 3 · Audio y primer catálogo

- [ ] **3.1** Implementar el reproductor, la habilitación por gesto, errores y permisos de entrega por turno.
- [ ] **3.2** Implementar ambos modos y pista de pago, reintento, repetición y devolución de saldo.
- [ ] **3.3** Implementar simulación de importación, detección de duplicados, versiones de catálogo y publicación de 30–50 pistas autorizadas.
- [ ] **3.4** Probar dos partidas reales con cada modo, comprobar calidad del audio y ajustar el criterio de corte icónico con los resultados.
- **Salida**. Demo reproducible sin cuenta de música, con canciones y derechos comprobados.

### Fase 4 · Memoria de sorteos y escala editorial

- [ ] **4.1** Persistir `groupId` en la sesión del anfitrión y conectar el historial al reparto inicial, las compras y los turnos. Verificar que cambiar de modo entre partidas conserva el historial.
- [ ] **4.2** Implementar sorteo fresco, selección de menos recientes y política de retiro. Medir la simulación con catálogos de 50, 300, 1.000 y 5.000 pistas.
- [ ] **4.3** Subir a 300 pistas, medir la cobertura y publicar un informe de tiempos por pista, costes y años en los que falta repertorio.
- [ ] **4.4** Completar el lote de 1.000 antes de automatizar nuevos pasos editoriales. Probar reimportación, cambio de versión, expiración y retirada.
- [ ] **4.5** Continuar hasta 5.000 pistas una vez validada la vía de derechos. Regenerar el informe de cobertura, disponibilidad y calidad por lote.
- **Salida**. 5.000 canciones elegibles y la ventana de exclusión aplicada a todos los tipos de extracción.

### Fase 5 · Interfaz final y animaciones

- [ ] **5.1** Integrar la dirección visual elegida, con marcadores, estados de audio y resultados legibles en móvil, portátil y TV.
- [ ] **5.2** Revisar uso con teclado y puntero. Añadir arrastre si las pruebas del flujo muestran que facilita la colocación frente al uso de los huecos pulsables.
- [ ] **5.3** Implementar y comprobar las animaciones de las recetas, incluidos la interrupción, el modo de movimiento reducido y los estados de error.
- [ ] **5.4** Realizar 8–12 partidas de prueba con grupos de 2, 3 y 4 o más equipos. Registrar dónde dudan, qué comodines usan y cuánto tarda cada turno.
- **Salida**. Juego con identidad visual propia y evidencias de usabilidad, accesibilidad y respuesta en dispositivos reales.

### Fase 6 · Instalación y evaluación del piloto familiar

- [ ] **6.1** Preparar la instalación local con PostgreSQL, una carpeta de música privada y configuración separada. Comprobar que el servicio escucha en la interfaz local del anfitrión y que se juega sin conexión a servicios de música. Crear copias de seguridad y ensayar la restauración.
- [ ] **6.2** Separar accesos de anfitrión y edición del catálogo. Probar permisos de clips, expiración, retirada, límites de solicitudes e invalidación de caché si existe.
- [ ] **6.3** Ejecutar pruebas de API y navegador, verificar los dos modos y cubrir la matriz mínima física. Registrar incidencias de bloqueo.
- [ ] **6.4** Revisar métricas del piloto y decidir ajustes de saldo, ventana de desafíos y distribución por décadas con datos de juego.
- [ ] **6.5** Incluir en la instalación las reglas breves, los créditos del repertorio y un procedimiento de retirada y corrección de canciones. Probar en familia con el primer lote de 30–50 cortes dobles y revisar resultados antes de ampliar.
- **Salida**. Primera versión familiar instalada, catálogo local verificado y forma de detectar y corregir incidencias en partidas y clips.

**Dependencias**. El camino de software es fases 0 → 1 y 2 → 3 → 5 → 6. La fase 4 empieza con el primer lote autorizado y converge antes de la publicación completa. Como estimación inicial para una persona desarrolladora, reservar **4–6 semanas de trabajo de software** hasta una beta de prueba. La primera instalación familiar se puede validar con 30–50 canciones mientras la fase 4 continúa. Programar el catálogo de 5.000 tras medir capacidad editorial y disponibilidad de archivos utilizables. La gestión del repertorio y su curación se estiman con el primer lote.

**Trabajo en Git**. Ramas cortas por fase a partir de `main`. Revisar cambios y pruebas antes de integrar. Los agentes pueden ejecutar commits y push con Javier Saguar como único autor y sin coautores. Declarar las variables de entorno de ejemplo sin secretos y mantener expedientes, másteres y material sin permiso de redistribución fuera de Git.

## 8. Pruebas y criterios de aceptación

### Casos de reglas y recuperación

| Caso | Resultado esperado |
| --- | --- |
| Inicio con 2 y 8 equipos | Cada equipo tiene 2 comodines, una carta inicial distinta y marcador de 1/10. Con 1 equipo se bloquea el inicio. |
| Huecos y mismo año | Pasan los límites inclusivos, ambos extremos y cualquier hueco compatible con cartas empatadas. Rechazar un hueco fuera de la línea del equipo activo. |
| Acierto local con desafío acertado | Gana el equipo activo y se cobra el desafío confirmado. |
| Dos rivales aciertan y el activo falla | La carta se concede al primer rival confirmado que eligió un hueco válido. El segundo pierde su ficha, recibe la explicación y no gana otra carta. |
| Pase y cierre de desafío | Pasar no gasta saldo. Revelar queda habilitado cuando deciden los rivales elegibles o se agotan los huecos. |
| Desafío duplicado o a destiempo | Rechazo sin cargos al usar el mismo equipo, elegir un hueco ya reservado, impugnar tras revelar o no tener saldo. |
| Comprar con saldo 2 | Una carta de otra familia, ubicada automáticamente y con saldo 0. Un doble clic solo produce una compra. |
| Comprar sin cartas, con saldo 1 o fuera de fase | Sin cargos y con el motivo en pantalla. El marcador permanece en su valor anterior. |
| Comprar la carta número 10 | Victoria inmediata antes de preparar el turno siguiente. El mismo principio se prueba con una colocación normal y con un desafío. |
| Ambos campos acertados y posición errónea | Se suma 1 comodín al equipo activo, aunque la canción se descarte o se adjudique al rival. |
| Una respuesta incompleta, alias y tope | Artista o título solos dan cero fichas. Un alias aprobado se acepta. El saldo no supera 5. |
| Pista adicional | Disponible solo en Primeros 10 s, tras la primera escucha y antes de confirmar. Un único cargo por turno, incluso con peticiones duplicadas y recargas. |
| Fallo definitivo del clip extra | Devolución única si procede, conservación de la carta y continuidad del turno. |
| Fallo definitivo del clip principal | Cambio de familia sin gasto ni puntuación, con la misma prioridad y el mismo equipo activo. |
| Reparto, compra y reemplazo | Ninguno reutiliza una familia ya asignada en esa partida. Los reintentos recuperan la asignación existente. |
| Catálogo pequeño o revocado | Relajar solo la ventana entre partidas. Si se agota el mazo elegible, terminar con el estado explicado. Las retiradas dejan de reproducirse. |
| Reinicio en pleno desafío | Mismos saldos, carta, huecos, prioridades, turno y próxima acción. |
| Vista pública antes de revelar | La respuesta tampoco aparece en las peticiones de red, nombres, metadatos de archivo o pistas de depuración de la interfaz. |
| Revancha y cambio de modo | Se reinicia la puntuación y el saldo. El mismo grupo conserva la memoria. Un grupo nuevo empieza su historial desde cero. |

### Partida de prueba guiada

Crear tres equipos con cartas de salida de años conocidos. Un equipo compra una carta antes de iniciar, el activo escucha el inicio y paga la pista icónica. Tras confirmar su posición, los otros dos colocan desafíos. Probar una ronda en la que el activo acierta pese a un desafío, y otra en la que acierta artista y título, falla la colocación y un rival gana. Recargar antes de revelar, retomar sin doble cargo y finalizar una partida con la décima carta. Iniciar una revancha en **10 s icónicos** para comprobar el estado de la ficha extra y la memoria entre partidas.

### Umbral de salida del piloto

- Primera prueba cerrada con 30–50 canciones y ambos clips comprobados. El objetivo completo sigue siendo 5.000 familias jugables y 10.000 clips aprobados, con procedencia verificable y uso compatible con el ámbito familiar. Mostrar el tamaño disponible del catálogo y cualquier reducción temporal.
- Partida completa con dos equipos y con tres o más equipos, con ambas selecciones de audio y los tres usos del comodín.
- Cero duplicados dentro de una partida y cero repeticiones evitables dentro de la ventana reciente en pruebas y simulaciones.
- Como objetivo inicial, desde **Escuchar** hasta el primer sonido en menos de 1,5 s en el percentil 95 con clip preparado y red estable. Medir aparte el tiempo que tarda en prepararse el clip y los fallos por navegador. El estado de carga y el control para reintentar deben ser visibles.
- Matriz mínima que incluya Chrome y Firefox de escritorio, Safari en iOS real, Chrome en Android real y salida a TV. Validar audio local y por altavoz Bluetooth si se usa en las pruebas, teclado, lector de pantalla y reducción de movimiento.
- Preservar el saldo y el resultado al reintentar o recargar. Documentar fallos, resultado de pruebas y los ajustes de balance decididos para la entrega.

## 9. Reparto entre dos agentes

### Agente 1 · Interfaz y experiencia de juego

**Propiedad exclusiva** de `apps/web/**`, incluidos componentes, estilos, recursos originales, simulador de desarrollo y pruebas Playwright. Lee los esquemas y ejemplos de `packages/contracts/` y solicita al agente 2 los cambios en ese paquete o en configuración compartida.

1. **Ronda con simulador.** Prototipar las direcciones visuales y montar configuración, escucha, colocación, desafío y resultado sobre un adaptador simulado. Usar estados públicos por fase y los ejemplos de contrato. Cubrir una compra, dos desafíos en tres equipos, un fallo de audio y una victoria.
2. **Integración.** Cambiar al adaptador HTTP conservando el flujo visual. Enviar `commandId` y `expectedVersion`, recuperar la partida al recargar y representar los errores definidos. Conectar un único reproductor con activación por gesto, pausa, repetición y recuperación. Si falta un caso del servidor, entregar al agente 2 el comando, la fase, la respuesta esperada y los pasos para reproducirlo.
3. **Cierre visual y pruebas.** Aplicar las skills de la sección 6. Verificar selección por toque y teclado, movimiento reducido, 320 px, zoom al 200 %, lectura en TV y audio en dispositivos físicos. Entregar pruebas Playwright de ambos modos y evidencias de partidas con dos y tres equipos. El mismo guion debe pasar con la simulación y con la API real.

### Agente 2 · Motor, API, catálogo e infraestructura

**Propiedad exclusiva** de `apps/api/**`, `packages/game/**`, `packages/contracts/**`, `db/**`, `tools/catalog/**`, `fixtures/**` compartidos y `.github/**`. Es el único agente que modifica la configuración de raíz, los archivos de contenedores compartidos y el archivo de bloqueo. Coordina con interfaz los cambios de dependencias en `apps/web/package.json` y genera el lockfile a partir de los cambios acordados.

1. **Entorno y contrato.** Entregar una estructura instalable y el contrato inicial con comandos, estado público, errores y ejemplos reproducibles en JSON. Incluir los estados de compra, desafío, audio fallido y victoria. La interfaz consume ese contrato mientras avanza el servidor.
2. **Motor y API.** Implementar puntuación, comodines, persistencia, sorteos y entrega de clips con fixtures propios. Entregar una URL local, un comando de arranque y un comando de carga del catálogo de prueba. Verificar que repetir una solicitud produce un solo movimiento de saldo y que el estado de una carta oculta carece de los datos de respuesta.
3. **Catálogo e infraestructura.** Preparar la importación, validación y retirada. Entregar lotes de 30–50, 300, 1.000 y 5.000 pistas según se obtengan los permisos pertinentes. Avanzar con audio autorizado de prueba mientras se tramita el repertorio. Documentar la restauración de la base y comprobar los permisos de entrega.

### Bases de trabajo y entregas conjuntas

1. **Tramo inicial.** Tras incorporar el plan a `main`, Javier prepara dos worktrees desde la misma revisión. Propuesta de rama `feat/interfaz-juego` en `../Hitster-interfaz` y `feat/motor-catalogo` en `../Hitster-motor`. Cada agente escribe en su worktree y en sus rutas exclusivas. Usar directorios y puertos de ejecución independientes si los dos levantan el proyecto al mismo tiempo.
2. **Primer punto de entrega.** El agente 2 publica para revisión el entorno base, el contrato de partida v1 y datos de ejemplo. Hasta que esa base se integre, el agente 1 puede avanzar en prototipos visuales con su HTML y datos locales. Ambos sincronizan esa misma revisión cuando Javier la incorpora.
3. **Desarrollo paralelo.** El agente 1 construye la ronda contra el simulador y el agente 2 contra datos de prueba. Una petición de cambio de contrato debe indicar la pantalla, comando, ejemplo de entrada y salida y criterio de aceptación. El dueño edita el código compartido y avisa al otro antes de actualizar la referencia. Preferir cambios compatibles hasta integrar el consumidor.
4. **Segundo punto de entrega.** El agente 2 entrega el servidor de desarrollo y la semilla. Cada agente ejecuta las pruebas de su carril. El agente 1 conecta los adaptadores y comprueba la partida guiada de la sección 8. Revisar la respuesta del servidor junto con la vista en la que se usa antes de cerrar el contrato.
5. **Integración y publicación.** Revisar `git status --short --untracked-files=all` y `git diff --name-only` en cada worktree. El propietario arregla los conflictos de su carril. Los agentes pueden integrar y publicar las entregas con Javier Saguar como único autor y sin coautores. Ejecutar CI con ambos cambios unidos, repetir las pruebas en dispositivos físicos y cerrar los defectos en el worktree correspondiente.
6. **Cambios cruzados.** Raíz, CI, contrato y lockfile se solicitan al agente 2. Componentes, estilos, simulación y E2E se solicitan al agente 1. Si una incidencia atraviesa las dos partes, acordar primero el comportamiento esperado y repartir las ediciones por propietario. Revisar los cambios a este plan en la integración con Javier.

| Punto de control | Agente 1 · Interfaz | Agente 2 · Motor y catálogo |
| --- | --- | --- |
| Prototipo | Ronda navegable con datos simulados y dirección visual elegida | Esquemas, ejemplos públicos y primer ensayo de clips |
| Demo inicial | Ambos modos, compra, desafío y victoria contra la API | Motor y persistencia, clips autorizados y lote de 30–50 |
| Beta cerrada | Auditoría visual, accesibilidad y prueba de cinco revanchas | Sorteo con memoria, instrumentación y lotes de 300 y 1.000 |
| Piloto | Pruebas conjuntas y acabado del flujo de juego | 5.000 canciones elegibles, funcionamiento del audio y retirada ensayada |
