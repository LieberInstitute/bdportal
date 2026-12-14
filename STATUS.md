# BD Portal status

## Current state

The DEV candidate at https://db.libd.net/dev/bdportal/ uses devel through
7245473. The [deployment](docs/deployment.md) identifies the two DEV services.
PostgreSQL rse, PL/R module 7 and the RSE trees are documented in
~/work/R/dbwrk at bd97378. The 2026-12-14 DEV metadata bundle has SHA-256
29567243232559c5193163231b24e2097eaf1f6720029e0618029410e75ab6c0.

- 3,741 donor records (3,386 with BMI), 3,734 selectable (3,379 with BMI),
  3,603 with a central genotype mapping.
  RNA selection and Counts cover 8,630 samples from 1,797 donors in 12
  datasets, including 2,534 VA_PTSD and 959 PTSD_BrainOmics samples.
- DNAm has 1,074 array and 2,737 WGBS samples. WGS has 561 samples.
  AANRI WGS contributes 452, including 358 with Region unrecorded.
- The [DEV panel](docs/genotype-download.md#current-dev-pilot) covers 477
  preferred donors and 68,945 imputed sites in 22 selected GRCh38 intervals.
  VCF, BCF and PGEN are enabled. Account levels are unchanged.
- Production and /devel use their existing static builds and middleware.
  The production process and recorded file checksums matched the baseline.

## Works now

Run from ~/work/web/bdportal on srv16 with Node 22.12 or newer.
Use ./refresh-data.sh on a fresh checkout to generate the current local
bundle. The data file in git predates the RNA years.

```bash
npm run lint
node test/selection.mjs
npm run build-dev-based
node test/dev-smoke.mjs
```

The [isolated integration suite](docs/genotype-download.md#isolated-regression-test)
exercises the middleware, worker, extraction CLI and both browser entry points.

## Decisions taken

See the [DEV access and data policy](docs/decisions/2026-12-12-dev.md).
Signed-out users can browse and plot. Expression downloads require current
membership. Genotype requests and private owner downloads require level 2.

## Waiting on people

1. Production promotion and any expansion of account access require a
   separate decision.
2. Further donor coverage depends on reviewed mappings and inventory.
   The unresolved AANRI WGS regions require specimen-level documentation.

## Next

1. For a broader release, qualify full-chromosome workloads against archive,
   scratch and time limits, and validate any additional donors or assays.
2. Before enabling chrX, typed calls or IDAT files, complete the respective
   processing-sex, dosage, assay and source checks.
3. Evaluate remaining development-only dependency updates in a separate
   tooling change.

## Resuming

Read [the development log](docs/DEVLOG.md), [metadata refresh](docs/data-refresh.md)
and the [genotype service notes](docs/genotype-download.md). DEV runs the
server directory of this checkout on 4097. The other two paths use 4095.
