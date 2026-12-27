# Contrato HTTP v1 para la interfaz

Los tipos públicos están en `@hitster/contracts`. El flujo mantiene las fases, los campos y los comandos que usa el simulador de la interfaz. Importar con `import type` al consumir únicamente tipos.

La cookie `hitster_group` se establece en la primera creación. Para que el navegador la use también al pedir audio, configurar un proxy en Vite para `/games` y `/groups` al puerto `5174` y usar URLs relativas. Durante desarrollo, la prueba de sonido puede seguir usando su audio propio en la web.

| Operación | Petición | Respuesta |
| --- | --- | --- |
| Crear partida | `POST /games` con `CreateGameInput` | `201` y `CommandResult`. Si el grupo ya tenía una partida abierta, la cierra sin ganador y conserva el historial. |
| Tamaño del catálogo | `GET /catalog` | `{ families }`. Antes de empezar, avisar si hay menos de `equipos × salida + 3 × (objetivo − salida)` familias. |
| Recuperar partida en curso | `GET /games/current` | `GameView` o `null` |
| Consultar partida | `GET /games/:id` | `GameView`. `404` con respuesta vacía si no pertenece al grupo. |
| Aplicar acción | `POST /games/:id/commands` con `CommandEnvelope` | `CommandResult` con la versión vigente. |
| Escuchar clip | `GET /games/:id/audio/:ref` | Audio WAV o MP3. Admite rangos de bytes. |
| Escuchar una carta a la vista | `GET /games/:id/cards/:songId/audio` | Parte icónica de una carta de cualquier línea o de la solución que se está viendo. `404` si aún no se ha revelado. |
| Avisar sobre una respuesta | `POST /games/:id/answer-reports` con `{ roundId, field }` | `CommandResult` sin cambiar de versión. `field` es `artist` o `title`. Sin respuesta escrita se toma como dicha en voz alta. |
| Crear otro grupo habitual | `POST /groups` | `{ ok: true }` y nueva cookie. Las partidas anteriores quedan en el grupo previo. |

## Ejemplos de entrada

```json
{
  "mode": "intro",
  "teams": [
    { "name": "Salón", "badge": 0 },
    { "name": "Cocina", "badge": 1 }
  ]
}
```

```json
{
  "commandId": "accion-local-001",
  "expectedVersion": 1,
  "command": { "type": "StartGame" }
}
```

```json
{
  "commandId": "accion-local-003",
  "expectedVersion": 3,
  "command": { "type": "ReportPlayback", "clip": "main", "event": "started", "roundId": "turno-1" }
}
```

`CreateGameInput` admite además `targetCards` (3 a 20, 10 por defecto), `startingCards` (1 a 5, 1 por defecto y siempre menos que `targetCards`) y `purchaseTiming`:

- `between_turns`, por defecto: `BuyCard` se acepta entre turnos, de cualquier equipo, y da una carta del mazo.
- `during_song`: `BuyCard` se acepta del equipo del turno desde que la canción empieza a sonar hasta que confirma. Se queda esa canción ya colocada, sin desafíos ni ficha por acertarla. La fase pasa a `result` con `round.result.purchased` y `round.placement` a `null`.

Con `fame: { from, to }` (enteros de 0 a 10) solo se juega con canciones cuyo índice de conocida en España caiga en ese tramo, ambos extremos incluidos. Sin el campo, o con `null`, entran todas, también las que no tienen índice. `GET /catalog` devuelve en `byFame` cuántas familias hay por índice, género y año.

Con `turnSeconds` (entero de 20 a 120) la partida lleva contador. El tiempo lo cuenta la pantalla que tiene la partida, no el servidor: empieza al terminar la canción (`placing`) o cuando un rival acepta el HITSTER, y se para mientras suena. A cero envía `SubmitPlacement` o `Challenge` con el hueco señalado. Si no hay hueco, envía `TimeOut` con el `roundId`, o `PassChallenge` con `forfeit: true` en un HITSTER, que no devuelve la ficha.

Un rival acepta con `AcceptChallenge`: paga `costs.challenge` en el momento y `round.accepted` pasa a su `id` hasta que envía `Challenge` con el hueco. No se puede cancelar: un `PassChallenge` normal se rechaza, y `forfeit` solo vale en partidas con `turnSeconds`. `Challenge` sin aceptar antes también vale y cobra entonces.

Con `challengeSeconds` (entero de 10 a 30) cada rival tiene ese tiempo para decir si hace HITSTER. También lo cuenta la pantalla: a cero envía `PassChallenge`. No depende de `turnSeconds`, que sigue marcando el tiempo para elegir hueco una vez aceptado.

Cada equipo de `teams` admite `headStart`: cartas que recibe de más al empezar. Con las de salida tiene que quedar por debajo de `targetCards`. El mínimo de familias para crear la partida sube con las cartas repartidas de más.

Con `clues: true` hay pista del año. Desde que termina la canción hasta que confirma, el equipo del turno envía `UnlockClue`, paga `costs.clue` (1 ficha) y `round.clue` pasa de `null` a algo que ocurrió el año de la canción. Es una por turno: un segundo envío no cobra. Sale al azar de `clues-data.ts` sin repetir hasta agotar las del año, y se descartan las que nombran la canción o a su artista.

El equipo activo se sortea. La versión inicial es 1. Para reproducir la primera ronda, crear la partida, ejecutar `StartGame` y `StartTurn`, leer `round.main.ref` y servir la URL de audio.

## Recuperación y errores

- Tras un fallo de transporte, reenviar el mismo `commandId` con el mismo comando. Si ya fue aplicado, devuelve el estado actual y el saldo queda intacto.
- En `version_conflict` se indica la versión vigente. La interfaz puede actualizar la vista y pedir confirmación. Al notificar reproducción, incluir `roundId` para que una respuesta atrasada no modifique otro turno.
- La pista aparece en `round.hint` en modo `intro`. Antes de cobrar se comprueba que existe el archivo. Tras dos fallos, el cliente puede enviar `ReportHintFailure`. `ReplaceCard` reemplaza un clip principal que falla en `listening`.
- `pendingRivals` contiene los rivales que aún pueden decidir. `Reveal` se acepta cuando la lista queda vacía. La vista incluye `round.result` con el año, los huecos válidos, el resultado de cada desafío y los movimientos de fichas.
- Tras revelar, `AwardSpokenAnswer` suma 1 ficha al equipo del turno si artista y título se dijeron bien. Un segundo envío no vuelve a sumar y el saldo no pasa de 5.
- `TimeOut` pasa a `result` con `timedOut: true`: nadie se lleva la carta, no hay desafíos ni ficha por artista y título.
- `Continue` acepta la solución. Si era la última carta, la partida sigue en `finished` y `round` pasa a `null`: es la señal para enseñar la pantalla final en todos los dispositivos.
- `TeamView.stats` lleva los turnos resueltos y las fichas gastadas para el resumen final. Las partidas anteriores a este campo no lo traen.
- `CardView.cover` trae la miniatura cuando el catálogo la tiene. La carta oculta no aparece en la vista.
- Una familia cuenta en el historial del grupo al repartirla, al comprarla o al oír el primer clip del turno. La repetición y la pista extra no añaden otra exposición.
- Las escrituras devuelven `400` para configuración inválida, `404` para partida ajena o ausente, `409` para conflicto de versión y `422` para una acción rechazada por reglas. En respuestas de partida, el cliente debe leer `CommandResult` también en esos estados.
