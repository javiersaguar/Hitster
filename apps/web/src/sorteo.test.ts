import { describe, expect, it } from 'vitest';
import { addPeople, emptyDraw, MAX_PEOPLE, members, removePerson, restart, sectorAt, settle, spinTo } from './sorteo';

const full = (names: string, teams = 2) => addPeople(emptyDraw(teams), names).draw;

describe('sorteo de equipos', () => {
  it('mete nombres sueltos o en lista, sin huecos ni repetidos', () => {
    const { draw, error } = addPeople(full('Ana'), ' Luis ,, Marta\nANA');
    expect(draw.waiting).toEqual(['Ana', 'Luis', 'Marta']);
    expect(error).toContain('ANA ya está');
    expect(addPeople(settle(draw, 'Luis'), 'luis').error).toContain('ya está');
    expect(removePerson(draw, 'Luis').waiting).toEqual(['Ana', 'Marta']);
  });

  it('no pasa del máximo', () => {
    const { draw, error } = addPeople(emptyDraw(2), Array.from({ length: MAX_PEOPLE + 2 }, (_, i) => `P${i}`).join());
    expect(draw.waiting).toHaveLength(MAX_PEOPLE);
    expect(error).toContain('como mucho');
  });

  it('cada tirada manda a una persona al equipo siguiente', () => {
    let draw = full('Ana, Luis, Marta, Pau, Eva', 3);
    for (const name of ['Pau', 'Ana', 'Eva', 'Luis', 'Marta']) draw = settle(draw, name);
    expect(members(draw)).toEqual([['Pau', 'Luis'], ['Ana', 'Marta'], ['Eva']]);
    expect(draw.waiting).toEqual([]);
    expect(restart(draw, 2)).toEqual({ waiting: ['Pau', 'Ana', 'Eva', 'Luis', 'Marta'], drawn: [], teams: 2 });
  });

  it('la flecha señala siempre a quien ha salido', () => {
    for (let count = 1; count <= MAX_PEOPLE; count++) {
      for (let i = 0; i < count; i++) {
        for (const random of [0, 0.5, 0.999]) expect(sectorAt(spinTo(i, count, () => random), count)).toBe(i);
      }
    }
  });
});
