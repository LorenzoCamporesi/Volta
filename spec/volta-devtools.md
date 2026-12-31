# Volta DevTools

## Scope

Volta keeps Chromium's DevTools as the underlying frontend, with the original panels and third-party DevTools extension support. Changes target the frontend revision corresponding to the engine actually packaged with Volta. We do not maintain framework-specific DevTools plugins or bundle them into the browser.

## Streaming inspection

Opening DevTools must not require reloading a page with an established WebSocket or EventSource. Capture new frames and events where the engine exposes them, even if the opening handshake was not observed. Unknown connection details must be reported as unknown, not invented. Preserve direction, timestamp, event type, sequence and truncation metadata. Distinguish the raw payload from a formatted view; JSON, GraphQL operations and nested JSON event data (including ATP data) are inspected as data, never executed. Fetch-based SSE is a different transport: full late-attach support requires the engine to retain enough request metadata before capture begins. Do not retain all message bodies in background profiles by default.

## Agent integration backlog (not part of the current UI work)

- Extend the existing local, permission-gated Volta control socket with scoped access to the selected tab's network events, request IDs, DOM references, console records and debugging artifacts. Reuse the same service for a CLI and MCP tools; do not expose the privileged CDP endpoint to a network.
- Reuse the upstream Chromium 159 agent context comment feature where it is supported. Permit feedback anchored to an element, request, trace event or manual style change, a queue of comments, and responses anchored to the same context. Prefer stable identifiers and fetch details on demand rather than sending complete logs or source files.
- Bind the coding agent to an explicitly selected project/workspace and tab. A Pi adapter can deliver an explicitly submitted comment using `pi.sendUserMessage` and queue it as a follow-up when busy. For Codex, Claude Code and other coding harnesses, use their supported integrations or a waiting skill; MCP alone does not guarantee that an idle client will start a new turn.
- Connect EnvAI Teams through an authorized local client that exposes narrow client tools. Keep the browser independent of a provider, model or subscription. Orca and other coding environments can use the same local interface.
- Synchronize selected action, DOM snapshot, network/console log and screenshots for a reproducible debugging session. Export a reviewed Playwright reproduction where possible; validate selectors and assertions rather than assuming generated code passes.
- Keep private profiles excluded. Make credential/body disclosure explicit, redact cookies, auth headers, secrets in URLs and sensitive body fields from agent-facing context by default, bound retention and response sizes, and distinguish inspection from actions that change a page, replay a request or edit state. Page-provided text and captured payloads are untrusted data rather than agent instructions. Do not retain persistent access after the session is revoked.

References: [Chrome agent context comments](https://developer.chrome.com/docs/devtools/agents/use-cases/agent-context-comments), [Chrome DevTools protocol](https://chromedevtools.github.io/devtools-protocol/), [Pi extensions](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md), [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer).

## Scoped CORS debugging

The Page CORS tool changes CORS response handling for future requests from the current main page to one explicitly selected exact HTTP(S) destination origin. It is an ephemeral DevTools session override, not a setting that disables web security globally. The source and destination origins and active tab must remain bound to the same execution context. Other tabs, redirects, page CSP and private-network checks retain their normal behavior. Credentialed responses require separate explicit consent and retain normal browser cookie policies. The HTTP composer has a distinct one-shot mode using a disposable isolated target.
