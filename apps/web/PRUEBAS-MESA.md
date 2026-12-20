# Pruebas de mesa y de dispositivos

Estado: **sin realizar**. Hacen falta personas y aparatos reales.

## Partidas

El objetivo es jugar entre 8 y 12. Esta tanda cubre los tres tamaños y los dos modos.

| Partida | Equipos | Modo | Fecha | Dónde dudaron | Qué cambiaríais |
| --- | --- | --- | --- | --- | --- |
| 1 | 2 | Primeros 10 s | | | |
| 2 | 2 | 10 s icónicos | | | |
| 3 | 2 | Primeros 10 s | | | |
| 4 | 3 | Primeros 10 s | | | |
| 5 | 3 | 10 s icónicos | | | |
| 6 | 3 | Primeros 10 s | | | |
| 7 | 4 | Primeros 10 s | | | |
| 8 | 5 o más | 10 s icónicos | | | |

Jugad contra la API, porque el simulador no guarda las horas. Al terminar:

```bash
npm run playtest:report
```

Saca de cada partida la duración típica y máxima del turno, las fichas gastadas en compras, HITSTER y
pistas, los aciertos de artista y título, los fallos de audio y los avisos de respuesta válida.
La duración va de **Empezar turno** a **Aceptar**. El último turno no cuenta, porque acaba en el final.

Durante la partida, quien observa no ayuda y apunta solo esto:

- La pregunta exacta que hace la mesa y en qué pantalla.
- Si alguien pulsa donde no es, o espera algo que no llega.
- Si entienden sin ayuda cuándo se puede decir HITSTER y cuándo se suma la ficha.
- Si el final de cada turno queda claro para todos, también para quien está lejos.

## Dispositivos

Para abrir la mesa desde otro aparato de la misma red: `npm run dev:api -w @hitster/web -- --host`.

| Comprobación | iPhone, Safari | Android, Chrome | TV |
| --- | --- | --- | --- |
| El fragmento suena entero al primer toque | | | |
| El control de volumen cambia el sonido | | | |
| Al cambiar de pestaña se pausa y al volver sigue donde estaba | | | |
| Al bloquear y desbloquear, el disco vuelve a sonar | | | |
| Una llamada o una alarma no gasta la escucha | | | |
| La carta se arrastra sin mover la página | | | |
| Desde el sofá se leen equipo, cartas, fichas y año | no aplica | no aplica | |

En iPhone conviene repetir el volumen con el interruptor de silencio puesto y quitado.
