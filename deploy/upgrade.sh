#!/usr/bin/env bash
# Upgrade an existing hosted installation with unchanged dependencies.
# Usage: bash deploy/upgrade.sh <trusted commit or packaged tar.gz path> <trusted SHA256 of archive>
set -euo pipefail
root=/opt/yanmian
test -L "$root/current"
old=$(readlink -e "$root/current")
test -d "$root/models"
test -d "$old/frontend/node_modules"
sudo -n systemctl is-active yanmian-api yanmian-web
work=$(mktemp -d)
echo "Logs: $work | Previous: $old"
if [[ $1 =~ ^[0-9a-f]{40}$ ]]; then
    archive=$work/source.tar.gz
    curl --retry 2 --connect-timeout 8 --max-time 80 -fsSL "https://codeload.github.com/Zhang-B666/YanMian-AI/tar.gz/$1" -o "$archive"
else
    archive=$(realpath -e "$1")
fi
[[ $2 =~ ^[0-9a-f]{64}$ ]]
echo "$2  $archive" | sha256sum -c -
if [[ $archive == "$work/source.tar.gz" ]]; then
    mkdir "$work/src"
    tar xzf "$archive" --strip-components=1 -C "$work/src"
    archive=$("$root/venv/bin/python" "$work/src/deploy/package.py")
fi
dest=$(sudo -n mktemp -d "$root/ym-$(date +%Y%m%d%H%M%S)-XXXXXX")
echo "Building $dest"
sudo chmod 755 "$dest"
sudo tar --no-same-owner -xzf "$archive" --strip-components=1 -C "$dest"
diff -q --strip-trailing-cr "$old/frontend/package-lock.json" "$dest/frontend/package-lock.json"
# Earlier hosted builds installed template packages without listing them.
# Check new/changed pins against the actual environment, without mutating it.
"$root/venv/bin/python" - "$old" "$dest" <<'PY'
from importlib.metadata import version
from pathlib import Path
import sys

def pins(directory):
    lines = (Path(directory) / 'backend/requirements-lock.txt').read_text().splitlines()
    return {line.strip() for line in lines if line.strip() and not line.startswith('#')}

for pin in sorted(pins(sys.argv[2]) - pins(sys.argv[1])):
    name, required = pin.split('==')
    installed = version(name)
    if installed != required:
        raise SystemExit(f'{pin} required, found {installed}')
    print(f'Confirmed {pin}')
PY
sudo ln -s "$root/models" "$dest/backend/models"
sudo cp -a --reflink=auto "$old/frontend/node_modules" "$dest/frontend/"
cd "$dest/frontend"
sudo chown -R yanweb:yanweb "$dest/frontend"
if ! sudo -u yanweb env PATH="$root/node/bin:/usr/bin:/bin" NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=1024 "$root/node/bin/node" node_modules/next/dist/bin/next build >"$work/build.log" 2>&1; then
    tail -35 "$work/build.log"
    exit 1
fi
tail -15 "$work/build.log"
test -f .next/BUILD_ID
test -f src/app/practice/page.tsx
sudo chown -R root:root "$dest/frontend"
sudo mkdir -p .next/cache
sudo chown -R yanweb:yanweb .next/cache
cd "$root"
switch_version() {
    sudo ln -s "$1" "$dest/.switch"
    sudo mv -Tf "$dest/.switch" "$root/current"
    sudo systemctl restart yanmian-api yanmian-web
}
rollback() {
    if [[ $(readlink -e "$root/current") == "$dest" ]]; then
        echo "Restoring $old"
        switch_version "$old"
    fi
}
test "$(readlink -e "$root/current")" = "$old"
trap rollback EXIT
switch_version "$dest"
for i in {1..30}; do
    sleep 1
    if curl -fs --max-time 3 http://127.0.0.1:18610/api/health -o /dev/null &&
       curl -fs --max-time 5 http://127.0.0.1:18611/practice -o "$work/practice.html" &&
       grep -q '专项重练' "$work/practice.html" &&
       [[ $(curl -s --max-time 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:18610/api/practice/drills) == 401 ]]; then
        trap - EXIT
        echo "DEPLOYED $dest"
        exit 0
    fi
done
exit 1
