#!/usr/bin/env bash
# Exercise the real macOS builder's overlay-selection entry point on Linux.
# Stop at its first sourced platform helper, before any engine/download/build.
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/scripts/lib"
cp "$repo/scripts/build-gpui-macos.sh" "$tmp/scripts/"
cp -R "$repo/devtools" "$tmp/devtools"
cat > "$tmp/bin/uname" <<'STUB'
#!/usr/bin/env bash
printf 'Darwin\n'
STUB
chmod +x "$tmp/bin/uname"
cat > "$tmp/scripts/lib/releases.sh" <<'STUB'
printf 'selected=%s\n' "$overlay"
exit 0
STUB
export PATH="$tmp/bin:$PATH"
unset VOLTA_DEVTOOLS_OVERLAY VOLTA_DEVTOOLS_OVERLAY_SHA256 ARDIA_ARCH
build() { bash "$tmp/scripts/build-gpui-macos.sh" "$@"; }
expected="$(cat "$tmp/devtools/overlays/macos-arm64.sha256")"
[[ "$(build --arch arm64)" == *"selected=$tmp/devtools/overlays/macos-arm64.json" ]]
cp "$tmp/devtools/overlays/macos-arm64.json" "$tmp/custom.json"
[[ "$(VOLTA_DEVTOOLS_OVERLAY="$tmp/custom.json" VOLTA_DEVTOOLS_OVERLAY_SHA256="$expected" build --arch arm64)" == *"selected=$tmp/custom.json" ]]
for flag in --print-framework --link-framework --no-framework --arch=x86_64; do
  [[ "$(build "$flag")" == "selected=" ]]
done
if VOLTA_DEVTOOLS_OVERLAY="$tmp/custom.json" build --arch arm64; then exit 1; fi
if VOLTA_DEVTOOLS_OVERLAY_SHA256="$expected" build --arch arm64; then exit 1; fi
printf ' ' >> "$tmp/devtools/overlays/macos-arm64.json"
if build --arch arm64; then exit 1; fi
rm "$tmp/devtools/overlays/macos-arm64.json"
if build --arch arm64; then exit 1; fi
printf 'Overlay selection and fail-closed checks passed.\n'
