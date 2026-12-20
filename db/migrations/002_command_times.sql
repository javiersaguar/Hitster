-- Los comandos anteriores quedan sin hora: no se sabe cuándo ocurrieron.
ALTER TABLE game_commands ADD COLUMN created_at timestamptz;
ALTER TABLE game_commands ALTER COLUMN created_at SET DEFAULT now();
