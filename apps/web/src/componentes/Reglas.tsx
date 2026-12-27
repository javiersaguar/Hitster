import type { ReactElement } from 'react';
import { Dialogo } from './Dialogo';

export function Reglas({ trigger }: { trigger: ReactElement }) {
  return (
    <Dialogo trigger={trigger} title="Cómo se juega">
      <div className="reglas">
        <h3>El turno</h3>
        <ol>
          <li>Escuchad un trozo de una canción.</li>
          <li>Arrastrad la carta al hueco de vuestra línea donde encaja su año.</li>
          <li>Los demás equipos pueden hacer HITSTER si creen que va en otro sitio.</li>
          <li>Se revela el año, el título y el artista. Si acertasteis, la carta es vuestra.</li>
        </ol>
        <p>Si el año coincide con el de una carta de la línea, valen los dos lados.</p>
        <h3>El contador</h3>
        <p>
          Es opcional: al preparar la mesa elegís entre 20 segundos y 2 minutos. Cuenta desde que termina la canción o desde que un
          rival acepta el HITSTER, y se para mientras suena. Al llegar a cero, la carta se queda donde esté puesta. Si no está puesta, el equipo pierde
          el turno; en un HITSTER, pierde la ficha.
        </p>
        <p>Aparte, podéis poner un límite de 5 segundos a 1 minuto para decir si se hace HITSTER. Si se acaba, es un no y no gasta ficha.</p>
        <h3>Las fichas</h3>
        <dl>
          <div><dt>Comprar una carta</dt><dd>2 fichas. Al preparar la mesa elegís si se compra una del mazo antes de cada turno o la canción que está sonando</dd></div>
          <div><dt>HITSTER</dt><dd>1 ficha, aciertes o no. Se gasta al decir que sí y no se puede cancelar</dd></div>
          <div><dt>Escuchar la parte icónica</dt><dd>1 ficha, en el modo Primeros segundos</dd></div>
          <div><dt>Pedir una pista del año</dt><dd>1 ficha, si se activa al preparar la mesa. Cuenta algo que pasó el año de la canción. Una por turno, después de oírla</dd></div>
          <div><dt>Acertar artista y título</dt><dd>Se dicen en voz alta. Al ver la solución, sumáis 1 ficha, hasta un máximo de 5</dd></div>
        </dl>
        <h3>El HITSTER</h3>
        <p>
          Cada rival puede elegir un hueco libre. Si el equipo del turno falla, la carta se la lleva el primer rival que confirmó un hueco
          correcto. Si nadie acierta, se descarta.
        </p>
        <h3>Ganar</h3>
        <p>Gana el primer equipo que reúne las cartas elegidas al preparar la mesa, contando las de salida. Si no lo cambiáis, son 10.</p>
        <p>Para igualar la mesa, al prepararla podéis dar cartas de ventaja a los equipos que queráis.</p>
      </div>
    </Dialogo>
  );
}
