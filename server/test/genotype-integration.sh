#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${GT_PIPELINE:?set GT_PIPELINE to the pipeline feature worktree}"
: "${RELEASE_PYTHON:?set RELEASE_PYTHON to a Python environment with the release dependencies}"
root=$(cd "$(dirname "$0")/../.." && pwd)
scratch=$(mktemp -d)
export GT_TEST_ROOT=$scratch
export PGHOST=$scratch PGPORT=5432 PGDATABASE=rse PGUSER
PGUSER=$(id -un)
pgbin=$(pg_config --bindir)
cleanup() {
  "$pgbin/pg_ctl" -D "$scratch/pg" -m immediate stop >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT
## socket-only disposable cluster; no system server, service or credential files
"$pgbin/initdb" -D "$scratch/pg" --auth=trust --no-locale >/dev/null
"$pgbin/pg_ctl" -D "$scratch/pg" -o "-k $scratch -c listen_addresses=''" -l "$scratch/postgres.log" start >/dev/null
"$pgbin/createdb" -h "$scratch" rse
export PYTHONDONTWRITEBYTECODE=1
"$RELEASE_PYTHON" - <<'PY'
from pathlib import Path
import importlib.util, os, shutil, subprocess
pipeline=Path(os.environ["GT_PIPELINE"])
spec=importlib.util.spec_from_file_location("fixture",pipeline/"tests/test_release_subset.py")
f=importlib.util.module_from_spec(spec)
spec.loader.exec_module(f)
root=Path(os.environ["GT_TEST_ROOT"])
f.fixture(root)
shutil.copyfile(root/"mapping",root/"geno2brnum.tab")
raw=root/"raw_data"
typed=raw/"unimputed/postmortem/gt_synthetic_n30"
typed.mkdir(parents=True)
subprocess.run(["bcftools","annotate","-x","FORMAT/DS","-Ob","-o",typed/"hg38_gt_synthetic.bcf",root/"source.bcf"],check=True)
subprocess.run(["bcftools","index",typed/"hg38_gt_synthetic.bcf"],check=True)
idat=raw/"idat_synthetic"
idat.mkdir()
for name in ["chip0_Grn.idat","chip0_Red.idat","chip1_Grn.idat"]:
    (idat/name).write_text(name)
PY
cd "$root"
npm run build-dev-based -- --outDir "$scratch/web" >/dev/null
node --test server/test/genotype-integration.cjs
