#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

## keep generated build metadata out of the tracked environment file
VITE_COMMIT_HASH=$(git rev-parse --short HEAD)
VITE_COMMIT_DATE=$(git log -1 --format=%as)
export VITE_COMMIT_HASH VITE_COMMIT_DATE

docroot=/var/www/html
remote=
case "$(hostname -s)" in
  gryzen|gi7|guvb) docroot=/data/nginx/html; remote=gdebsrv: ;;
esac
case "${1:-dev}" in
  dev) target=dev/bdportal; build=build-dev-based ;;
  devel) target=devel/bdportal; build=build-devel-based ;;
  root|bdportal|/) target=bdportal; build=build-based ;;
  *) echo 'Usage: deploy.sh [dev|devel|root]' >&2; exit 1 ;;
esac

## publish the entry point last so a failed build leaves the running site intact
if [[ $(hostname -s) == srv16 && $target == dev/bdportal ]]; then
  ./refresh-data.sh
fi
gzip -t public/data/multi_dta.json.gz
npm run "$build"
test -s dist/index.html
grep -Fq "/$target/assets/" dist/index.html
cmp public/data/multi_dta.json.gz dist/data/multi_dta.json.gz
dest="$remote$docroot/$target/"
rsync -a --checksum --chmod=D755,F644 --exclude=/index.html dist/ "$dest"
rsync -a --checksum --chmod=F644 dist/index.html "$dest"
echo "Deployed $VITE_COMMIT_HASH to $dest"
