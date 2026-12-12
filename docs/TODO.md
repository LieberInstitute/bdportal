# TODO

## Rewrite the genotype download (added 2026-11-15, reviewed 2026-11-30)

Current status and release scope are in [STATUS.md](../STATUS.md) and
[genotype-download.md](genotype-download.md). The original design follows.

### Behavior before the rewrite

Portal paths below are relative to ~/work/web/bdportal at a66c0fe on
genotype-rewrite. In src/comp/RSelSummary.jsx, the Brain Set Builder's matrix
and browse views open src/comp/DlgReqGeno.jsx to confirm a donor count and
email address. There are no filter or product controls. BrSetButtons suppresses
another request by donor count alone, even when the donors change or the first
submission fails. In src/comp/RDataCtx.jsx, reqGenotypes sends only tok and
brnums to POST /api/gtreq and reads the reply as text without checking res.ok.

In server/server.js, POST /gtreq verifies the JWT, logs the donor list through
logActivity (action req_geno, dtype genotype), schedules file creation and
replies "starting gt job" before setup succeeds. It runs an untracked external
worker, genotypes/gt_subset.sh, against maf01.n2630.rsann.bcf (2022, 2,630
arrays, fixed MAF 0.01). On success it emails a cdbFileStore link promising
three days of availability. An extraction error goes only to the server log.

The configured srv16 base is /ssd/dbdata/h5base. Under genotypes/ the BCF
symlink was dangling on review: the helper exited 1 at its input-file check.
The /ssdata/dbdata/h5base copy cited in the identity survey has the same
helper and June 2023 map by checksum. Comparing the legacy map with
~/work/genotyping/geno2brnum.tab (3,618 distinct donors, SHA256 prefix
38bd5b61f25a2d2b) reproduces 61 arrays assigned to a different donor, 8
arrays now unmapped and 1,085 current donors absent from the legacy map.
See ~/work/R/dbwrk (37ca76c), brnum-identity/surveys/brnums-gt-rnums-identity-survey-report-2026-11-15.md,
section 10, and brnum-identity/STATUS.md for outstanding array conflicts.

### Agreed filter contract for imputed downloads

Expose one MAF threshold, a visible choice of MAF population, and a combined
imputation R2 threshold. Use inclusive cutoffs and compare full-precision
values. Display MAF as a percentage with its equivalent fraction (1% = 0.01).
The API and pipeline accept fractions.

- **MAF in the source release** is the default for every selection size
  (minimum 0.01, range [0, 0.5]). Use the saved imputation batch frequencies.
  At each normalized biallelic site, pool aligned INFO/AF values weighted
  by covered allele counts across the original imputation batches,
  then fold the pooled frequency p to min(p, 1-p). Folding each batch first
  can count different alleles. The same release provides a stable frequency
  criterion even for one donor. Select genotype columns using the preferred
  assay mapping. Original batch frequencies can include alternate assays.
- **MAF in my selected donors** uses the same threshold in place of the
  optional source MAF cutoff. After resolving the delivered cohort, compute
  p as the sum of nonmissing ALT dosages divided by their total ploidy, then
  fold p. Report dosage coverage and minor-allele dosage count. For ten
  diploid donors with complete DS, 1% corresponds to only 0.2 dosage copies.
  Explain this in the UI and keep the population choice explicit. Zero turns
  off the optional MAF cutoff. An empty dosage denominator gives undefined
  cohort MAF and cannot satisfy a positive cohort cutoff.
- **Source-release eligibility** is fixed before any request. The standing
  rule in ~/work/genotyping/imputation_pipeline (da3a5c3),
  docs/imputation_R2_thresholds.md, requires source combined R2 >= 0.3 AND
  at least five expected minor-allele copies at the site. Expected copies
  equal pooled source MAF times covered source allele count. Apply this
  floor once in the release, including when optional MAF is zero. Requiring
  five copies again in a small request could eliminate every site.
- **Minimum combined imputation R2 for my selected donors** defaults to 0.8
  (range [0.3, 1], sensitivity setting 0.4). Within the eligible release,
  use sum(w_b * R2_b) / sum(w_b), with w_b = n_b * p_b * (1-p_b).
  R2_b and aligned ALT frequency p_b come from the imputation batch.
  For the release score n_b counts covered source donors. For the request
  score it counts delivered donors covered by batch b at this site. One
  informative batch yields its own R2. Undefined scores cannot pass. Record
  coverage and missing quality inputs explicitly. This score estimates
  quality for the delivered batch mix using source imputation statistics.
- **Exclude guard-flagged variants** by default. A represented batch triggers
  the request guard if it covers a delivered donor at the site, its R2 < 0.3
  and it has >= 10 expected minor-allele copies in the full source batch.
  An absent batch cannot trigger the request guard. Allow inclusion as a
  separate explicit choice, including for sensitivity analyses. Lowering R2
  alone keeps the guard enabled. Retain per-batch evidence and all available
  calls at passing variants. A low batch R2 never masks individual genotypes.

### Central imputation pipeline work

Paths in this section are relative to ~/work/genotyping/imputation_pipeline
at da3a5c3. The maintained wrapper is subset_merge_imputed.sh. Its README.md
and local AGENTS.md document source tiers, dosage rules and supported outputs.

1. **Build or qualify a versioned working release.** Inventory indexed,
   genoID-labeled inputs under ~/work/genotyping/processed_data/imputed/postmortem.
   All 11 gt_*_n* directories inspected contain both filtered tiers and a
   chrAll_concat.bcf. Verify unfiltered coverage, sample headers, GRCh38 REF,
   indexes and one preferred assay per source donor. Build a full-precision
   table keyed by normalized CHROM/POS/REF/ALT with batch R2, aligned AF,
   covered donors/alleles and expected copies. Record the original batch
   allele count behind native AF. Retain coverage information sufficient
   to intersect batch coverage with a requested donor set. Bind quality
   tables, roster, mapping and source files to the release manifest. Apply
   the fixed source floors before constructing the working genotype files.
2. **Preflight donor identity for each product.** Resolve canonical BrNums
   (Br763 -> Br0763) to the single preferred genoID in the live central map.
   DNum identifies a DNA sample. In ~/work/R/dbwrk at the revision above,
   genotyping-tracking/update_genotype_ids.R syncs subjects.genotype_id and
   genotyped to this map. The gt_info inventory also contains nonpreferred assays. Join
   gt_info by exact geno_id for batch, array, call_rate and review flags.
   Check DB agreement if using it for identity. Never pick the highest call
   rate or silently substitute an alternate. Pin the mapping checksum and
   source manifest across preflight, extraction and retries. Verify genoIDs
   against batch headers before reheadering; require matching provenance for
   BrNum-labeled caches after corrections. Fail on ambiguous or duplicate
   assignments. Report missing mapping, mapped-but-absent and disputed arrays
   separately. Default to stopping on incomplete coverage; require explicit
   consent and a recorded delivered cohort for partial results.
3. **Add a reusable release-based mode to the maintained scripts.** The CLI
   must work independently of the portal. In subset_merge_imputed.sh accept
   the release ID, MAF population and minimum, combined R2 minimum and guard
   choice. Validate them centrally, run donor preflight first and use its
   delivered roster. Record effective options, population sizes, source
   versions and decisions in reports and resume checks.
   - In subset_imputed_R.8_MAF.01.sh, add a path for covered preferred assays
     using verified working-release or unfiltered inputs. Existing strict
     INFO/R2 and INFO/MAF tiers have already discarded batch records. They
     cannot supply this mode even at the default thresholds.
   - Select candidate keys by release eligibility, request-weighted R2,
     request guard and, in source mode, pooled source MAF. Maintain one
     implementation of these decisions in the central pipeline. In cohort
     mode, read selected GT/DS, merge exact alleles, normalize against GRCh38,
     split and deduplicate, then apply the MAF cutoff to delivered DS. Match
     source and request keys after the same normalization in either mode.
     Annotate dbSNP after splitting.
   - In mergeflt_subsets_by_MAF.01.sh use one ordered final key list and one
     donor order for all imputed exports. Write indexed BCF/VCF preserving
     original GT, phase and fractional DS. Import that selection directly
     into PLINK2 with dosage=DS. Bypass the legacy PGEN-only MAF, missingness
     and HWE filters in this mode. PGEN regenerates hard calls from dosage.
     If offered, BED is a hard-call export and GP/HDS require source fields.
   - Preserve legacy CLI defaults, exit codes, outputs and resume behavior
     for existing callers. Keep --source-r2 and --source-maf as strict
     per-batch filters (defaults > 0.8 and > 0.01, supported minima 0.5 and
     0.005). Keep repeatable --plink-maf for PGEN (defaults 0.01 and 0.05).
     Reject mixed legacy and release-mode options. An old run manifest
     identifies a legacy run. Refuse cross-mode resume or changed release,
     mapping, delivered cohort or filter settings.
4. **Adapt the sib-study extractor design.** The exact reference is
   ~/work/genotyping/imputation_pipeline/sibstudy/src/extract_autosomal_view.py.
   Reuse its full-precision quality-table selection, ordered selected.ids,
   per-chromosome counts, input hashes, fresh index checks, direct DS export
   and dosage comparisons. Its native writer copies complete full-cohort
   records. Adapt verification to compare the delivered sample columns with
   the corresponding source columns. Its 3,205-donor roster, AF_EST, MAC_EST,
   R2W, R2_GUARD, coverage and primary counts describe that specific autosomal
   release. Build a qualified portal-source catalog and derive request metrics
   from the actual selection. Do not import the study's primary MAC >= 10
   default, guard flags, allele list or summary statistics as portal defaults.
5. **Verify central outputs before connecting the portal.** Use a two-batch
   fixture with unequal batch sizes, opposite minor alleles, divergent source
   and cohort MAF, fractional and missing DS. Include a source-rare variant
   enriched in the selection. Test single-donor, single-batch and skewed
   requests, release MAC just below and at five, zero R2 weight, guard copies
   just below and at ten, batch R2 exactly 0.3, and an unrepresented flagged
   batch. Assert exact keys at inclusive MAF/R2 boundaries and both guard
   settings, preservation of calls in a weak contributing batch, identical
   ordered VCF/BCF/PGEN variants and donors, source GT/DS fidelity and PGEN
   dosage within format precision. Exercise stale inputs, ambiguous/missing
   donors, legacy CLI outputs, and resume success and mismatch rejection.

### BD Portal integration

1. **Collect and validate the request.** In the matrix and browse dialogs,
   show the agreed choices and defaults, their populations, and the small-
   selection example. Submit canonical donors, products, mafPopulation
   (source or selected), mafMin, combinedR2Min and allowGuarded through
   reqGenotypes to /gtreq. Validate authorization, list shape/size, allowed
   choices, finite numbers, ranges and product combinations before queuing.
   Return actionable 4xx errors. Replace the count-only guard with pending
   state and idempotent retries keyed to the full request. Show the job ID
   on acceptance. Pass validated options to the central CLI as arguments.
   The portal owns request handling and displays pipeline results. All
   variant calculations and selection belong to the central pipeline.
2. **Package authorized products and provenance.** Offer typed per-batch
   GT-only VCFs via subset_unimputed.sh and actual Red/Grn IDAT pairs via
   subset_idats.sh as separate options. Imputation filters apply only to
   imputed products. Include the release ID, effective filters, variant
   counts by stage, and per-product donor manifest with requested/found/
   missing status, preferred genoID, batch/array, call rate from gt_info,
   identity caveats and omissions.
3. **Run and audit asynchronous jobs.** Persist the specification and
   parameterized logActivity access record (req_geno, genotype) before HTTP
   202. Track requester, parameters, job ID, stages, outcomes and expiry.
   Bound concurrency and scratch space. Use per-job staging and validated
   resume. Verify indexes, manifests and archive contents before atomic
   publication. Enforce download authorization and expiry. Email a ready
   link or failure notice, retry delivery independently and clean staging.
4. **Test both UI entry points through download.** Change MAF population and
   thresholds on identical donors, then submit different donors of equal
   count. Check CLI arguments, manifest settings and downloaded keys against
   the central fixture. Test invalid or unauthorized requests, duplicate
   submissions, worker restart/failure, logs, email retry, access and expiry.
   Verify a corrected swap, padded BrNums, an alternate with higher call
   rate, stale headers, partial results, typed calls and IDAT pair checksums.

### Rollout decisions and remaining qualification

- Run asynchronous jobs on srv16 with private per-request downloads and a
  three-day expiry. Allow partial results and identify omitted donors and
  reasons per product. Typed-only and IDAT-only requests are supported.
- Add useracc.level. Level 1 allows expression assays. Level 2 also allows
  genotype requests and downloads. Existing and new accounts default to
  level 1. See docs/genotype-download.md for rollout and rollback. Omit
  disputed or ambiguous identities pending review.
- Include GRCh38 chrX and both PARs when processing sex, source GT/DS scale
  and per-site coverage can be qualified. Samples outside a returned batch
  record stay missing. The catalog needs a reviewed preferred roster,
  identity holds and original imputation batch coverage.
- DEV deployment requires a qualified release and an approved database for
  genotype_job and the useracc.level migration. See STATUS.md for verified branch behavior
  and outstanding real-data checks.
