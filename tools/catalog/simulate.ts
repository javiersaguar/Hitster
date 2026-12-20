import { buildDeck, draw, type Song } from '@hitster/game';
import { targetByDecade } from '../../packages/game/src/deck.ts';

const tracks: Song[] = [];
for (const [decade, count] of targetByDecade) {
  for (let index = 0; index < count; index++) {
    const id = `${decade}-${index}`;
    tracks.push({
      id, familyId: id, title: id, artist: `Artista ${index % 170}`,
      year: decade + index % (decade === 2020 ? 7 : 10),
    });
  }
}
const catalog = new Map(tracks.map((song) => [song.id, song]));
const groups: string[][] = Array.from({ length: 20 }, () => []);
const totals: Record<string, number> = {};
const games = 10_000;
const drawsPerGame = 40;
let duplicate = 0;
let recentRepeat = 0;

for (let index = 0; index < games; index++) {
  const group = index % groups.length;
  const memory = groups[group]!;
  const recent = new Set(memory);
  const deck = buildDeck(tracks, memory, index + 463);
  const exposed = new Set<string>();
  for (let n = 0; n < drawsPerGame; n++) {
    const song = catalog.get(draw(deck, catalog)!)!;
    if (exposed.has(song.familyId)) duplicate += 1;
    if (recent.has(song.familyId)) recentRepeat += 1;
    exposed.add(song.familyId);
    const decade = Math.floor(song.year / 10) * 10;
    totals[decade] = (totals[decade] ?? 0) + 1;
  }
  groups[group] = [...new Set([...exposed].reverse().concat(memory))].slice(0, 200);
}

const totalDraws = games * drawsPerGame;
console.log(JSON.stringify({
  partidasSimuladas: games,
  cartasSorteadas: totalDraws,
  duplicadosEnPartida: duplicate,
  repetidasEnLaVentana: recentRepeat,
  porcentajePorDecada: Object.fromEntries(Object.entries(totals)
    .map(([decade, count]) => [decade, Math.round(1000 * count / totalDraws) / 10])),
}, null, 2));
if (duplicate || recentRepeat) process.exitCode = 1;
