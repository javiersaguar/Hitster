import { CheckIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { Fragment, useId, type CSSProperties, type ReactNode } from 'react';
import { gapKey, gapLabel, gapsOf, lowerFirst, sameGap } from '../contrato/huecos';
import type { GapRef, RoundView, TeamView } from '../contrato/tipos';
import { badgeColor } from '../marca';
import { Carta } from './Carta';
import { Galleta } from './Galleta';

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
}

/**
 * Línea temporal con un hueco antes, entre y después de las cartas. Elegir un
 * hueco es marcar una opción: un solo alto con el tabulador, flechas para
 * moverse y toque en cualquier parte. Al arrastrar, las cartas vecinas se apartan.
 */
export function Linea({ team, teams, round, choice, note, openGap }: Props) {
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
      const tone = result.awardedTo === null ? 'descarte' : result.placementCorrect ? 'acierto' : 'desafio';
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
      return (
        <div className="hueco-fijo" style={{ '--equipo': badgeColor(owner.badge) } as CSSProperties}>
          <Galleta badge={owner.badge} />
          <span className="hueco-texto">
            {owner.name}: {lowerFirst(label)}
          </span>
        </div>
      );
    }

    if (!choice) return <div className="hueco-mudo" aria-hidden="true" />;

    const chosen = sameGap(choice.value, gap);
    const opened = sameGap(openGap, gap);
    return (
      <label className={clsx('hueco', chosen && 'es-elegido', opened && 'es-abierto')} {...drop}>
        <input type="radio" name={name} aria-label={label} checked={chosen} onChange={() => choice.onChange(gap)} />
        {chosen ? <CheckIcon weight="bold" aria-hidden /> : <PlusIcon aria-hidden />}
        <span className="hueco-texto" aria-hidden="true">
          {label}
        </span>
      </label>
    );
  };

  return (
    <section
      className="linea"
      data-tono={choice?.tone}
      data-abre={openIndex >= 0 ? '' : undefined}
      style={{ '--equipo': badgeColor(team.badge), '--n': cards.length } as CSSProperties}
      aria-label={`Línea de ${team.name}`}
    >
      <header className="linea-cabecera">
        <h2>Línea de {team.name}</h2>
        {note && <p>{note}</p>}
      </header>
      <fieldset className="linea-pista">
        <legend className="solo-lector">{choice?.legend ?? `Cartas de ${team.name}, de la más antigua a la más reciente`}</legend>
        {gaps.map((gap, i) => (
          <Fragment key={gapKey(gap)}>
            {renderGap(gap)}
            {cards[i] && (
              <div
                className="carta-sitio"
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
