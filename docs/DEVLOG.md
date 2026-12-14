# Development log

## 2026-12-14  AANRI WGS DLPFC region refresh in DEV

Branch devel, implementation and deployed DEV build 1f5d85f.
Source database update is recorded in `~/work/R/dbwrk` at `f95cf4b` / `cf3f20f`.

### Done

- Refreshed `public/data/multi_dta.json.gz` from `rse` after all 358 previously
  blank-region `AANRI WGS` (`datasets.id = 24`) samples were assigned to `DLPFC`
  (`r_id = 9`, confirmed by Ran Tao and Joo Heon Shin).
- Updated `public/bdportal.readme.html` so the `Region unrecorded` help text no
  longer cites AANRI WGS as having unrecorded regions.
- Deployed `1f5d85f` to `/dev/bdportal/` via `./deploy.sh dev`.

### Measured

- Regenerated `public/data/multi_dta.json.gz` via `./refresh-data.sh`: 18
  regions (down from 19; `Region unrecorded` absent), 561 WGS samples (452
  `DLPFC`, 47 `CRB`, 62 `Dura`), SHA-256
  `d17e2c9232ddbb72d6379b79baa50e07c5c2d3510acc81edd0416bde19bded29`.
- `npm run lint`, `node test/selection.mjs`, and `./deploy.sh dev` passed.
- Verified local (`127.0.0.1:4097/ruthere`) and HTTPS (`/api/ruthere`,
  `/api/pgplrinit`), byte-for-byte `multi_dta.json.gz` match against
  `https://db.libd.net/dev/bdportal/data/multi_dta.json.gz`, and
  `node test/dev-smoke.mjs` (`r242e357cd7a17a/agePlot_n5.json.gz`).

## 2026-12-14  Donor BMI in DEV metadata bundle and frontend UI

Branch devel, implementation and deployed DEV build 7245473.

### Done

- Extended `dnam-pull4webapp.pl` to export `subjects.bmi` as slot 12 of each
  `brains` row (preserving `null` when missing) and validate the updated 13-slot
  row shape and range (`0 < bmi < 200`). Documented the bundle shape in
  [data-refresh.md](data-refresh.md).
- Wired `bmi` into `dtaBrains` (with backward-compatible `null` fallback for
  legacy 12-slot bundles) and `getBrSelData()` in `src/comp/RDataCtx.jsx`.
- Added the **BMI** column (after **PMI**) to the Brain Set Builder Browse table
  (both simplified and by-region modes), Browse CSV/TSV exports, Brain Set
  exports (`getBrSelData`), and Bulk RNAseq Counts (`By subject`), rendering
  missing values cleanly as empty cells/fields.
- Extended `test/selection.mjs` to validate BMI schema, numeric/null values,
  CSV/TSV formatting, and legacy 12-slot compatibility.

### Measured

- Regenerated `public/data/multi_dta.json.gz` via `./refresh-data.sh`: 3,741
  donors (3,386 with BMI; 3,734 selectable, 3,379 with BMI), SHA-256
  `29567243232559c5193163231b24e2097eaf1f6720029e0618029410e75ab6c0`.
- `npm run lint`, `node test/selection.mjs`, and `npm run build-dev-based` all
  passed.
- Deployed `7245473` to `/dev/bdportal/` via `./deploy.sh dev`. Verified local
  and HTTPS `/api/ruthere`, `/api/pgplrinit`, `/api/pgdb/dslist/rnaseq`,
  byte-for-byte `multi_dta.json.gz` match, active DEV systemd services, and
  `node test/dev-smoke.mjs` (`r242e3527deff90/agePlot_n5.json.gz`).
- Verified in browser at `https://db.libd.net/dev/bdportal/` that the BMI column
  renders numeric values and empty cells for missing BMI in Brain Set Builder
  Browse (both total and by-region views) and Bulk RNAseq Counts (`By subject`).

## 2026-12-12  DEV identity refresh, RNA selection and autosomal panel

Branch devel. Integrated sprucingup and genotype-rewrite at 8c8d875,
completed the portal revisions at 44c4454 and 844d71f, and merged the
dependency branch at 6a93bdb. [Plan](../worklog/plan_26-12-12_14-28_devel.md).
Source data and PL/R are at ~/work/R/dbwrk revision bd97378.

### Done

- Regenerated the browser data from a repeatable-read snapshot. Aligned
  filters, matrix totals, RNA years, Counts and exports. Kept unknown
  WGS regions visible. Preserved the custom lists and color scheme.
- Updated plot controls, guide, keyboard navigation, narrow layouts,
  download choices, progress reporting and retry handling. Plots load
  the Cartesian Plotly bundle on demand.
- Enforced current portal membership on expression files and level-2
  access and ownership on genotype jobs. Checked current preferred assays
  during extraction. Extended the [imputed release](genotype-download.md)
  to selected windows on all autosomes. Kept the existing account levels.
- Verified the srv16 [staging ACL](deployment.md#plr-staging) with new
  PostgreSQL output. The new DEV identity can traverse the staging root
  and read new files. Existing outputs retain their permissions.

### Measured

- All 8,630 RNA samples agreed with the database export on 14 fields.
  Verified six year selections, all 452 AANRI WGS samples, browser layouts
  from 320 to 1440 pixels, and RNA Counts by subject and dataset.
- TLS checks compared the deployed files with the build, tested all 22
  dataset totals, seven signed-out denials and three real plot modes.
  The DEV middleware with isolated membership served four fresh exports
  and five degradation files byte-for-byte. Revoking membership denied access.
- A disposable queue under the DEV service identity produced VCF, BCF and
  PGEN for 477 donors at 68,945 sites in 77.4 seconds. Archive size was
  67,102,720 bytes. No live job, notification or account change was needed.
- Lint, builds and isolated browser integration passed. Both runtime
  package roots passed npm audit --omit=dev. Production checksums and PID were
  unchanged.

### Not done

No production promotion, real user login or live email test. The panel
excludes full chromosomes, chrX, typed products and raw IDATs. Moderate
development-tool advisories remain after compatible lockfile updates.

### Next

See [STATUS.md](../STATUS.md#next) for further qualification.

## 2026-11-30  DEV genotype pilot

Branch genotype-rewrite, implementation and deployed build 9941baf.
Pipeline feature/portal-release-subsets at ec9eb8d. Done: qualified a
chr22 slice from two real batches, created the separate DEV genotype
database, activated level-based access and deployed the DEV UI and worker.
[DEV pilot details and rollback](genotype-download.md#current-dev-pilot).

Measured: 477 preferred donors and 973 retained source sites. A real
two-donor HTTPS request delivered 833 variants with identical VCF/BCF/PGEN
keys. The request was audited once and the notification was accepted by the
relay. Unsigned download denied. Synthetic browser integration passed.
Production PID and static index SHA256 matched their pre-deployment values.

Pending: a wider source release, chrX qualification, real typed/IDAT
coverage checks and production rollout.

## 2026-11-30  Simplify permissions and reuse source frequencies

Portal 8d58e70 and pipeline ec9eb8d. Done: live useracc schema confirmed
login as its only column and primary key. The branch adds level 1 for
expression access and level 2 for genotype requests. Pipeline native INFO
uses saved batch frequencies with preferred genotype columns. Measured:
six pipeline tests and the isolated browser/API/worker suite pass. PLINK2
dosage import gave cohort frequencies 0.019989 and 0.25 for two synthetic
sites with source MAF 0.4, retaining only 0.25 at --maf 0.1.
Live migration, chrX/source qualification and DEV deployment are pending.

## 2026-11-30  Genotype release request integration

Branch genotype-rewrite, implementation d5ceacd. Pipeline companion
feature/portal-release-subsets, implementation 0f5feb3. Earlier baseline
reconstructed from git history: 30ede89 updated brain browse sizing and
genotype availability, and a66c0fe recorded the rewrite TODO.

Done: added MAF population and threshold controls, request-weighted R2/guard
options, durable jobs, access logging, explicit permission mode, partial
product manifests, private owner downloads and a separate srv16 worker.
Plan: [approved implementation plan](../worklog/plan_26-11-30_14-37_genotype-rewrite.md).

Measured: synthetic matrix/browse requests passed through a private HTTP
server, PostgreSQL and the central CLI. Verified native adapter submission and
status through server.js. Tested different MAF populations, same-count donor
changes, all five output choices, incomplete IDAT pairs, ID cross-checks,
idempotency, worker recovery, email retry, permission revocation and expiry.
DEV-based frontend build passes. Lint reports three existing warnings in
src/comp/gutils.js. Private restore rehearsal matched 25 currently served DEV
static files and nine baseline versioned backend files by SHA256.

Not done: real-data qualification, live DB migration, service restart and
DEV deployment. Real-DNA, live email and workload timing tests are pending.

Next: resolve the roster/chrX qualification and provision an approved DEV
queue and private spool. See [current status](../STATUS.md).
