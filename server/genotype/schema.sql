-- apply only to an approved database; no grants are populated by this migration
BEGIN;
ALTER TABLE useracc ADD COLUMN level smallint NOT NULL DEFAULT 1
  CHECK (level IN (1, 2));
CREATE TABLE genotype_job (
  id uuid PRIMARY KEY,
  login varchar(64) NOT NULL,
  request_key uuid NOT NULL,
  spec jsonb NOT NULL,
  state text NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued','running','ready','failed','expired')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  notified boolean NOT NULL DEFAULT false,
  notify_after timestamptz NOT NULL DEFAULT now(),
  UNIQUE (login, request_key)
);
COMMIT;
