/** Guarda en catalog_songs.metadata la ruta y el SVG de cada miniatura. */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lines = ['BEGIN;'];
for (let i = 1; i <= 67; i++) {
  const id = `demo-${String(i).padStart(2, '0')}`;
  const svg = await readFile(join(root, 'public', 'caratulas', `${id}.svg`), 'utf8');
  if (svg.includes('$car$')) throw new Error(`La carátula ${id} no se puede citar en SQL.`);
  lines.push(
    `UPDATE catalog_songs SET metadata = metadata || jsonb_build_object('cover', '/caratulas/${id}.svg', 'coverKind', 'ilustracion-original', 'coverSvg', $car$${svg}$car$) WHERE id = '${id}';`,
  );
}
lines.push('COMMIT;');
lines.push(`SELECT count(*) AS con_caratula FROM catalog_songs WHERE metadata ? 'coverSvg';`);

const result = spawnSync('docker', ['exec', '-i', 'hitster-motor-db-1', 'psql', '-U', 'hitster', '-d', 'hitster'], {
  input: lines.join('\n'),
  encoding: 'utf8',
});
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.status ?? 1);
