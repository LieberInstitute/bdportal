# Refreshing the bundled metadata

Paths start at ~/work/web/bdportal on devel. See [STATUS.md](../STATUS.md)
for the current revision and counts. Treat the tracked snapshot as historical.
Refresh the local copy before using a fresh checkout for data work.

The browser loads `public/data/multi_dta.json.gz` at startup (see
`RDataProvider` and `loadData()` in `src/comp/RDataCtx.jsx`). It is generated
from the `rse` PostgreSQL database by `dnam-pull4webapp.pl`.
The startup request revalidates the metadata URL with the server, so a normal
page reload picks up a refreshed bundle even when the browser cached the old file.

Genotype availability is maintained from the corrected central mapping,
`~/work/genotyping/geno2brnum.tab` (on srv16 this resolves to
`/dbdata/cdb/genotyping/geno2brnum.tab`). The generator checks every database
subject against that mapping before writing output. A populated
`subjects.genotype_id` is not a safe fallback: that field can retain an older
assignment after sample-swap corrections.

## Command

Run on srv16 with a current rse connection and Node 22.12 or newer.

```bash
perl ~/work/R/dbwrk/sync_genotype_status.pl --check
./refresh-data.sh
```

The script takes a repeatable-read snapshot with dnam-pull4webapp.pl,
compresses it with gzip -n -9 in .test-data, then runs test/selection.mjs.
The test uses the real frontend selection functions. It verifies brain
counts, year filters, protocol totals and age-filter conversions. Only a
passing snapshot replaces the local bundle. The DEV deploy on srv16 runs
this step automatically. Keep generated data local and out of commits.

If the genotype check fails, preview and reconcile the flags first:

```bash
mkdir -p .test-data
perl ~/work/R/dbwrk/sync_genotype_status.pl --report .test-data/genotype-status-preview.json
perl ~/work/R/dbwrk/sync_genotype_status.pl --apply --report .test-data/genotype-status-before.json
```

The synchronizer runs on srv16 with local PostgreSQL peer authentication.
It sets `subjects.genotyped=true` for mapped donors and NULL for unmapped
donors (unknown availability), and leaves genotype IDs and demographics alone.
`--apply` requires a new report filename and saves the prior flags before the
transaction commits. Review the preview, including genotype-ID drift, before
applying it. Re-run the check after updating the central mapping or importing
subjects. The generator rejects an empty, malformed, or ambiguous mapping and
any availability disagreement; it does not repair the database itself.
Use `--mapping FILE` for the synchronizer and `-g FILE` for the generator to
validate against the same alternate mapping. The generator otherwise uses
`$GENOBASE/geno2brnum.tab`, falling back to `~/work/genotyping/geno2brnum.tab`,
and prints the mapping's SHA256 for provenance.

With `-o`, the script writes `file.tmp`, parses it back with `JSON::PP`,
checks that every top-level array is present and that `datasets`/`sdata`
have one entry per data type, then renames it into place. A failed run leaves
no partial output under the final name. Warnings and a summary (brains,
GUID count, regions, dx, samples per data type) go to stderr.

## JSON shape

```
dtypes   [ "rnaseq", "dnam_450k", "dnam_WGBS", "wgs" ]  (rnaseq first, then alphabetical)
mod, sex, race   category name arrays (index = position + 1)
datasets [ per dtype: [ ord, name, public, dbid, sample_count, refs ] ]
reg      [ ord, name, fullname, dbid, count_per_dtype... ]   (regions with any samples)
dx       [ ord, dx, name, dbid, subject_count_per_dtype... ] (all dx rows)
brains   [ ord, brint, guid, dx#, race#, sex#, age, pmi, mod#, has_seq, genotyped, dropped, bmi ]
sdata    [ per dtype: [ br_ord, sample_id, dataset_ord, reg_ord, proto, RNA subset ] ]
```

In each `brains` row, `pmi` and `bmi` are numeric values or `null` when unavailable.

RNA rows have a sixth field from dataset_subsets.name. A missing subset
uses an empty string. Datasets with multiple recorded years offer a year
filter. Other assay types use five fields. RNA protocol ordinals are 1
PolyA, 2 RiboZeroHMR, 3 RiboZeroGold and 4 unrecorded. Other data types
use 1. These ordinals must agree with dtaNames.proto in RDataCtx.jsx.

Missing regions have a display label of Region unrecorded with database ID
0 and their own positive browser ordinal. PostgreSQL samples.r_id remains
NULL. Count each eligible experiment in the regional totals and each
distinct donor once per diagnosis and assay type. A donor can occur in
several regions. Open sample_flags remain in PostgreSQL.

## Data rules enforced by the generator

- Dropped samples and samples of dropped subjects are excluded from `sdata`
  and all counts; dropped subjects still appear in `brains` with `dropped=1`.
- Subjects with NULL `race` or `sex` are excluded from `brains` (and their
  samples from `sdata`) with a warning. These are placeholder records such as
  the ten `xdata='not-in-LIMS'` genotyped brains (Br0927, Br1091, ...). Fix
  such records upstream in dbwrk if they should ever carry data.
- A race/sex/MoD value missing from the script's index tables (enum change)
  skips the subject with a warning instead of aborting; update the tables.
- A dataset whose derived type is NULL (a `dnam` dataset without
  `datasets.info` = `450k`/`WGBS`) is reported and skipped.
- A sample referencing a dataset or region that produced no entry aborts the
  run (database inconsistency).
- Strings are JSON-escaped; unquoted slots must be numeric.

## Upstream (dbwrk)

Database and RSE store changes come from `~/work/R/dbwrk` (`rse_ETL.R`,
`add_or_update_BrNums.R`, `update_seq_provenance.R`, `GUIDs/load_nda_guids.sql`).
See its `README.md`, `docs/RNA-Seq_ETL.md` and `docs/RNA-Seq_provenance.md`.
RNA expression exports use the registered experiment RIN. The metadata
bundle omits sequencing provenance and the separate donor screening RIN.

## Sanity check against the previous bundle

```bash
node -e '
const fs=require("fs"),z=require("zlib");
const j=JSON.parse(z.gunzipSync(fs.readFileSync("public/data/multi_dta.json.gz")).toString());
console.log(j.dtypes, j.datasets.map(a=>a.length), "brains", j.brains.length,
  "guids", j.brains.filter(b=>b[2]).length, "bmi", j.brains.filter(b=>b[12]!=null).length,
  "samples", j.sdata.map(a=>a.length));'
```
