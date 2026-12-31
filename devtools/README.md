# Volta DevTools frontend overlay

The source patches in `patches/` apply to Chromium DevTools frontend
`40da9a2f224cd64c35cc55d804891e70885339ba`, the revision pinned by Chromium
159.0.8154.58. They are not Chromium C++ changes. This macOS arm64
packaging path uses the genuine Chromium resource pack and does not change the
engine cache, binary, security settings, or DevTools runtime origin.

## Build the standalone frontend

Use [Chromium's standalone checkout instructions](https://chromium.googlesource.com/devtools/devtools-frontend/+/40da9a2f224cd64c35cc55d804891e70885339ba/docs/get_the_code.md).
Install depot_tools and fetch a **separate disposable** standalone DevTools
checkout, not the existing Chromium engine checkout.

```bash
mkdir -p ~/volta-devtools-build
cd ~/volta-devtools-build
fetch devtools-frontend
cd devtools-frontend
git checkout --detach 40da9a2f224cd64c35cc55d804891e70885339ba
gclient sync
git clone https://github.com/imputnet/helium-chromium.git ../helium-chromium
git -C ../helium-chromium checkout --detach 42bc6558925c5c9a07b01437bbdd6c7e577680b2
```

The `gclient sync` command is scoped to the new standalone checkout. Do not run it in an
existing Chromium tree. Node.js is required on the machine invoking Volta's
overlay tool.

From the Volta repository, resolve the exact engine without modifying it:

```bash
framework="$(bash scripts/build-gpui-macos.sh --strict-engine --print-framework)"
version="$framework/Versions/159.0.8154.58"
bash devtools/build.sh ~/volta-devtools-build/devtools-frontend \
  "$version/Resources/resources.pak" "$version/Chromium Framework" \
  "$PWD/target/volta-devtools-overlay" \
  ~/volta-devtools-build/helium-chromium
```

The script first applies the pinned Helium frontend patches and domain substitution used by the engine (including its removal of external DevTools data fetches). Then it generates a bundled standalone frontend using GN and `./dt build`, snapshots the stock generated output, applies the checked-in Volta patches, builds the modified frontend and restores the clean source checkout on exit. Its output directory and standalone build target must be new. Use only a disposable checkout, with no simultaneous edits. No Chromium C++ compilation is performed. A plain upstream DevTools build is not sufficient because the packaged engine contains the Helium patches and substitution.

The resource path list must be unchanged. For each changed generated asset the
tool locates the unique original packed payload with byte-for-byte identical
decoded contents, not a guessed ID offset, and rejects aliases. It preserves
all unrelated packed payloads and the ID/alias mapping and uses the same
compression type as the original. If the stock standalone outputs do not match
the actual engine, the build fails closed. In that case the matching Chromium
resource generation target and its generated GRIT resource map are needed;
never substitute a different engine or guessed ID. Changes adding or removing
resource paths also need the matching Chromium resource map generation and
embedding, not this overlay.

## Package the app

If the branch's engine key does not have a published build, do not use the
nearest-engine fallback with an overlay. For local Apple Silicon preview only,
the matching published Chromium 159.0.8154.58 framework used to validate this
patch set is `engine-3eb653102f0b` from `ardia-browser/ardia`. Download the
`ArdiaCore-3eb653102f0b.tar.xz` release asset, verify its SHA256
`3a6d2fbe0e74a17d87c18577ab090dccc12939dea777ab1eb21bd8c784cf99f0`, and extract
it with `tar -xJf` into a fresh directory. Set `ARDIACORE_FRAMEWORK` to the
extracted `Chromium Framework.framework` and leave `VOLTA_LOCAL_ENGINE` unset
(or zero). The overlay still verifies the exact engine binary and resource pack.
This explicit framework is for local testing, not proof of a release engine
matching the HEAD's key.

For normal Apple Silicon packaging, the reviewed overlay is already committed
in `devtools/overlays/macos-arm64.json`, with its expected digest in
`devtools/overlays/macos-arm64.sha256`. No manual artifact download or overlay
environment variables are needed:

```bash
unset VOLTA_DEVTOOLS_OVERLAY VOLTA_DEVTOOLS_OVERLAY_SHA256
bash scripts/build-orlo-macos.sh
```

This still requires an exact compatible engine (see the explicit local framework
instructions above if the current HEAD's engine is not published). The builder
verifies the checked-in artifact and its source patch hashes before compiling
the app. To regenerate it after changing a patch or engine, run the standalone
build above, review and test the new output, replace both checked-in files, and
commit them with the relevant source changes:

```bash
cp target/volta-devtools-overlay/overlay.json devtools/overlays/macos-arm64.json
shasum -a 256 devtools/overlays/macos-arm64.json | awk '{print $1}' > devtools/overlays/macos-arm64.sha256
node --test devtools/repack.test.mjs
```

For separate local experiments only, setting both `VOLTA_DEVTOOLS_OVERLAY` and
`VOLTA_DEVTOOLS_OVERLAY_SHA256` still overrides the committed artifact. A single
variable, missing artifact, stale patch set or mismatched hash fails closed.

The macOS builder validates the pinned revision, engine binary SHA256, exact
base pack SHA256, source patch set SHA256, per-resource original and replacement
SHA256, and expected output SHA256 before modifying only its cloned framework.
The overlay requires the paired artifact SHA256, cannot be used with a linked
or absent framework, rejects the nearest-engine fallback, and is applied before
normal signing. The explicit artifact hash provides integrity, not a signature;
do not use artifacts from third parties or unreviewed sources. Framework-only resolution and linked/mock packages do not auto-select the
overlay. Intel macOS builds retain the stock frontend until an exact verified
Intel overlay is available.

Windows and Linux packagers are not wired up yet. Test macOS launch and DevTools interaction before shipping an overlay; passing offline packer and hosted frontend tests is not equivalent to runtime verification in Volta. The existing profile safety gate still applies.

## Feature scope

Network adds visible, combinable quick filters: method, exact observed hostname,
HTTP response class (1xx–5xx), failed/blocked/cancelled, in-progress (including
open SSE/WebSocket), pending without status, and completed request duration
(<100 ms, 100–499 ms, 500–999 ms, 1–<5 s, ≥5 s). The native text/type/time-range
filters remain available; the quick selectors intersect with those filters.
Grouping by frame, domain, and method is independent of filtering. The HTTP
composer and Page CORS drawers keep controls at readable intrinsic heights and
scroll their own contents in short or narrow layouts.

Network captures new WebSocket and EventSource frames even if the opening handshake happened before DevTools attached, with unknown connection metadata labeled as such. Chromium does not expose the body of an already-running Fetch SSE request until that request is tracked by Network; the late-attachment fallback does not fabricate it. Existing Fetch SSE capture remains available for requests observed from their start.

The download button in Network → EventStream (SSE) and Network → Messages
(WebSocket, including WSS) exports a JSON snapshot of the selected connection's
retained events in capture order, independent of filters or cleared rows. SSE
includes event name, ID, exact raw data and timestamp; WebSocket includes
direction, opcode, mask, raw text/base64 payload or error and timestamp. The
file records whether attachment was late, and the URL is null if unknown;
timestamps use the DevTools pseudo-wall-time clock. No missed pre-attachment
events are invented. The export is initiated explicitly, uses the native
DevTools save flow, and does not send anything to a server. Raw event data may
contain secrets; the button tooltip warns about this.

The HTTP composer and cookie editor keep the native browser protections enabled by default. Page CORS is a separate, explicit DevTools override for one inspected tab, main-frame origin and exact destination origin (scheme, hostname and port). It affects future page requests, not completed requests. The toolbar indicates when it is on; it ends on navigation, target change, closing its drawer, other interception or DevTools disconnect. Credentialed responses require separate opt-in (normal browser cookie policies remain in force); redirects, other origins and tabs, page CSP and private-network checks are not relaxed. An isolated one-shot HTTP composer request is also available without automatic cookies. Technologies uses local heuristics rather than remote detection or a framework-specific plugin. Accessibility provides preliminary checks, with native accessibility tree and Lighthouse tools available.

## Checks

```bash
node --test devtools/repack.test.mjs
VOLTA_TEST_ENGINE_PACK="/path/to/exact/resources.pak" \
VOLTA_TEST_ENGINE_BINARY="/path/to/exact/Chromium Framework" \
node --test devtools/repack.test.mjs
```

The default tests verify the committed artifact against its digest, patch set
and decoded resource hashes. With the optional real engine paths, tests also
verify a roundtrip and application of the complete committed overlay, preserving
every unrelated resource and alias. They do not build the frontend.
