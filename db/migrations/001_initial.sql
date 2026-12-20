CREATE TABLE catalog_songs (
  id text PRIMARY KEY,
  family_id text NOT NULL,
  metadata jsonb NOT NULL,
  intro_file text NOT NULL,
  iconic_file text NOT NULL,
  current_revision boolean NOT NULL DEFAULT true,
  revoked_at timestamptz,
  valid_until timestamptz,
  is_demo boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX one_catalog_revision_per_family
  ON catalog_songs(family_id) WHERE current_revision AND revoked_at IS NULL;

CREATE TABLE game_groups (
  id uuid PRIMARY KEY
);

CREATE TABLE games (
  id uuid PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES game_groups(id),
  state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX one_active_game_per_group
  ON games(group_id) WHERE (state->>'phase') <> 'finished';

CREATE TABLE game_commands (
  game_id uuid NOT NULL REFERENCES games(id),
  command_id text NOT NULL,
  command jsonb NOT NULL,
  PRIMARY KEY (game_id, command_id)
);

CREATE TABLE group_exposures (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES game_groups(id),
  game_id uuid NOT NULL REFERENCES games(id),
  family_id text NOT NULL,
  UNIQUE (game_id, family_id)
);

CREATE INDEX exposure_history ON group_exposures(group_id, sequence DESC);

CREATE TABLE answer_reports (
  game_id uuid NOT NULL REFERENCES games(id),
  round_id text NOT NULL,
  song_id text NOT NULL REFERENCES catalog_songs(id),
  field text NOT NULL CHECK (field IN ('artist', 'title')),
  answer text NOT NULL,
  PRIMARY KEY (game_id, round_id, field)
);
