# Verification report

Tested with the DevTools revision 40da9a2f224cd64c35cc55d804891e70885339ba and the Helium revision 42bc6558925c5c9a07b01437bbdd6c7e577680b2.

- Standalone bundled frontend generation succeeded, including SDK, Network, Elements and GRIT resource checks. SDK, Network and Elements unit test targets compiled. Ten executed SDK regression tests passed (late WebSocket and EventSource, hidden target lifecycle, exact origin, credential grants, preflight and tab scope).
- The standalone Helium-compatible stock assets matched the packaged macOS Chromium 159.0.8154.58 resources byte for byte. The complete overlay was generated and applied to a disposable copy using the actual engine binary and resource pack. Four resources changed: SDK, Elements, Network metadata and Network. The verified original framework was not modified.
- DataPack tests passed including the real engine pack, with untouched entries and alias mapping preserved.
- A hosted compiled DevTools frontend connected to actual headless Chromium 158. Opening it after WebSocket and EventSource connections were established produced two new Network rows with unknown-opening metadata and no reload. Fetch-based SSE opened before attachment did not expose its response payload via CDP; this remains a limitation.
- Real local HTTP origins verified normal CORS blocking, isolated one-shot HTTP requests, the tab-scoped CORS UI, second-tab blocking, and restoration on disable. Separate protocol smoke tests verified exact port/origin isolation, credential-free default, explicit credential opt-in, no cache persistence, reset on navigation or disconnect, redirects and CSP behavior.
- Synthetic isolated-world scan verified 16 heuristic technology markers and accessibility checks with no external requests.

The hosted test is not a native Volta launch. macOS native interaction and packaging/signing remain acceptance gates before release. Windows and Linux packaging integration is not included in this draft.

## Responsive drawer regression

Reproduced the reported HTTP editor compression with the prior compiled frontend: at a 172 px drawer viewport, fields collapsed to 10 px and the form had no vertical overflow. The updated HTTP editor and Page CORS forms preserve their intrinsic row heights, wrap labels and actions, and scroll internally. Actual hosted Chromium 158 validated the edit-selected-request flow at 1440×900, 700×500, and 440×450, and the Page CORS drawer at 1000×650 and 440×450, all with 172 px drawer height: no overlapping rows, no collapsed controls or horizontal overflow, and buttons reachable by scrolling. Two additional browser unit regression tests passed on Chromium 158. No change to network security or request execution semantics.

## Quick filters

Added four browser unit tests for intersection with the native text/type filters, exact hostname matching, status classes and in-progress streams, duration bucket boundaries and unknown timing, and request updates/reset. All four passed together with the two drawer layout tests in the browser test runner on headless Chromium 158 (6/6). Actual compiled hosted DevTools was also exercised against synthetic requests across 127.0.0.1 and localhost: combined POST + exact hostname + 2xx + 500–999 ms returned only the synthetic slow POST; 4xx/5xx returned only the expected requests, hostname filtering selected only localhost, and in-progress showed only the two already-open SSE/WebSocket connections. Clearing selectors restored the complete list. No source changes affect request execution.


## Versioned artifact

The exact tested Apple Silicon overlay is checked in with its SHA256. The builder
automatically selects it for a cloned arm64 framework unless an explicit
artifact and checksum are provided. Verification of digest, patch provenance
and decoded replacement bytes runs before compilation; the existing engine,
base pack and output checks still run before signing. Six packer tests passed
with the actual engine binary and resource pack, including application of the
committed artifact, detection of corrupted/stale artifacts and verification
that all other resources and aliases remain unchanged. The source engine was
not modified. Native macOS build and launch still require testing on a Mac.
The actual builder entry point was also exercised with a platform stub: default selection, paired overrides, linked/mock/Intel/framework-only exclusions, missing artifacts, and hash mismatches.


## Per-connection stream export

The standalone frontend and Network unit target compiled. All ten
ResourceWebSocketFrameView browser unit cases passed, including three new cases:
exact raw WebSocket payloads/direction/opcode/mask/error, SSE event IDs,
names and multiline data with late-attachment metadata, and empty capture
isolation. A hosted compiled frontend connected to real headless Chromium 158
downloaded and parsed actual JSON files from the EventStream and Messages
toolbar buttons. Two late-attached synthetic connections produced independent
exports, including a binary WebSocket frame, incoming/outgoing text and
multiline SSE. Direction filtering and clearing the displayed rows did not
discard retained captured events from the export; subsequent events were
included on the next export. WSS uses the same WebSocket frame path, tested
with a WSS URL in the unit case; TLS transport was not part of the hosted test.
The overlay was regenerated against the actual pinned macOS engine and all six
packer tests and selection checks passed. Native macOS save dialog not tested.
