import {
  BalloonIcon, CheckCircleIcon, ConfettiIcon, DiscoBallIcon, FireIcon, GuitarIcon, LightningIcon, RadioIcon, SneakerIcon, TreeEvergreenIcon,
  VinylRecordIcon, type Icon,
} from '@phosphor-icons/react';
import { useLayoutEffect, type ChangeEvent, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import type { CatalogInfo, PackId } from '../contrato/tipos';
import { sinMovimiento } from './Vuelo';

interface Paquete {
  id: PackId | null;
  name: string;
  /** Qué sale en él. Se lee debajo de las tarjetas. */
  text: string;
  Icon: Icon;
}

/** Sin paquete salen todas las canciones, con la paleta de siempre. */
export const PAQUETES: readonly Paquete[] = [
  { id: null, name: 'Todo', text: 'Todas las canciones, de todos los estilos.', Icon: VinylRecordIcon },
  { id: 'temazos', name: 'Temazos', text: 'Solo las que se sabe casi todo el mundo.', Icon: FireIcon },
  { id: 'espanol', name: 'En español', text: 'Cantadas en español, de aquí y del otro lado del charco.', Icon: GuitarIcon },
  { id: 'discoteca', name: 'Discoteca', text: 'De la música disco al house y la electrónica.', Icon: DiscoBallIcon },
  { id: 'urbano', name: 'Urbano', text: 'Reguetón, trap, rap y hip hop.', Icon: SneakerIcon },
  { id: 'ninos', name: 'Niños', text: 'Infantiles, de dibujos, de películas y las que cantan los pequeños.', Icon: BalloonIcon },
  { id: 'verbena', name: 'Verbena', text: 'Las de bailar en la plaza: pasodobles, rumbas y canciones del verano.', Icon: ConfettiIcon },
  { id: 'guateque', name: 'Guateque', text: 'De los años 50 a los 70.', Icon: RadioIcon },
  { id: 'rock', name: 'Rock', text: 'Guitarras: rock clásico, alternativo y metal.', Icon: LightningIcon },
  { id: 'navidad', name: 'Navidad', text: 'Villancicos y clásicos navideños.', Icon: TreeEvergreenIcon },
];

export const paqueteDe = (id: PackId | null | undefined) => PAQUETES.find((pack) => pack.id === (id ?? null)) ?? PAQUETES[0]!;

/** Pone la paleta del paquete en toda la página. `undefined` deja la que haya, mientras carga la partida. */
export function usePaleta(pack: PackId | null | undefined): void {
  useLayoutEffect(() => {
    if (pack === undefined) return;
    const root = document.documentElement;
    if (pack) root.dataset.paquete = pack;
    else delete root.dataset.paquete;
    // La barra del navegador también cambia de color.
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--fondo').trim());
  }, [pack]);
}

/** Con qué paquete se está jugando. Con todas las canciones no hace falta decirlo. */
export function SelloPaquete({ pack }: { pack: PackId | null | undefined }) {
  if (!pack) return null;
  const { name, Icon } = paqueteDe(pack);
  return (
    <span className="sello">
      <Icon weight="fill" aria-hidden /> {name}
    </span>
  );
}

const thousands = new Intl.NumberFormat('es-ES');

interface Props {
  value: PackId | null;
  /** Canciones de cada paquete. Sin recuento se pueden elegir todos. */
  catalog: CatalogInfo | null;
  onChange: (pack: PackId | null) => void;
}

export function SelectorPaquete({ value, catalog, onChange }: Props) {
  const pick = (event: ChangeEvent<HTMLInputElement>, pack: PackId | null) => {
    // Con las flechas del teclado se pasa rápido de uno a otro: el cambio es inmediato.
    const pointed = (event.nativeEvent as MouseEvent).detail > 0;
    if (!pointed || sinMovimiento() || !document.startViewTransition) return onChange(pack);
    const box = event.currentTarget.getBoundingClientRect();
    const root = document.documentElement;
    root.style.setProperty('--onda-x', `${box.left + box.width / 2}px`);
    root.style.setProperty('--onda-y', `${box.top + box.height / 2}px`);
    document.startViewTransition(() => flushSync(() => onChange(pack)));
  };

  return (
    <fieldset className="config-paquetes">
      <legend>Paquete de canciones</legend>
      <div className="paquetes">
        {PAQUETES.map(({ id, name, Icon }, i) => {
          const count = id ? catalog?.byPack[id] : catalog?.families;
          const on = value === id;
          return (
            <label key={name} className="paquete" data-paquete={id ?? 'todo'} style={{ '--i': i } as CSSProperties}>
              <input type="radio" name="paquete" value={id ?? 'todo'} checked={on} disabled={count === 0 && !on} onChange={(event) => pick(event, id)} />
              <span className="paquete-icono">
                <Icon weight="fill" aria-hidden />
              </span>
              <strong>{name}</strong>
              <small>{count === undefined ? 'canciones' : count ? `${thousands.format(count)} canciones` : 'Sin canciones'}</small>
              {on && <CheckCircleIcon className="paquete-marca" weight="fill" aria-hidden />}
            </label>
          );
        })}
      </div>
      <p className="nota" aria-live="polite">
        {paqueteDe(value).text}
      </p>
    </fieldset>
  );
}
