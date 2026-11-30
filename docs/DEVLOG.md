# Development log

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
