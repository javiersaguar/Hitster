# Interfaz del juego

Partida completa para una tableta compartida y de 2 a 8 equipos. Las pantallas hablan solo
con `GameClient`: en local pueden usar el simulador o la API. La carta del turno se arrastra
hasta un hueco; el artista y el título se dicen en voz alta.

El nombre, HITSTER-Festival edition, está en `src/marca.ts` y en `index.html`.

## Ejecutar la demo simulada

```bash
cd apps/web
npm install --no-package-lock
npm run dev
```

Abre http://localhost:5273. El lockfile lo genera el agente 2 desde la raíz, por eso aquí no se crea.

Para enseñarla desde otro dispositivo de la misma red: `npm run dev -- --host`.

Las canciones y los artistas son inventados y el audio se sintetiza en el navegador.

## Jugar contra la API

La API tiene que estar en `http://127.0.0.1:5174`. Vite reenvía `/games`, `/groups` y `/catalog` a ese puerto
para que la cookie de grupo y el audio viajen por el mismo origen.

```bash
cd apps/web
npm run dev:api
```

Abre http://localhost:5273. La prueba de sonido sigue usando el audio propio de la web.

## Probar casos difíciles

En una partida simulada, las opciones del simulador se guardan en
`localStorage` bajo `microsurco.sim.opciones`. Ahí se puede hacer fallar el
siguiente fragmento una vez o siempre, acortar la escucha a 2 segundos en
partidas nuevas y ver la solución del turno.

La solución está en el almacenamiento del navegador. Es aceptable en la demo, y la API real no
envía la canción oculta antes de revelar.

## Pruebas

```bash
npm test                         # reglas del simulador y cliente HTTP
npx playwright install --with-deps chromium firefox webkit  # solo la primera vez
npm run test:e2e                 # partidas simuladas en el navegador
npm run test:e2e:api             # el mismo guion contra la API
npm run build                    # tipos y versión de producción
```

| Archivo | Qué comprueba |
| --- | --- |
| `e2e/partida.spec.ts` | Dos equipos hasta la décima carta, con compras, desafío y revancha. Victoria por compra. |
| `e2e/ronda-tres.spec.ts` | Tres equipos con dos desafíos. Empate de año y orden de confirmación. |
| `e2e/audio.spec.ts` | Diez segundos en cada modo, repetición, reintento, cambio de canción y devolución de la pista. |
| `e2e/recuperacion.spec.ts` | Recargas a media escucha y a medio desafío, y respuestas perdidas sin doble cobro. |
| `e2e/teclado.spec.ts` | Una ronda entera sin ratón. |
| `e2e/accesibilidad.spec.ts` | Axe AA en cada pantalla, 320 px con ocho equipos, tamaño táctil y movimiento reducido. |
| `e2e/salida-y-vuelta.spec.ts` | Cambio de pestaña, salir y continuar, volumen en móvil, sitio elegido a la vista, aviso de respuesta y viaje de la carta. |
| `e2e/mandos.spec.ts` | Tele y móviles: sala, equipos, carta en directo, HITSTER desde el rival y lector del QR. |
| `e2e/contador.spec.ts` | Tele y dos tabletas: contador, tictac, bordes y decisión a cero; música de la solución; pantalla final compartida y sin deslizar; revancha iniciada desde la tele o desde cualquier tableta. |
| `e2e/movil.spec.ts` | El turno y el HITSTER caben en un móvil en vertical y en apaisado. Pantalla completa. |
| `e2e/ventaja.spec.ts` | Cartas de ventaja para un equipo y pista del año: se cobra, no dice el año, sigue al recargar y la revancha conserva ambas. |
| `e2e/sorteo.spec.ts` | Ruleta para repartir a la gente: una persona por tirada y equipo, cerrar a medias, y los equipos en la mesa y en la sala de la tele. |
| `e2e/api.spec.ts` | El guion de la sección 8 contra la API: dos y tres equipos, ambos modos, fallo de audio, recarga, teclado y revancha. |

`accesibilidad` y `ronda-tres` se ejecutan también con un móvil emulado. `audio`, `partida` y
`salida-y-vuelta`, también en Firefox y WebKit. Lo que pide aparatos y personas está en
[PRUEBAS-MESA.md](PRUEBAS-MESA.md). `test:e2e:api` necesita la
API, PostgreSQL y el contenedor `hitster-motor-db-1` para leer la canción oculta solo en la prueba.

## Cómo está montado

```
src/contrato/      Tipos de `@hitster/contracts`, interfaz GameClient y cálculo de huecos
src/api/           Cliente HTTP de la partida
src/simulador/     Motor, catálogo inventado, sintetizador y cliente simulado
src/audio/         Reproductor único y su unión con el turno; música de la solución y del final
src/partida/       Estado de la partida, envío de comandos, contador y resumen final
src/pantallas/     Una pantalla por fase
src/componentes/   Disco, línea temporal, cartas, fichas y diálogos
src/estilos/       base, mesa y pantallas
prototipos/        Las tres direcciones visuales exploradas
```

Las pantallas solo conocen `GameClient`. `src/main.tsx` elige el simulador o `HttpClient` según
`VITE_HITSTER_API`. Lo que falta por acordar está en [PETICIONES.md](PETICIONES.md).

Los prototipos se ven en http://localhost:5273/prototipos/ronda.html mientras corre `npm run dev`.
No entran en la versión de producción.

## Mandos por QR

La pantalla con la partida y el sonido abre una sala y enseña un QR. Cada móvil que lo escanea es un
mando. Se encuentran a través de `/signal` y abren un canal directo WebRTC; si la wifi no deja que los
dispositivos se vean, los mensajes de la partida pasan por `/signal` (nunca el audio) y el mando sale
como «por internet». Si el móvil se bloquea o se corta la red, vuelve solo a su sitio.

- En casa, `servidor/senales.ts` va dentro del servidor de Vite y guarda todo en memoria.
- En Vercel, `api/signal.ts` guarda las salas en Redis (Upstash). Lee `KV_REST_API_URL` y
  `KV_REST_API_TOKEN`, que pone la integración al conectarla al proyecto. Sin ellas responde 503 y la
  app avisa de que ese servidor no deja conectar mandos.
- Salas y mensajes caducan a las dos horas. El código del QR es la única llave de la sala.
- **La carta en directo no es parte de la partida.** El mensaje `aim` dice qué hueco señala un equipo y si
  aún lleva la carta en la mano. La pantalla comprueba que le toca (`acceptAim`) y lo reparte a los demás.
  No se guarda. Por internet solo viajan los huecos elegidos, no el arrastre, para no gastar mensajes.
- **El contador lo lleva la pantalla (`partida/reloj.ts`).** Manda `clock` a los mandos solo cuando arranca, se para o
  desaparece, con el tiempo que queda y no con una hora, porque los relojes de cada aparato no coinciden. A cero decide ella.
- **La música (`audio/musica.ts`) va aparte del disco.** La parte icónica al ver la solución, el popurrí del ganador y el tictac
  suenan con Web Audio, solo en la pantalla.
- **Lector del QR (`mandos/lector.ts`).** La app instalada del iPhone no recibe enlaces de la cámara, así que
  lleva su propio lector. `jsqr` se descarga al abrir la cámara y la imagen no sale del móvil. Solo acepta
  códigos de esta misma dirección.

## Decisiones de interfaz

- **Papel de festival.** Fondo crema, tinta marina y coral para la acción. El color del equipo
  tiñe su placa y su línea, siempre con un dibujo propio y su nombre.
- **El disco es el botón de escucha.** Gira mientras suena, el brazo se apoya y el ecualizador
  sigue el audio. El aro tiene diez tramos, uno por segundo.
- **Las cartas son fundas.** Cada canción de la demo tiene una carátula original en
  `public/caratulas`. El repertorio es inventado, así que no hay portadas comerciales que descargar.
- **La carta se arrastra entre las de la línea.** Las cartas vecinas se apartan para dejar sitio.
  El sitio sigue siendo un botón de opción nativo, con toque, ratón, flechas y lector de pantalla.
- **HITSTER y solución son carteles.** Tras colocar, cada rival decide en un cartel teñido con su
  color, con la línea del otro equipo debajo y la carta donde la ha puesto. Al revelar, la funda gira y enseña año, título y artista.
- **Salir, los mandos y la pantalla completa son los únicos controles fijos durante la partida.** La partida queda guardada y el audio se pausa.
- **La pestaña oculta pausa el disco.** Al volver sigue donde estaba y no gasta la repetición.
- **La carta viaja a su equipo** al comprarla y al aceptar el resultado. Si cambia de manos, se ve a dónde va.
- **Tablero para la TV.** Desde 1600 x 850 crecen el equipo, las cartas, las fichas y el año.
- **Se puede elegir hueco mientras suena.** Confirmar se activa al terminar la primera escucha.
- **Fichas** es la palabra que ve la mesa para los comodines.
- **Movimiento.** Solo en eventos de la partida: escucha, hueco abierto, HITSTER, revelación,
  acierto, fallo y victoria. Con movimiento reducido quedan los fundidos.
- **La portada es la noche del festival.** Fuegos artificiales, disco en marcha y cartas que caen en
  su hueco, en bucle. Un toque lanza un cohete y el disco se puede empujar. El botón de la esquina
  pausa todo, y con movimiento reducido queda una imagen fija.
- Las referencias visuales están en `referencias-diseno/`.
