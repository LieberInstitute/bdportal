# BD Portal status

## Current state

DEV at https://db.libd.net/dev/bdportal/ serves the genotype pilot from portal
revision 9941baf and pipeline ec9eb8d (feature branch history a0d5e14).
The release includes 973 imputed sites from chr22:20000000-20200000 and 477
preferred donors across two batches. DEV has a private worker, a separate
PostgreSQL database and one level-2 account. The production service and index
matched their pre-deployment PID and SHA256.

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

1. Confirm the pilot results before widening the DEV release.
2. Review chromosome X processing sex, dosage scale and coverage before
   offering chrX. Wider donor coverage needs the identity review and source
   checks described in the release documentation.

## Next

1. Collect DEV test results and qualify a wider imputed release.
2. Verify real typed VCF and raw IDAT delivery before offering them in DEV.
3. Measure storage and wall time for the wider release before a broader rollout.

## Resuming

Read docs/TODO.md, docs/genotype-download.md and [the devlog](docs/DEVLOG.md).
DEV uses this checkout's server/ on port 4097. Production and /devel use
the separate 4095 middleware. Local commits have not been pushed.
