# Verification report

Tested with the DevTools revision 40da9a2f224cd64c35cc55d804891e70885339ba and the Helium revision 42bc6558925c5c9a07b01437bbdd6c7e577680b2.

- Standalone bundled frontend generation succeeded, including SDK, Network, Elements and GRIT resource checks. SDK, Network and Elements unit test targets compiled. Ten executed SDK regression tests passed (late WebSocket and EventSource, hidden target lifecycle, exact origin, credential grants, preflight and tab scope).
- The standalone Helium-compatible stock assets matched the packaged macOS Chromium 159.0.8154.58 resources byte for byte. The complete overlay was generated and applied to a disposable copy using the actual engine binary and resource pack. Four resources changed: SDK, Elements, Network metadata and Network. The verified original framework was not modified.
- DataPack tests passed including the real engine pack, with untouched entries and alias mapping preserved.
- A hosted compiled DevTools frontend connected to actual headless Chromium 158. Opening it after WebSocket and EventSource connections were established produced two new Network rows with unknown-opening metadata and no reload. Fetch-based SSE opened before attachment did not expose its response payload via CDP; this remains a limitation.
- Real local HTTP origins verified normal CORS blocking, isolated one-shot HTTP requests, the tab-scoped CORS UI, second-tab blocking, and restoration on disable. Separate protocol smoke tests verified exact port/origin isolation, credential-free default, explicit credential opt-in, no cache persistence, reset on navigation or disconnect, redirects and CSP behavior.
- Synthetic isolated-world scan verified 16 heuristic technology markers and accessibility checks with no external requests.

The hosted test is not a native Volta launch. macOS native interaction and packaging/signing remain acceptance gates before release. Windows and Linux packaging integration is not included in this draft.
