# Peticiones al agente 2

La interfaz ya consume el contrato HTTP v1 de `packages/contracts`. Los tipos locales de
`src/contrato/tipos.ts` coinciden con ese paquete, más el `roundId` opcional de `ReportPlayback`.
Cuando `packages/contracts` esté en esta rama, `tipos.ts` puede reexportarlo.

## Cubierto por el contrato v1

Las peticiones 2 a 10 de la primera entrega están en la API: reproducción, fallo de pista,
cambio de canción, rivales pendientes, resultado explicado, compras de la ventana, final sin
ganador, `GET /games/current` y `POST /games/:id/answer-reports`.

## Cubierto después

- `POST /games` cierra la partida abierta del mismo grupo y conserva el historial.
- `AwardSpokenAnswer` suma la ficha dicha en voz alta.
- `CardView.cover` envía la miniatura.
- `GET /catalog` permite avisar si el mazo es corto.

## Pendiente

| | Petición | Bloquea la integración |
| --- | --- | --- |
| 1 | Semilla o mazo fijado en la demo de la API | No. Las pruebas leen PostgreSQL solo para conocer la canción oculta |

### 1. Mazo fijado para la demo

Las pruebas de navegador contra la API necesitan años conocidos para el guion de tres equipos.
Hoy leen `games.state` y `catalog_songs.metadata` en la base local. Un `seed` o un `script` de
demo en `POST /games` evitaría ese atajo. No debe existir en la instalación familiar.
