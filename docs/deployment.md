# Deployment on srv16

Paths start at ~/work/web/bdportal on devel. See [STATUS.md](../STATUS.md)
for the active revision. Test the candidate at https://db.libd.net/dev/bdportal/.

## Layout

```text
URL path          Static root                     Middleware
----------------  ------------------------------  ---------------------------------
/dev/bdportal/    /var/www/html/dev/bdportal/      bdportal-server-dev.service 4097
/bdportal/        /var/www/html/bdportal/          bdportal-server.service 4095
/devel/bdportal/  /var/www/html/devel/bdportal/    bdportal-server.service 4095
```

The two hostnames db.libd.net and srv16.lieber.local share
/etc/nginx/snippets/app_dirs.conf. API locations precede the static ones.
The template is nginx/bdportal-api-locations.conf. No nginx change is
needed for routine builds. Leave port 4096 to sibfinder-server.service.

The DEV middleware runs server/server.js from this checkout. Its unit uses
DEV_PORT=4097, NODE_ENV=production and AUTH_URL=http://127.0.0.1:4017/
for local node_auth. The private server/.env supplies DB_SRV, DB_USER,
DB_PASS and JWTSHH. The DEV middleware and genotype worker run as
bdportaldev with Node 22. Unit settings and private queue details are in
[genotype-download.md](genotype-download.md#dev-service-configuration-and-rollback).
Keep the systemd environment and server/.env out of git and command output.

Production runs a separate copy in /var/www/node/bdportal-server. The
/dev and production services share rse and /ssdata/dbdata/h5base.
A change to those data or PL/R can affect both. The production middleware
and UI require a separate coordinated release before promotion.

## DEV publication

Save the previous static files, private settings and unit configuration.
Check for running genotype work before restarting. Use Node 22.12 or newer.
Install packages with npm ci at the root and in server/ when their respective
lockfiles change. The service identity needs read access to its dependencies.

```bash
npm run lint
./refresh-data.sh
npm run build-dev-based
sudo systemctl restart bdportal-server-dev bdportal-genotype-dev-worker
./deploy.sh dev
```

The DEV deploy regenerates data on srv16 using
[refresh-data.sh](data-refresh.md), exports VITE_COMMIT_HASH and
VITE_COMMIT_DATE from git for the build, verifies the Vite base and
bundle, then publishes with rsync checksums. The last file is index.html.
Older hashed assets stay available to open tabs. Use a matching middleware,
worker and frontend when rolling back.

## Verification

```bash
base=https://db.libd.net/dev/bdportal
curl -fsS http://127.0.0.1:4097/ruthere
curl -fsS "$base/api/ruthere"
curl -fsS "$base/api/pgplrinit"
curl -fsS "$base/api/pgdb/dslist/rnaseq"
curl -fsS "$base/data/multi_dta.json.gz" | cmp - public/data/multi_dta.json.gz
sudo systemctl is-active bdportal-server-dev bdportal-genotype-dev-worker
```

Expect online, pl/r and a list of active RNA datasets. Verify that unsigned
export, staging, degradation and genotype requests are denied. In the browser
check matrix selection, Browse, VA_PTSD years, RNA Counts and signed-out
plots. Use the [isolated integration suite](genotype-download.md#isolated-regression-test)
for both login tiers, request retries and private downloads.
