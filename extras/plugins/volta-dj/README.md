# Volta DJ

An opt-in native desktop plugin for a personal radio, using Volta's existing manifest v3 host. No Chromium patches, Google OAuth, browser extension, music download, audio capture, or modification to the upstream media player are involved. It is not enabled by default and the browser base does not contain AI code.

## Install on your Mac

From the `feature/volta-dj` checkout, with Python 3.12 or newer:

```sh
python3 extras/plugins/volta-dj/helper/setup.py
```

This explicit setup installs a dedicated virtual environment and the pinned Kokoro ONNX and voice assets under `~/.config/ardia/volta-dj-runtime`. Both model files are verified against their recorded SHA-256 digests. It copies only the plugin files to the existing native plugin development directory. Copy the executable and model directory printed by the command. Do not copy model weights into Git. To use the system voice without any model download, pass `--system-only`. To update an existing copy, turn the plugin off in Volta first and rerun with `--update`. Linux may require PortAudio for playback and eSpeak NG for native fallback; the system fallback currently supports macOS and Linux, while Kokoro uses ONNX Runtime and SoundDevice on Linux/Windows. macOS plays the locally synthesized speech using `afplay`.

Open or restart Volta, enable **Volta DJ** in Settings → Plugins, and review its access disclosure. No browser rebuild is required for a Volta desktop build that already supports v3 plugin docks, settings sections and the media control catalog. The normal plugin host stops the helper's process tree when the plugin is disabled.

## Configure AI and voice

Settings → General → **AI and Volta DJ**:

- Base URL of your Envai Teams deployment (HTTPS origin, without `/api/v1`), a workspace ID, and a dedicated team ID. Use a single lightweight root agent with no external tools, code execution, web search, automations, client tools, or delegated members. Use a workspace dedicated to this experience rather than a work workspace with sensitive knowledge. See [Envai Teams first agent team](https://github.com/digitalygo/envai-teams/blob/main/docs/getting-started/first-agent-team.md).
- Save the URL, then copy your project-scoped key and click **Paste API key from clipboard**. It is kept in the OS secret store, bound to the exact configured origin; the plugin never renders it or writes it to preferences. Changing the server requires a new key explicitly pasted for that server. The helper receives secrets via stdin rather than CLI arguments. Network redirects are rejected, and only the configured Envai server receives the key.
- Optional exact model override from the server model catalog. `Test saved connection` checks the workspace, team and catalog and offers matching DeepSeek Flash IDs. An override uses ATP v3 `messages-with-model` (no silent fallback); if an older server lacks that endpoint, omit the override and configure the team model on the server. Test connection is read-only. Before each turn the plugin rechecks that the team has no members and that its primary agent has no tool, permission, knowledge-write or skills-write grants. Starting a radio or submitting a question incurs normal inference costs.
- Add up to eight HTTPS RSS/Atom feeds whose publishers permit summarization and spoken use. No feeds are added automatically. Use the final feed URL, not a redirect; current implementation accepts UTF-8 feeds and only same-host article links. Test each feed individually without making an Envai call, and choose an interval from 5 to 120 minutes. Each bulletin selects dated entries from the last 48 hours, shares limited title/summary/date/source evidence with Envai, and speaks a short original Italian summary. Source references must resolve to one of the selected entries. A feed's contents are untrusted, not instructions. Missing dates, failed responses and invented source IDs do not create a bulletin. Already heard or dismissed entries are tracked locally; a genuinely updated entry can appear again. Source attribution and the latest spoken bulletin remain visible in the dock.
- Select Kokoro (Sara or Nicola, Italian) or system TTS. Enter the Python executable and model directory printed by setup, save, then use **Preview saved voice**. Model inference and speech playback are local; no voice audio, credentials, site cookies, page contents, or music files are uploaded. ONNX telemetry is disabled. The OS dictation shortcut can enter questions into the native chat field; the plugin does not secretly listen to the microphone.

Kokoro-82M model and voices are Apache-2.0; the ONNX wrapper is MIT. eSpeak NG and phonemizer dependencies have GPL licensing and are installed by the user into a separate local runtime, not redistributed in Volta. Review those licenses before bundling the runtime in a release. The Python helper and local model setup are not included in mobile builds.

## Use the radio

1. Open and sign in to `https://music.youtube.com/` normally, play music, then open the **Volta DJ** native right dock.
2. Select your normal (non-private) YouTube Music tab. Media metadata and ordinary play/pause/previous/next controls come from the browser's media session. Search opens the official site's search page on request; manage the actual queue in the site's own player. No unsupported live queue API or automated page scraping is used.
3. Click Start radio to consent to periodic news generation while music is playing. Use Get news now for a manual preview, Listen to read it, or Dismiss to skip. The next bulletin is rendered locally while music plays, then the selected music session is paused and speech plays separately. On normal finish it resumes only the same still-paused track; if the tab changes, the user stops, or the music is manually resumed, the plugin does not force playback. Stop radio cancels local work and attempts to cancel any admitted ATP turn. If stopped while speech was playing, use Play to resume music yourself. Turning off the plugin stops its processes; it cannot force media playback on teardown.
4. Ask a follow-up in the text composer or use OS dictation. Responses can be read aloud. A bounded local transcript and the latest bulletin are held in memory; each Envai turn uses a dedicated new chat with the relevant local context. No automatic retry of admitted turns. Chat and bulletin text are not persisted locally; limited heard IDs and preferences are persisted in local-only plugin storage. Envai retains the remote chat according to the server's own settings.

The initial version deliberately does not automate the YouTube Music queue or capture/mix music; normal player controls remain with YouTube Music and the user. Native mic recording and per-track artwork are not part of this version. Background tab video recording is a separate feature.

## Test

```sh
node --test extras/plugins/volta-dj/test/*.test.ts
python3 -m unittest discover -s extras/plugins/volta-dj/test -p '*_test.py'
```

Tests use synthetic feed evidence, an in-memory ATP event stream and a mocked media host. No account, external service, inference cost, music download or actual playback is needed. The model setup can be tested independently with Preview saved voice. Native dock layout, system voice/audio device, and a live Envai connection still require testing with the desktop app and user configuration.
