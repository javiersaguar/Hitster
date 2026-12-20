import type { Pool, PoolClient } from 'pg';
import type { AudioMode } from '@hitster/contracts';
import type { Song } from '@hitster/game';

export interface CatalogEntry extends Song {
  /** Procedencia y etiquetas editoriales de la biblioteca local. */
  source?: string;
  sourceSha256?: string;
  releaseSource?: string;
  genre?: string;
  language?: string;
  artistCountry?: string;
  familyFriendly?: boolean;
  iconicStartMs?: number;
}

export interface CatalogRow {
  id: string;
  metadata: CatalogEntry;
  intro_file: string;
  iconic_file: string;
  current_revision: boolean;
  available: boolean;
  is_demo: boolean;
}

const availability = 'revoked_at IS NULL AND (valid_until IS NULL OR valid_until > now())';

export async function loadCatalog(db: Pool | PoolClient) {
  const { rows } = await db.query<CatalogRow>(
    `SELECT id, metadata, intro_file, iconic_file, current_revision, is_demo, (${availability}) AS available
       FROM catalog_songs ORDER BY family_id, id`,
  );
  return {
    songs: new Map(rows.map((row) => [row.id, row.metadata])),
    rows: new Map(rows.map((row) => [row.id, row])),
    available: new Set(rows.filter((row) => row.available).map((row) => row.id)),
    eligible: rows.filter((row) => row.available && row.current_revision
      && (process.env.HITSTER_CATALOG === 'demo' ? row.is_demo : !row.is_demo && row.metadata.familyFriendly === true)).map((row) => row.metadata),
  };
}

export function clipFile(row: CatalogRow, mode: AudioMode): string {
  return mode === 'intro' ? row.intro_file : row.iconic_file;
}

export async function currentClip(db: Pool, id: string, mode: AudioMode): Promise<string | undefined> {
  const { rows } = await db.query<CatalogRow>(
    `SELECT intro_file, iconic_file FROM catalog_songs WHERE id = $1 AND ${availability}`, [id],
  );
  return rows[0] && clipFile(rows[0], mode);
}
