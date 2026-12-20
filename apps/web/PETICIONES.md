# Peticiones al agente 2

La interfaz ya consume el contrato HTTP v1 de `packages/contracts`. Los tipos locales de
`src/contrato/tipos.ts` coinciden con ese paquete, más el `roundId` opcional de `ReportPlayback`.
Cuando `packages/contracts` esté en esta rama, `tipos.ts` puede reexportarlo.

## Cubierto por el contrato v1

Las peticiones 2 a 10 de la primera entrega están en la API: reproducción, fallo de pista,
cambio de canción, rivales pendientes, resultado explicado, compras de la ventana, final sin
ganador, `GET /games/current` y `POST /games/:id/answer-reports`.

## Pendiente

| | Petición | Bloquea la integración |
| --- | --- | --- |
| 1 | Raíz, workspaces y lockfile en esta rama | Sí, para instalar desde la raíz y leer `@hitster/contracts` |
| 2 | Cerrar o sustituir la partida abierta del mismo grupo | No. Ahora la web abre otro grupo con `POST /groups` |
| 3 | Semilla o mazo fijado en la demo de la API | No. Las pruebas leen PostgreSQL solo para conocer la canción oculta |
| 4 | Ficha por artista y título dichos en voz alta | Sí, para jugar contra la API. El simulador ya acepta `AwardSpokenAnswer` |
| 5 | Carátula en la carta pública | No. La web resuelve la miniatura por id o por título y artista |

### 1. Raíz, workspaces y lockfile

`apps/web/package.json` no añade dependencias nuevas. Hace falta que esta rama reciba la raíz
del motor, con `apps/web` como workspace, para `npm ci` y `npm run build -w @hitster/web`.

### 2. Sustituir una partida abierta

Pantalla de configuración. Si el grupo ya tiene una partida sin terminar, `POST /games` responde
`not_allowed`. La mesa, al pulsar **Empezar**, espera que se cierre la anterior y se conserve el
historial del grupo, como dice el texto «Al empezar se cierra la partida que teníais guardada.»

Propuesta: aceptar `POST /games` cuando ya hay una partida abierta, marcarla `finished` sin
ganador y crear la nueva en el mismo grupo. Criterio: **Continuar partida** deja de ofrecer la
anterior y una revancha sigue reutilizando el grupo.

Mientras tanto, el cliente HTTP llama a `POST /groups` y crea la partida en un grupo nuevo.

### 3. Mazo fijado para la demo

Las pruebas de navegador contra la API necesitan años conocidos para el guion de tres equipos.
Hoy leen `games.state` y `catalog_songs.metadata` en la base local. Un `seed` o un `script` de
demo en `POST /games` evitaría ese atajo. No debe existir en la instalación familiar.

### 4. Ficha dicha en voz alta

La mesa ya no escribe artista ni título. Tras revelar, **Sumar 1 ficha** registra que se acertaron
los dos. Hace falta un comando en `POST /games/:id/commands`, fase `result` o `finished`:

```json
{ "type": "AwardSpokenAnswer" }
```

Criterio: suma 1 ficha al equipo del turno una sola vez, respeta el máximo de 5 y deja el
movimiento `answer` en el resultado. Un segundo envío no vuelve a sumar.

### 5. Carátula en la carta pública

Las 67 canciones de la demo ya tienen miniatura en `catalog_songs.metadata.cover` y el SVG en
`metadata.coverSvg`. `CardView` sigue sin ese campo. Si la API lo envía, la mesa lo usará.
Mientras tanto busca `/caratulas/{id}.svg` o el título y el artista.
