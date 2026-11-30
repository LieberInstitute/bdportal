# Genotype jobs on srv16

Paths are relative to ~/work/web/bdportal on genotype-rewrite. The scientific
contract is in docs/TODO.md. Pipeline CLI and input specifications are in
~/work/imputation-portal-release/docs/release-subset.md on
feature/portal-release-subsets. The release and all job data live outside
the web root. The worker and middleware share the same private spool.

## Access and migration

The rse schema source ~/work/R/dbwrk/sql/_db_.create_tables.sql at 37ca76c
defines useracc(login). A read-only inspection on srv16 confirmed login is
the only column and is the primary key. server/server.js checks membership
before forwarding authentication. server/genotype/schema.sql adds
useracc.level and creates genotype_job on an approved database.

1. Review the database, private spool ownership and release ID with the
   administrator. For DEV, keep the queue, mail configuration and storage
   isolated from production.
2. The middleware role needs SELECT and INSERT on genotype_job, SELECT on
   useracc, and its existing INSERT on userlog. The worker needs SELECT and
   UPDATE on genotype_job and SELECT on useracc, subjects and gt_info.
   Runtime roles use read access to useracc.
3. Level 1 allows the existing portal and expression workflow. Level 2 also
   allows genotype downloads. Existing accounts and new inserts default to
   level 1. An administrator sets level 2 explicitly for approved accounts.
   Submission, execution, status and download each check the current level.
   Downloads also require the job owner's login and an unexpired result.
4. Review holds with the release. The worker intersects the roster with
   subjects.genotype_id and gt_info using the exact preferred assay, donor,
   batch, preferred flag and gt_check. It omits negative identity checks,
   explicit holds, inconsistencies and missing mappings. A missing historical
   check is recorded by the inventory; the reviewed roster controls eligibility.
   Confirm the dispute list before a real run. Each product reports omissions,
   array, assay and call rate. Users can request typed VCFs or paired IDATs
   independently of imputed data.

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

The authorized defaults for delivery are srv16 and retentionHours=72. The
other limits are configurable operating parameters. Suggested initial values
for a DEV benchmark are maxDonors=350, maxMinutes=180, maxArchiveBytes=32 GiB,
maxStageBytes=96 GiB and minFreeBytes=128 GiB (supply bytes as integers).
The maintained pipeline benchmark in the pipeline AGENTS.md measured 46:26
and 14.2 GB without BED for 350 donors. That benchmark used different filters
and excluded raw IDAT packaging. On 2026-11-30 /scratch had about 1.2 TiB
available versus 163 GiB on the root filesystem. Use a private directory on
a suitably sized volume. The worker checks space between commands and during
long commands at five-second intervals. These are monitored limits, with a
possible short overshoot. Measure peak scratch, export size and wall time on
a qualified release before adopting limits for general use.

## DEV qualification, smoke test and rollback

docs/deployment.md defines the deploy targets and commands. On 2026-11-30 the
active DEV unit used this checkout's server/ on port 4097 and /dev/bdportal/api/
returned online. Production used /var/www/node/bdportal-server on 4095.
The /devel/bdportal/api/ route also uses 4095.

- Both existing systemd units run under the same Unix user. Use a dedicated
  DEV identity or mount namespace that prevents the legacy service from
  reading the private genotype spool. Mode 0700 alone cannot separate two
  processes with the same user. Check this isolation before serving real jobs.
- Gate deployment on the reviewed real-data release, an approved database
  target, a test account, and worker/mail/spool configuration. Synthetic
  fixture success is not permission to migrate rse or publish real data.
- Before a DEV rollout, save the served DEV static tree, active middleware
  revision, dependency/config revisions and worker settings in private
  rollback storage. Verify copying and reading those assets back. Run the
  isolated suite and DEV-based frontend build first. deploy.sh clears its
  destination, so verify the completed build and saved rollback tree.
- Use ./deploy.sh dev and restart only bdportal-server-dev after verifying
  the unit and target. Start the matching DEV worker. Check /ruthere on
  4097 and via /dev/bdportal/api/, then request an approved small test cohort.
  Verify the job ID, access log, email destination, private owner download,
  manifest, expected variant keys, rejected second login and expiry.
- On rollback stop the DEV worker and suspend new genotype jobs. Restore the
  saved DEV static tree, middleware and settings, restart the DEV unit, and
  check the DEV proxy and login. Retain the queue and audit rows. Keep the
  obsolete genotype route unavailable pending an explicit decision on the
  stale identity mapping. Preserve enforcement of the useracc levels.

## Current DEV pilot

Deployed 2026-11-30 from genotype-rewrite 9941baf with pipeline
feature/portal-release-subsets ec9eb8d. The subsystem uses the
bdportal_genotype_dev database on srv16, a private spool at
/var/lib/bdportal-genotype-dev/spool and two systemd units:

- bdportal-server-dev handles port 4097. Its drop-in
  20-genotype-pilot.conf selects the bdportaldev service user and pilot
  configuration. Existing expression routes still use rse.
- bdportal-genotype-dev-worker handles extraction, notification and cleanup.
  Both DEV units use the pilot database for genotype jobs. No migration or
  level change was made in rse. The DEV copy has 69 level-1 and one level-2
  account.

The input slices are chr22:20000000-20200000 from chrAll_concat.bcf and its
CSI index in gt_2.5Mv1.6-2507_n336 and gt_2.5Mv1.6-2603_n144, under
/dbdata/cdb/genotyping/processed_data/imputed/postmortem. The deployed
release manifest at /var/lib/bdportal-genotype-dev/release/release.json
identifies the source inputs and hashes. The assembler uses their native batch
AF/R2. Eligible calls come from geno2brnum.tab and a read-only rse snapshot.
Donors with reported array flags, proposed reassignments, negative genotype
identity checks or dropped subject status were excluded. The worker checks
the live mapping hash before publishing. Refresh the DEV inventory snapshot
after any changes to the reviewed identity evidence.

The pilot offers imputed VCF, BCF and PGEN. There are 477 eligible donors
and 973 retained sites before request filters. A two-donor HTTPS request
returned 833 identical ordered variant keys in all three formats, with one
req_geno audit row and successful relay delivery. An unsigned download was
denied. Existing DEV expression smoke routes reported pl/r and 12 RNA-seq
datasets. The production service PID and index hash matched the baseline.

Runtime settings and the private rollback copy are recorded under
/scratch/gpertea/bdportal-dev-genotype-pilot. The rollback directory contains
the pre-pilot static tree, original DEV unit, and the versioned pre-rewrite
middleware at a66c0fe. The build used the documented DEV base and published
assets before switching index.html, retaining the previous hashed assets.
To suspend genotype testing while retaining DEV expression access, stop the
worker and override GENOTYPE_CONFIG with an empty value in the DEV unit,
then reload and restart only that unit. Restore the saved static index and
assets if rolling back the UI, and confirm the DEV health and expression
routes. Keep the private queue, audit rows and rollback files for review.

## Isolated regression test

Run server/test/genotype-integration.sh with GT_PIPELINE pointing to the
pipeline feature worktree, RELEASE_PYTHON pointing to its scientific Python
environment, and Playwright available to Node (NODE_PATH can select the
installed browser runtime). CHROME_BIN can select the installed Chrome.
The test starts a disposable socket-only PostgreSQL cluster, binds Express
to loopback, serves a DEV-based build with synthetic metadata and launches
a separate headless browser. It executes both UI entry points, the job API,
worker and central CLI, with in-memory notification delivery.
