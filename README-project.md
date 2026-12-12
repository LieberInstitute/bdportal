# bdportal Project Overview

## Purpose and Runtime Shape

bdportal is an internal LIBD data portal for building brain/sample sets, browsing available assays, exploring bulk RNAseq plots, and requesting downloadable data products. The DEV candidate is at https://db.libd.net/dev/bdportal/. See [STATUS.md](STATUS.md) for the current revision.

The repository contains two runtimes:

- A Preact/Vite frontend served from the repository root.
- A Node/Express middleware in `server/` that talks to Postgres, authentication/mail services, and LAN file staging locations.

For local development, run the middleware locally on `4095` and the Vite frontend on `8080`. The frontend calls a same-origin `/api` prefix, and Vite proxies `/api/*` to the middleware during development.

Use Node 22+ for local development. The root and middleware packages both declare `engines.node >=22.12`, the root includes `.nvmrc`, and the frontend uses Vite 7. The middleware JWT dependency path was refreshed so it no longer requires the old Node 18 runtime.

## Frontend Architecture

The frontend entrypoint is `src/app.jsx`. It renders the global header, sets up shared providers, and switches between page modules based on the current hash route. Routing is custom and hash-based, with helpers in `src/comp/header.jsx`.

Primary route areas:

- `brsel`: Brain Set Builder, with `matrix` and `browse` tabs.
- `rna`: Bulk RNAseq, with `sel` and `exp` tabs. The reports component exists but is not currently exposed in the nav.
- `dnam`: placeholder DNA methylation page.
- `lrna`: placeholder long RNAseq page.

Important shared modules:

- `src/appcfg.js`: exports `APP_BASE_URL`, `MW_SERVER`, and commit metadata from Vite environment variables. By default, `MW_SERVER` is the app base path plus `/api`.
- `src/comp/RDataCtx.jsx`: central data/model layer for loaded metadata, filter state, selected samples/brains, login state, backend requests, downloads, and plot helpers.
- `src/comp/FltMList.jsx`, `AgeDualPanel.jsx`, `RSelSummary.jsx`: reusable filtering and selection UI.
- `src/pages/br/`: Brain Set Builder matrix and browse views.
- `src/pages/rna/`: RNA selection and exploration views.

Data loading starts in `RDataProvider`. The browser fetches `APP_BASE_URL + "data/multi_dta.json.gz"`, decompresses it with `fflate`, parses JSON, and populates global arrays and counts in `loadData()`.

## Feature Area Notes

Brain Set Builder and RNA exploration are the most developed frontend areas. Brain Set Builder uses shared metadata, filters, and selection summaries to build subject/sample sets and exports. RNA routes reuse the global selection/data model for expression exploration and plot/download requests.

When changing shared modules such as `RDataCtx.jsx`, verify every feature area that depends on the shared state, not only the screen that motivated the change. Table and export views should keep their rendered columns, filtered row sets, and CSV/download outputs in sync.

## Backend Architecture

The middleware lives in `server/server.js` and uses:

- `server/config.json` for base config such as database name and app port.
- `server/.env` for private local credentials and secrets: database host/user/password and JWT secret.
- `server/db.js` for a shared `pg` connection pool wrapper.

Default backend config:

- Database name: `rse`
- Port: `4095`
- DB host/user/password: from `server/.env`
- Hostname-specific paths: selected in `server/server.js`

The middleware normalizes logins, checks membership in rse.useracc and
uses /auth and /authck with the login dialog. See [server/README.md](server/README.md)
for access rules. The public metadata routes are /pgdb/dslist and /pgdb/dsets.
Expression uses /pgdb/gcheck, /pgdb/adl, /pgdb/plotdl and the staged file
routes. The [genotype worker](docs/genotype-download.md) handles private
archives and notifications. See [deployment](docs/deployment.md) before
changing server mounts, credentials or service configuration.

## Data and Generation Scripts

The app's bundled browser metadata is `public/data/multi_dta.json.gz`. It contains normalized arrays for data types, datasets, regions, diagnoses, subjects/brains, and sample metadata. The UI reindexes database IDs into compact client-side indexes while keeping database ID maps for backend requests.

Run `./refresh-data.sh` from the repository root on srv16. It runs
dnam-pull4webapp.pl, validates the metadata and runs the frontend selection
checks before publishing the local bundle. See [data refresh](docs/data-refresh.md)
for the field definitions, assay types and inclusion criteria.

The `brains` rows include subject identifiers, demographic fields, sequencing flags, genotype status, and drop status. Check the generator and `loadData()` together when changing the metadata shape so bundled data and frontend parsing stay compatible.

Generation and database-adjacent files:

- `dnam-pull4webapp.pl`: canonical metadata generator for the frontend bundle.
- `pull4webapp.pl`: older metadata generator retained for reference unless a legacy workflow specifically needs it.
- `_db_.stored_procs_funcs.sql`: database-side stored procedures/functions used by data export and plotting flows.
- [PL/R integration](docs/rse-backend-followups.md) points to the database repository.
- `server/genotype/` implements request validation, the worker and staging limits.
- `nginx/bdportal-api-locations.conf`: production nginx proxy locations for same-origin middleware API routing.
- `nginx/install-bdportal-api-proxy.sh`: srv16 installer that backs up the nginx app snippet, installs the proxy locations, tests nginx, and reloads it.

## Local Setup

Clone:

```bash
gh repo clone LieberInstitute/bdportal /Users/gpertea/Documents/bdportal
cd /Users/gpertea/Documents/bdportal
```

Install dependencies:

```bash
npm ci
cd server
npm ci
```

Copy private middleware config from srv16:

```bash
scp srv16:~/work/web/bdportal/server/.env server/.env
printf "\nserver/.env\n" >> .git/info/exclude
```

For this Mac checkout, the copied env was adjusted to use `glin` as the DB host and the local `gpertea` Postgres user via `~/.pgpass`, avoiding a password copy in `server/.env`.

Run middleware:

```bash
cd server
npm start
```

Run frontend in another terminal:

```bash
npm run dev
```

Build frontend:

```bash
npm run build
npm run build-based
```

Deployment-oriented build scripts choose different Vite base paths:

- `build-based`: `/bdportal/`
- `build-dev-based`: `/dev/bdportal/`
- `build-devel-based`: `/devel/bdportal/`

## Development Cautions

- Do not commit `server/.env` or paste its values into docs, logs, issues, or chat.
- The root `.env` is tracked. deploy.sh supplies commit metadata in the build environment.
- Vite development mode proxies same-origin `/api/*` requests to local middleware.
- Production/build mode should normally leave `VITE_MWSERVER` empty so the app uses `/bdportal/api`, `/dev/bdportal/api`, or `/devel/bdportal/api`. nginx proxies the DEV path to port 4097 and the other two to 4095.
- Set `VITE_MWSERVER` only for an intentional explicit middleware override; do not bake `srv16` hostnames or raw `:4095` URLs into deployable bundles.
- On srv16, run `nginx/install-bdportal-api-proxy.sh` to install the nginx locations before the static app locations in `/etc/nginx/snippets/app_dirs.conf`, run `nginx -t`, and reload nginx.
- Use parameterized queries for request values and explicit allowlists for identifiers.
- `RDataCtx.jsx` contains many module-level mutable structures. When changing filters, counts, or selected sample logic, verify all affected feature areas.
- Views with export/download behavior should keep visible UI state and generated outputs aligned.
- `dist/`, `build/`, and `node_modules/` are generated and ignored.

## Current Project Notes

- Same-origin middleware API routing should be preserved for local and deployed builds.
- Login is handled through an in-app same-origin dialog backed by middleware `/auth`.
- Frontend and middleware dependencies target Node 22+.
- Keep task-specific handoffs, feature plans, and latest-commit status notes in separate files so this project overview remains stable.

## Verification Checklist

After setup or meaningful code changes:

```bash
npm run lint
npm run build
curl http://localhost:4095/ruthere
curl http://localhost:4095/pgplrinit
curl http://localhost:8080/api/ruthere
curl http://localhost:8080/api/pgplrinit
```

Against `glin`, `GET /pgplrinit` should return `pl/r` when DB permissions and R libraries are healthy. Use `GET /pgdb/dslist/rnaseq` as an additional practical metadata DB smoke test.

Then open `http://localhost:8080` with the middleware running and check:

- The page loads `public/data/multi_dta.json.gz`.
- The header server status reaches middleware.
- Brain Set Builder tabs render.
- Bulk RNAseq select/explore tabs render for a valid loaded selection.
