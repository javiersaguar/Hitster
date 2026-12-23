# Hitster

Juego local de cronología musical para una mesa familiar. La primera instalación usa el navegador del ordenador anfitrión, PostgreSQL local y una carpeta de clips fuera de Git.

## Ejecutar el motor con canciones inventadas

Requiere Node.js 22, npm y Docker Compose. Desde el worktree del motor:

```bash
nvm use
npm ci
docker compose up -d --wait db
npm run seed:demo
HITSTER_CATALOG=demo npm run dev:api
```

La API escucha en `http://127.0.0.1:5174`. La semilla genera 67 canciones y melodías ficticias con dos cortes cada una. `HITSTER_CATALOG=demo` selecciona ese mazo. Sin esa variable, la API ofrece el catálogo familiar local importado.

La configuración de base de datos, puerto y carpeta de clips se puede cambiar copiando `.env.example` a `.env`. El servidor escucha en la interfaz local del anfitrión. La interfaz puede conectarse a través de un proxy del mismo origen durante desarrollo.

- [Contrato HTTP e integración de interfaz](packages/contracts/README.md)
- [Preparación de una biblioteca de audio local](tools/catalog/README.md)

## Verificar el motor

```bash
npm run typecheck
npm test
npm run simulate:deck
HITSTER_TEST_DATABASE_URL=postgres://hitster:hitster@127.0.0.1:5547/hitster npm test
```

La simulación ejecuta 10.000 partidas sintéticas usando las cuotas del piloto. El último comando añade las pruebas HTTP con PostgreSQL. Usan un esquema propio que se elimina al finalizar. La migración se aplica automáticamente al arrancar la API, cargar la demo o importar canciones.

La fase de una partida y los identificadores de comando se guardan en la base de datos. Recargar el navegador o reiniciar la API conserva el turno. La cookie del anfitrión identifica el grupo. El historial persiste para una revancha.

Si se crea otra partida con una abierta, la anterior se cierra sin ganador y el grupo sigue igual. Tras revelar, la mesa puede sumar la ficha de artista y título con `AwardSpokenAnswer`. `GET /catalog` dice cuántas familias hay; con menos de `equipos × salida + 3 × (objetivo − salida)` conviene avisar antes de empezar. Una familia entra en el historial al repartir la carta inicial, al comprarla o al oír el primer clip del turno.

## Paquetes de canciones

Al crear la partida se elige con qué canciones se juega: Todo, Temazos, En español, Discoteca, Urbano, Niños, Verbena, Guateque, Rock o Navidad. Cada paquete trae su paleta de colores (`apps/web/src/estilos/paquetes.css`) y los demás filtros acotan dentro de él.

- Temazos son las canciones con un índice de conocida de 8 o más. Guateque, las de 1979 o antes.
- Los demás salen de un CSV con una columna por paquete y una `x` en cada canción que entra. Para cambiarlos se edita ese CSV y se regenera `packages/contracts/src/packs-data.ts`:

```bash
npx tsx tools/catalog/packs.ts /ruta/a/paquetes.csv
```

El fichero generado solo guarda huellas de artista y título. Por eso cambiar un paquete no obliga a volver a importar las canciones en cada dispositivo: basta con publicar la web.

## Jugar en la tele con mandos

El ordenador conectado a la tele abre el juego, tiene la partida y pone el sonido. Los móviles son los mandos:

1. En el ordenador, «Jugar en la tele». Sale el código QR y la lista de equipos.
2. Cada móvil escanea el código, elige equipo y le pone nombre. Vale la cámara, que lo abre en el navegador, o «Unirse con el QR» desde la app instalada, que lo abre a pantalla completa.
3. En el ordenador, «Elegir canciones» y «Empezar». Los móviles entran solos en la partida.

Vale un móvil para todos o uno por equipo, sin elegirlo antes: cada móvil lleva su equipo y los que no tengan móvil. Con uno solo se juega entero. Si a un móvil se le bloquea la pantalla, se le guarda el equipo tres minutos.

Van mejor en la misma wifi que el ordenador. Si la wifi no deja que se vean entre ellos, los mensajes pasan por el servidor y tardan algo más. Durante la partida, «Mandos» vuelve a enseñar el código por si se une otro móvil. Si se recarga la página del ordenador hay que escanearlo de nuevo.

Mientras un equipo coloca su carta, la tele y los demás móviles la ven moverse por la línea. En «¿HITSTER?» sale la línea del otro equipo con la carta donde la ha puesto. Una carta ya colocada se puede cambiar de sitio, o soltar fuera de la línea para devolverla al principio.

### A pantalla completa

- **Ordenador, tele y Android:** botón de las cuatro esquinas, arriba. En Android entra solo al elegir equipo.
- **iPhone y iPad:** Safari no deja que una web ocupe toda la pantalla. Hay que instalar la app: compartir, «Añadir a pantalla de inicio», y entrar desde el icono con «Unirse con el QR». La primera vez pide permiso para la cámara.

### Usar otro ordenador como pantalla

No hay que instalar nada, solo Chrome o Edge:

1. Abrir https://hitster-festival.vercel.app.
2. «Canciones sin conexión» y «Elegir paquete», con el `hitster.tar` del disco. Se guarda en ese navegador y solo se hace una vez.
3. Poner la tele como salida de sonido y tocar «Jugar en la tele».

La pantalla no se apaga mientras hay una partida o una sala abierta.

## Pruebas de mesa

`npm run playtest:report` resume las últimas partidas: duración de los turnos, uso de fichas y fallos de audio. La hoja para apuntar el resto está en `apps/web/PRUEBAS-MESA.md`.

## Copia de seguridad

Con la base en marcha:

```bash
npm run backup
npm run restore -- .runtime/backups/AAAAMMDD-HHMMSS
```

La copia guarda `hitster.sql` y la carpeta de clips (`HITSTER_AUDIO_DIR`, por defecto `.runtime/audio`) bajo `.runtime/backups/`. Restaurar sustituye la base y los clips. Esas carpetas no entran en Git.
