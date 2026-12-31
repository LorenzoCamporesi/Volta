#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 5 ]] || { echo "Usage: devtools/build.sh STANDALONE_CHECKOUT BASE_PAK ENGINE_BINARY OUTPUT_DIR HELIUM_CHECKOUT" >&2; exit 1; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
checkout="$(cd "$1" && pwd -P)"
base="$(node -p 'require("node:path").resolve(process.argv[1])' "$2")"
binary="$(node -p 'require("node:path").resolve(process.argv[1])' "$3")"
output="$(node -p 'require("node:path").resolve(process.argv[1])' "$4")"
helium="$(cd "$5" && pwd -P)"
pin=40da9a2f224cd64c35cc55d804891e70885339ba
[[ "$(git -C "$checkout" rev-parse --show-toplevel)" == "$checkout" ]] || { echo "Standalone checkout required" >&2; exit 1; }
[[ "$(git -C "$checkout" rev-parse HEAD)" == "$pin" ]] || { echo "Wrong DevTools revision" >&2; exit 1; }
[[ -x "$checkout/dt" && -f "$checkout/.gn" && ! -f "$checkout/../../../../chrome/BUILD.gn" && "$checkout" != */third_party/devtools-frontend/src ]] || { echo "Standalone DevTools checkout required" >&2; exit 1; }
[[ -z "$(git -C "$checkout" status --porcelain --untracked-files=normal)" ]] || { echo "Use a clean standalone checkout" >&2; exit 1; }
[[ -f "$base" && -f "$binary" && ! -e "$output" ]] || { echo "Base pack, binary and new output directory required" >&2; exit 1; }
[[ "$output" != "$checkout" && "$output" != "$checkout/"* ]] || { echo "Output must be outside checkout" >&2; exit 1; }
shopt -s nullglob
patches=("$here"/patches/*.patch)
[[ ${#patches[@]} -gt 0 ]] || { echo "No DevTools patches" >&2; exit 1; }
cd "$checkout"
target=VoltaOverlay
[[ ! -e "out/$target" ]] || { echo "Use a fresh standalone output target" >&2; exit 1; }
mkdir -p "$output"
applied=()
restore() {
  local status=$?
  trap - EXIT
  for ((i=${#applied[@]}-1;i>=0;i--)); do
    git apply --reverse "${applied[i]}" || status=1
  done
  if [[ -f "$output/helium-domsub-cache.tar.gz" ]]; then
    python3 "$helium/utils/domain_substitution.py" revert -c "$output/helium-domsub-cache.tar.gz" "$checkout" || status=1
  fi
  git restore --worktree -- . || status=1
  exit "$status"
}
trap restore EXIT
python3 "$here/prepare-helium.py" "$checkout" "$helium" "$output"
gn gen "out/$target" --args='is_debug=false devtools_bundle=true use_siso=false'
./dt build -t "$target" -b devtools_frontend_resources
cp -R "out/$target/gen" "$output/stock"
for patch in "${patches[@]}"; do
  git apply --check "$patch"
  git apply "$patch"
  applied+=("$patch")
done
./dt build -t "$target" -b devtools_frontend_resources
node "$here/repack.mjs" create "$base" "$binary" "$output/stock" "out/$target/gen" "$output/overlay.json"
