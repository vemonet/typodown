#!/usr/bin/env bash
# Build @muyajs/core from the MarkText sources into .tmp/muya, the folder the
# library depends on. Run it once after cloning this repository, before `vp i`,
# and again when the commit below changes (`vp run muya:build`).
#
# Typodown needs fixes that are not in a Muya release yet, and npm cannot
# install a package from a subfolder of a git repository.
#
# Usage: scripts/setup-muya.sh [ref]
# Builds the commit below, or the given ref (`HEAD`: the checkout as it is).
set -euo pipefail

# MarkText `develop`
commit=b35418715b83cc1f83b66014a1d12c52886966fb

root=$(cd "$(dirname "$0")/.." && pwd)
src="$root/.tmp/marktext"
out="$root/.tmp/muya"
ref="${1:-$commit}"

# Get the sources, and move them to the wanted commit when they are not on it.
mkdir -p "$root/.tmp"
[ -d "$src/.git" ] || git clone --filter=blob:none https://github.com/marktext/marktext.git "$src"
cd "$src"
git cat-file -e "$ref^{commit}" 2>/dev/null || git fetch origin
[ "$(git rev-parse HEAD)" = "$(git rev-parse "$ref^{commit}")" ] || git checkout "$ref"

# Build Muya alone, not the desktop app around it. MarkText uses pnpm, which
# `vp` runs from the `packageManager` of its package.json.
vp install --filter @muyajs/core --frozen-lockfile --ignore-scripts
cd packages/muya
vp run build

# Packing applies the package's `publishConfig`, which points its entry points
# at the build. Unpack that over the previous build, keeping the dependencies
# `vp i` installed in it.
rm -f muyajs-core-*.tgz
vp pm pack
mkdir -p "$out"
rm -rf "$out/lib"
tar -xzf muyajs-core-*.tgz -C "$out" --strip-components=1
rm muyajs-core-*.tgz

# Fix the manifest of the build:
# - npm installs the devDependencies of a linked folder: drop Muya's build tools
# - `types` comes last in its exports, where a bundler of declarations takes
#   the JavaScript entry before reaching it: put it first
cd "$out"
node -e '
const fs = require("fs");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
delete pkg.devDependencies;
delete pkg.scripts;
for (const [key, entry] of Object.entries(pkg.exports))
  if (entry.types) pkg.exports[key] = { types: entry.types, ...entry };
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
'

echo "Muya $(git -C "$src" rev-parse --short=8 HEAD) built in .tmp/muya · run \`vp i\` to install it"
