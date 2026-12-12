# RSE backend integration

The source of PL/R module 7 is ~/work/R/dbwrk/plr_modules.7.R at bd97378.
Its paired-store review is in brnum-identity/audit/2026-12-12_portal_metadata/
under that root. The portal uses this module through PostgreSQL save_rse and
save_plot. No second module copy is maintained in the portal repository.

Paths below start at ~/work/web/bdportal on devel. [STATUS.md](../STATUS.md)
identifies the active portal revision.

- [The bundle](data-refresh.md) carries the RNA subset in field six.
  VA_PTSD has 1,280 Year 1 and 1,254 Year 2 samples. PTSD_BrainOmics has
  959 across four years. AANRI has 885. The RNA selection, Counts, plots and
  exports use the same filtered sequencing IDs. Browser, store and exports
  use registered region names, including BLA, DG and CA.
- server/server.js permits public plots and requires current membership on
  export and file transfer. All current active RNA datasets are public.
  The restricted-dataset dialog remains for a future restricted selection.
  The database also requires current, active, public samples.
- Client-facing errors include reviewed PL/R messages for empty feature
  sets, mixed-dataset exon or junction selections, missing or ambiguous
  genes and stale samples. Other database errors stay private.
- In a mixed-year junction export the row union includes sites reported
  by the selected panels. A sample with no panel measurement at a site
  has NA in R and a blank table cell. Measured zero remains zero.
- Gene exports retain distinct GENCODE IDs. Plots reject symbols matching
  multiple loci. Age plots use recorded prenatal ages, retain fetal-only
  groups in the legend and fit smooth curves only with sufficient data.
- [Deployment](deployment.md) covers the DEV candidate. Production promotion
  is separate.
