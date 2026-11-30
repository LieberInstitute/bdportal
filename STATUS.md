# BD Portal status

## Current state

genotype-rewrite at 8d58e70 integrates the release CLI on the pipeline branch
feature/portal-release-subsets at ec9eb8d. Isolated tests use synthetic data,
an ephemeral PostgreSQL cluster and a private worker spool. No real release
is qualified for this portal. DEV and production still serve their prior builds.

## Works now

- npm run lint and npm run build-dev-based
- server/test/genotype-integration.sh with GT_PIPELINE, RELEASE_PYTHON and
  Playwright configured as described in docs/genotype-download.md
- Pipeline CLI, legacy CLI and native dosage regression commands are in
  ~/work/imputation-portal-release/docs/release-subset.md.

## Decisions taken

The filter, identity and product contract is in [docs/TODO.md](docs/TODO.md).
[Genotype job operations](docs/genotype-download.md) describes srv16 delivery,
72-hour expiry, two useracc levels, omitted donors and rollback.

## Waiting on people

1. Confirm source coverage, processing sex, chrX dosage scale and identity holds
   for the preferred calls in geno2brnum.tab. Use the saved batch frequencies.
2. Approve a DEV database target for the queue and useracc.level migration. Confirm
   resource limits and private staging isolation from other middleware units.

## Next

1. Qualify a versioned real-data release with the reviewed source evidence.
2. Provision the approved DEV database, worker, mail and isolated spool.
3. Benchmark a small permitted request and verify the DEV rollout and rollback
   procedure in docs/genotype-download.md.

## Resuming

Read docs/TODO.md, docs/genotype-download.md and [the devlog](docs/DEVLOG.md).
DEV uses this checkout's server/ on port 4097. Production and /devel use
the separate 4095 middleware. Local commits have not been pushed.
