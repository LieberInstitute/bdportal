# Genotype jobs on srv16

Paths start at ~/work/web/bdportal on devel. [STATUS.md](../STATUS.md)
identifies the active portal revision. The filter contract is in
[docs/TODO.md](TODO.md) at a66c0fe. The delivery CLI is documented in
~/work/imputation-portal-release/docs/release-subset.md at a0d5e14.
All release files and the private job spool are outside the web root.

## Access and identity

- The portal checks the signed login against rse.useracc. On DEV,
  bdportal_genotype_dev.useracc.level controls genotype access. Level 1
  is the default, level 2 requires explicit approval. A current portal
  member can export expression data. Only a current level-2 member can
  view genotype options, submit, inspect or download a job. Status and
  downloads also require the job owner and an unexpired job.
- server/genotype/schema.sql describes a new queue. The existing DEV
  queue has this schema already. The primary rse database has a separate
  membership table without a level column.
- The worker compares release holds and preferred assays with the reviewed
  queue inventory, including the donor, batch, preferred flag and gt_check.
  A negative identity check excludes a donor. A missing historical check
  is reported as missing. The roster remains necessary. For the split
  database it also checks active subjects, genotype_id and the matching
  preferred donor, assay and batch in the live rse.gt_inventory view.
  The live view exposes preferred status. The queue supplies gt_check.
- The worker repeats the inventory and access checks before publication
  and checks access before notification. A changed inventory during a run
  aborts publication. The manifest records the release, requested filters,
  retained counts, donor and assay metadata and reasons for omissions.

## Job execution

server/genotype/config.js reads the JSON file named by GENOTYPE_CONFIG. Set
absolute paths for spool, pipeline, release, genobase and python. Supply the
SHA256 of release/release.json as releaseHash. A separate optional
database object supplies node-postgres connection options for the genotype API.
When present, point the worker at the same database using its libpq settings.
The optional scope string appears in the request dialog. Set products to the supported subset of vcf, bcf, pgen, typed and
idat. Configure portalUrl (the DEV application root for a DEV worker) and
mailUrl (the approved relay). Keep private config outside git.

Run server/genotype/run-worker.js with the target PostgreSQL connection in
libpq environment variables including PGDATABASE. The worker requires the
configured pipeline, its Python dependencies, bcftools, PLINK2, tar, du and
flock. A PostgreSQL advisory lock limits extraction to one job at a time per
queue. Requests and req_geno access records commit together. The request
key deduplicates retries. Restart recovers running jobs in fresh staging.
Ready files publish by rename within a mode-0700 private spool. Mail retries
are independent of extraction. A crash between mail delivery and marking it
sent can repeat a notification. Archive access expires after 72 hours, even
if cleanup is delayed. A stopped worker must resume to reclaim expired files.

## Current DEV pilot

The 2026-12-12 release is
/var/lib/bdportal-genotype-dev/releases/bdportal-dev-autosomal-22windows-wide-v1.
The SHA-256 of release.json is
16e09173b8d1f9699b68486535013df84e9965a4eafbc16646cf426fc890e7bd.
Input BCFs are chrAll_concat.bcf in gt_2.5Mv1.6-2507_n336 and
gt_2.5Mv1.6-2603_n144 under /dbdata/cdb/genotyping/processed_data/imputed/postmortem.
The imputation pipeline tree at a0d5e14 provides the ec9eb8d release code.

The panel has 68,945 imputed sites in 22 selected GRCh38 intervals, one
800 kb window per autosome. It covers the same 477 reviewed donors and
preserves all 973 original pilot sites. VCF, BCF and PGEN are enabled.
Full autosomes, chrX, typed calls and IDAT pairs are outside this release.
The 1-based inclusive intervals in settings.json are displayed in the
request dialog and included in manifest.json. The request carries the
release hash so that changing release while a dialog is open triggers a
review. An assembly-wide absence claim cannot be made from these windows.

The pilot uses the private settings file /var/lib/bdportal-genotype-dev/settings.json
and spool /var/lib/bdportal-genotype-dev/spool. Limits are 10,000 requested
IDs, 5 minutes for extraction commands, 100 MiB per archive, 400 MiB for
staging, at least 1 GiB free and 72 hours retention. The worker monitors
space and elapsed time every five seconds during long commands.

The 477-donor all-format CLI checks measured 53,761 variants at default
filters and 68,945 with MAF disabled, combined R2 of 0.3 and guarded sites
included. Both completed within 77 seconds. A separate full chr22 test
exceeded the 100 MiB archive limit. The retained panel agreed with input
GT, phase and dosage for 32,644,620 calls and kept 242,145 missing cells.
PGEN dosage differences were below 0.0001.

## DEV service configuration and rollback

- bdportal-server-dev.service uses port 4097 and its
  20-genotype-pilot.conf drop-in. Both DEV units run as bdportaldev.
  The queue uses a local PostgreSQL socket. The middleware needs SELECT
  and INSERT on jobs, useracc SELECT and userlog INSERT. The worker needs
  SELECT and UPDATE on jobs and SELECT on useracc, subjects and gt_info.
- bdportal-genotype-dev-worker.service uses PGDATABASE for the queue.
  Its 30-portal-membership.conf drop-in loads server/.env and unsets
  JWTSHH, testUser and testPass. It needs DB_SRV, DB_USER and DB_PASS for
  read access to the portal membership and inventory. The worker removes
  those variables before launching extraction tools.
- Before a change, retain the old settings, units, static tree and code.
  Check the queue for active requests and verify the release digests as
  the service identity. Restart both DEV units after a release switch.
  [Deployment checks](deployment.md) include the TLS and database routes.
- To roll back, suspend new requests, drain or stop the DEV worker, restore
  the matching private settings, code, unit configuration and static files,
  then reload systemd and restart the DEV units. Retain the existing
  queue, access controls and audit records. Preserve the original release
  while any outstanding jobs depend on it.

## Isolated regression test

Run server/test/genotype-integration.sh with GT_PIPELINE pointing to the
pipeline feature worktree, RELEASE_PYTHON pointing to its scientific Python
environment, and Playwright available to Node (NODE_PATH can select the
installed browser runtime). CHROME_BIN can select the installed Chrome.
The test starts a disposable socket-only PostgreSQL cluster, binds Express
to loopback, serves a DEV-based build with synthetic metadata and launches
a separate headless browser. It executes both UI entry points, the job API,
worker and central CLI, with in-memory notification delivery.
