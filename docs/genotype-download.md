# Genotype jobs on srv16

Paths are relative to ~/work/web/bdportal on genotype-rewrite. The scientific
contract is in docs/TODO.md. Pipeline CLI and input specifications are in
~/work/imputation-portal-release/docs/release-subset.md on
feature/portal-release-subsets. The release and all job data live outside
the web root. The worker and middleware share the same private spool.

## Access and migration

The rse schema source ~/work/R/dbwrk/sql/_db_.create_tables.sql at 37ca76c
defines useracc(login); server/server.js checks membership before forwarding
production authentication. A read-only schema inspection on 2026-11-30 found
useracc.login and neither genotype job table. server/genotype/schema.sql
contains additive DDL for an explicitly approved database. Installation is
manual. The application does not create tables or update user permissions.

1. Review the target database, schema, private spool ownership, release ID
   and permissions with its administrator. Install the DDL on the approved
   target. For DEV, keep the queue, mail configuration and storage isolated
   from production. No live database migration has been applied.
2. Give the middleware role SELECT and INSERT on genotype_job, SELECT on
   genotype_download_permission, and its existing INSERT on userlog. The
   worker requires SELECT and UPDATE on genotype_job and SELECT on
   genotype_download_permission, subjects and gt_info. Neither runtime
   role needs write permission on useracc or genotype_download_permission.
3. In login mode the existing portal JWT authorizes genotype requests.
   Explicit mode additionally requires a login row in the separate permission
   table. It starts empty. Enroll reviewed logins individually through an
   administrator. Do not copy the useracc roster into this table. Check a
   permitted and a denied account before activating explicit mode. Switch the
   API and worker together. Submission, execution, status and download each
   enforce the configured permission. Downloads also require the job owner's
   login and an unexpired result.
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
SHA256 of release/release.json as releaseHash. Set permission to login or
explicit, and products to the supported subset of vcf, bcf, pgen, typed and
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
  stale identity mapping. A rollback must preserve an enabled explicit
  permission policy.

## Isolated regression test

Run server/test/genotype-integration.sh with GT_PIPELINE pointing to the
pipeline feature worktree, RELEASE_PYTHON pointing to its scientific Python
environment, and Playwright available to Node (NODE_PATH can select the
installed browser runtime). CHROME_BIN can select the installed Chrome.
The test starts a disposable socket-only PostgreSQL cluster, binds Express
to loopback, serves a DEV-based build with synthetic metadata and launches
a separate headless browser. It executes both UI entry points, the job API,
worker and central CLI, with in-memory notification delivery.
