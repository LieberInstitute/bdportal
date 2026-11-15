# TODO

Larger pieces of work that are decided but not started. Newest first.

## Rewrite the genotype download (added 2026-11-15)

Why: the current path is stale and structurally limited.

- `server/server.js` (`req_geno`) runs `genotypes/gt_subset.sh` on one fixed
  file, `/ssdata/dbdata/h5base/genotypes/maf01.n2630.rsann.bcf`, a 2022 merge
  of 2,630 arrays, and relabels samples through a copy of `geno2brnum.tab`
  from 2023-06.
- Against the current central mapping (`~/work/genotyping/geno2brnum.tab`,
  3,618 donors) that copy assigns 61 arrays to another donor, has 8 arrays
  that are no longer mapped, and lacks 1,085 genotyped donors. Evidence:
  `~/work/R/dbwrk/brnum-identity/surveys/brnums-gt-rnums-identity-survey-report-2026-11-15.md`,
  section 10.
- The merge has one fixed filter (MAF 0.01) and no unimputed or raw data.

Target:

1. Extract on request from the current per-batch imputed files (multi-batch,
   merged on the fly) with the maintained subsetting scripts in
   `~/work/genotyping/imputation_pipeline` (`subset_merge_imputed.sh`; read
   that directory's AGENTS.md for the dosage rules: never VCF -> PLINK1 BED
   -> PGEN, keep DS).
2. Let the request carry the imputation quality (R2) and MAF thresholds.
3. Resolve BrNums through the live central mapping (or `rse.subjects` /
   `gt_info`, which `genotyping-tracking/update_genotype_ids.R` keeps equal
   to it), never through a copied file.
4. Offer unimputed (typed) genotypes for the same donors, and packaging of
   the raw IDAT files on request.
5. Report per request which donors were found, which array each came from,
   and its call rate (`gt_info`), so a low call-rate or disputed array is
   visible to the requester.
6. Keep the job asynchronous (mail with a download link), with the same
   access logging as today (`logActivity`, action `req_geno`).

Open questions: where jobs run (srv16 only, or a queue), size limits per
request, how long results are kept, and whether restricted donors need a
separate approval step. Until the rewrite ships, decide whether the current
download stays enabled with its 2023 mapping.

Related: donor-identity findings and open array-label conflicts are tracked
in `~/work/R/dbwrk/brnum-identity/STATUS.md`.
