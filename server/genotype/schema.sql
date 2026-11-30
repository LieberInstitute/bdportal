-- apply only to an approved database; no grants are populated by this migration
BEGIN;
CREATE TABLE genotype_download_permission (
  login varchar(64) PRIMARY KEY REFERENCES useracc(login) ON DELETE CASCADE
);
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
