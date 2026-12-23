import { CheckIcon, XIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { Fragment, useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { gapKey, gapLabel, gapsOf, lowerFirst, sameGap } from '../contrato/huecos';
import type { GapRef, RoundView, TeamView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { Carta } from './Carta';
import { CartaPuesta } from './CartaOculta';
import { Galleta } from './Galleta';
import { sinMovimiento } from './Vuelo';

interface Choice {
  value: GapRef | null;
  onChange: (gap: GapRef) => void;
  legend: string;
  /** El violeta coloca la carta del turno y el coral señala un desafío. */
  tone: 'colocar' | 'desafiar';
}

interface Props {
  team: TeamView;
  teams: TeamView[];
  round?: RoundView | null;
  choice?: Choice | null;
  note?: string;
  /** Hueco que se abre mientras se arrastra la carta. */
  openGap?: GapRef | null;
  /** La carta del turno, que se dibuja en el hueco elegido. */
  placed?: ReactNode;
  /** Dónde va `placed` cuando este dispositivo solo mira y no hay `choice`. */
  placedAt?: GapRef | null;
  /** La carta la mueve otro dispositivo: va de un hueco a otro en vez de saltar. */
  remote?: boolean;
  /** Ese dispositivo todavía la lleva en la mano. */
  held?: boolean;
}

/**
 * Trae la carta a la vista. Quien la coloca ya tiene el dedo ahí, así que se mueve lo justo;
 * quien solo mira la ve en el centro, con sus vecinas.
 */
function show(track: HTMLElement, target: HTMLElement, watching: boolean) {
  const behavior = sinMovimiento() ? 'auto' : 'smooth';
  const style = getComputedStyle(track);
  const box = target.getBoundingClientRect();
  const view = track.getBoundingClientRect();
  if (style.flexDirection.startsWith('column')) {
    if (!watching) target.scrollIntoView({ block: 'nearest', behavior });
    else if (style.overflowY !== 'visible') track.scrollBy({ top: box.top - view.top - (view.height - box.height) / 2, behavior });
    return;
  }
  // Deja ver también parte de las vecinas.
  const margin = Math.min(120, view.width / 4);
  const left = Math.min(0, box.left - view.left - margin) || Math.max(0, box.right - view.right + margin);
  if (left) track.scrollBy({ left, behavior });
}

/**
 * Línea temporal. El sitio de la carta es el espacio entre dos vecinas, o un
 * extremo. El tabulador y las flechas siguen recorriendo esos sitios. Al
 * arrastrar, las cartas de al lado se apartan.
 */
export function Linea({ team, teams, round, choice, note, openGap, placed, placedAt = choice?.value ?? null, remote, held }: Props) {
  const name = useId();
  const result = round?.result ?? null;
  // Tras revelar se enseña la línea tal y como estaba al decidir.
  const cards = result ? team.cards.filter((c) => c.id !== result.card.id) : team.cards;
  const gaps = gapsOf(cards);
  const teamOf = (id: string) => teams.find((t) => t.id === id)!;
  const openIndex = openGap ? gaps.findIndex((gap) => sameGap(gap, openGap)) : -1;

  const claims = [
    ...(round?.placement ? [{ teamId: round.teamId, gap: round.placement.gap }] : []),
    ...(round?.challenges ?? []),
  ];
  const awardedClaim = result && claims.find((c) => c.teamId === result.awardedTo);
  const revealAt = result && (awardedClaim?.gap ?? result.validGaps[0] ?? null);

  const track = useRef<HTMLFieldSetElement>(null);
  const chosenKey = placedAt ? gapKey(placedAt) : null;
  const placedKey = round?.placement ? gapKey(round.placement.gap) : null;
  useEffect(() => {
    const follow = () => {
      const target = track.current?.querySelector<HTMLElement>(
        chosenKey ? '.es-elegido' : result ? '.linea-revelada' : '.hueco-puesta',
      );
      if (target) show(track.current!, target, !chosenKey || !!remote);
    };
    follow();
    // Al girar el móvil la línea cambia de alto y la carta se quedaría fuera.
    const turned = matchMedia('(orientation: portrait)');
    turned.addEventListener('change', follow);
    return () => turned.removeEventListener('change', follow);
  }, [chosenKey, placedKey, result?.card.id, remote]);

  // Cuando la carta la mueve otro dispositivo, ella y sus vecinas van a su nuevo sitio sin saltos.
  const spots = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const now = new Map<string, { x: number; y: number }>();
    for (const el of track.current!.querySelectorAll<HTMLElement>('[data-mueve]')) {
      const at = { x: el.offsetLeft, y: el.offsetTop };
      const from = spots.current.get(el.dataset.mueve!);
      now.set(el.dataset.mueve!, at);
      if (!remote || sinMovimiento() || (from && from.x === at.x && from.y === at.y)) continue;
      const start = from
        ? { transform: `translate(${from.x - at.x}px, ${from.y - at.y}px)` }
        : el.dataset.mueve === 'turno' && { transform: 'translateY(-1.5rem)', opacity: 0 };
      if (start) el.animate([start, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    spots.current = now;
  }, [chosenKey, remote]);

  const renderGap = (gap: GapRef): ReactNode => {
    const label = gapLabel(cards, gap);
    const claim = claims.find((c) => sameGap(c.gap, gap));
    const owner = claim && teamOf(claim.teamId);
    const drop = {
      'data-hueco': gapKey(gap),
      'data-left': gap.leftCardId ?? '',
      'data-right': gap.rightCardId ?? '',
    };

    if (result) {
      const valid = result.validGaps.some((g) => sameGap(g, gap));
      const tone = result.awardedTo === null ? 'descarte' : result.placementCorrect || result.purchased ? 'acierto' : 'desafio';
      return (
        <>
          {sameGap(revealAt, gap) && (
            <div className="linea-revelada">
              <Carta card={result.card} tone={tone}>
                <span className="carta-destino">
                  {result.awardedTo ? `Para ${teamOf(result.awardedTo).name}` : 'Descartada'}
                </span>
              </Carta>
            </div>
          )}
          {owner && !(valid && sameGap(revealAt, gap)) && (
            <div className={clsx('hueco-fijo', valid ? 'es-valido' : 'es-fallo')}>
              <Galleta badge={owner.badge} />
              {valid ? <CheckIcon weight="bold" aria-hidden /> : <XIcon weight="bold" aria-hidden />}
              <span className="hueco-texto">
                {owner.name}: {lowerFirst(label)}, {valid ? 'válido' : 'no era ahí'}
              </span>
            </div>
          )}
          {!owner && !sameGap(revealAt, gap) && <div className="hueco-mudo" aria-hidden="true" />}
        </>
      );
    }

    if (owner) {
      // La carta del turno se ve entera donde está puesta; los HITSTER, con el dibujo de su equipo.
      const isCard = sameGap(round?.placement?.gap, gap);
      return (
        <div className={isCard ? 'hueco-puesta' : 'hueco-fijo'} data-mueve={isCard ? 'puesta' : undefined} style={{ '--equipo': badgeColor(owner.badge) } as CSSProperties}>
          {isCard ? <CartaPuesta team={owner} /> : <Galleta badge={owner.badge} />}
          <span className={isCard ? 'solo-lector' : 'hueco-texto'}>
            {owner.name}: {lowerFirst(label)}
          </span>
        </div>
      );
    }

    if (!choice) {
      if (!placed || !sameGap(placedAt, gap)) return <div className="hueco-mudo" aria-hidden="true" />;
      return (
        <div className="hueco-puesta es-elegido" data-mueve="turno">
          {placed}
          <span className="solo-lector">{label}</span>
        </div>
      );
    }

    const chosen = sameGap(choice.value, gap);
    const opened = sameGap(openGap, gap);
    // El hueco elegido lleva dentro la carta del turno. Es el mismo elemento, así el foco no salta.
    const holds = chosen && !!placed;
    return (
      <label className={clsx('hueco', chosen && 'es-elegido', holds && 'con-carta', opened && 'es-abierto')} data-mueve={holds ? 'turno' : undefined} {...drop}>
        <input type="radio" name={name} aria-label={label} checked={chosen} onChange={() => choice.onChange(gap)} />
        <span className="hueco-texto" aria-hidden="true">
          {label}
        </span>
        {holds && placed}
      </label>
    );
  };

  return (
    <section
      className="linea"
      data-tono={choice?.tone}
      data-vista={!choice && !result ? '' : undefined}
      data-abre={openIndex >= 0 ? '' : undefined}
      data-ajena={remote ? (held ? 'en-mano' : 'puesta') : undefined}
      // Las cartas boca abajo cuentan como una más para que la fila siga cabiendo.
      style={{ '--equipo': badgeColor(team.badge), '--n': cards.length + (placed && placedAt ? 1 : 0) + (round?.placement && !result ? 1 : 0) } as CSSProperties}
      aria-label={`Línea de ${team.name}`}
    >
      <header className="linea-cabecera">
        <h2>Línea de {team.name}</h2>
        {note && <p>{note}</p>}
      </header>
      {/* Sin huecos que elegir no hay nada dentro que coja el foco: lo coge la línea, para recorrerla con las flechas. */}
      <fieldset ref={track} className="linea-pista" tabIndex={choice ? undefined : 0}>
        <legend className="solo-lector">{choice?.legend ?? `Cartas de ${team.name}, de la más antigua a la más reciente`}</legend>
        {gaps.map((gap, i) => (
          <Fragment key={gapKey(gap)}>
            {renderGap(gap)}
            {cards[i] && (
              <div
                className="carta-sitio"
                data-mueve={cards[i].id}
                data-lado={openIndex < 0 ? undefined : i < openIndex ? 'antes' : 'despues'}
              >
                <Carta card={cards[i]} />
              </div>
            )}
          </Fragment>
        ))}
      </fieldset>
    </section>
  );
}
