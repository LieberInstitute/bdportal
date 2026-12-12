#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

## validate a complete snapshot with the same selection code that the browser uses
mkdir -p .test-data public/data
stage=$(mktemp -d .test-data/portal-data.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
./dnam-pull4webapp.pl -o "$stage/multi_dta.json" "$@"
gzip -n -9 "$stage/multi_dta.json"
node test/selection.mjs "$stage/multi_dta.json.gz"
mv -f "$stage/multi_dta.json.gz" public/data/
sha256sum public/data/multi_dta.json.gz
