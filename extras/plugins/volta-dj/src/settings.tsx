import type { ViewContext } from "ardia/ui";
import { radio } from "./controller.ts";
import { Button, Field } from "./widgets.tsx";
import type { Config } from "./core.ts";

export default function AISettings(_props: {}, cx: ViewContext<{}>) {
  const [, refresh] = cx.useState(0);
  const [form, setForm] = cx.useState<Config>(() => ({ ...radio.config }));
  const [feed, setFeed] = cx.useState("");
  const [message, setMessage] = cx.useState("");
  const [working, setWorking] = cx.useState(false);
  const wired = cx.useRef(false);
  const loaded = cx.useRef(false);
  if (!wired.current) {
    wired.current = true;
    radio.subscribe(() => refresh(v => v + 1));
    void radio.init();
  }
  if (radio.ready && !loaded.current) { loaded.current = true; setForm({ ...radio.config }); }
  const change = <K extends keyof Config>(key: K, value: Config[K]) => setForm(old => ({ ...old, [key]: value }));
  const act = async (fn: () => Promise<void>, success: string) => {
    if (working) return;
    setWorking(true);
    try { await fn(); setMessage(success || radio.status); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Unable to save settings."); }
    finally { setWorking(false); }
  };
  const disabled = working || !radio.ready || radio.busy || radio.enabled;
  return <div class="flex flex-col gap-3 p-4 rounded-xl border border-border bg-surface">
    <div class="text-sm font-semibold text-foreground">AI and Volta DJ</div>
    <div class="text-xs text-muted">Envai Teams handles the text; the selected TTS engine runs on this computer. Use a dedicated team without tools or external actions. Only selected feed excerpts and messages you enter are shared with Envai.</div>
    <Field label="Envai Teams URL" value={form.base} placeholder="https://app.envai-teams.com" onChange={v => change("base", v)} />
    <div class="flex flex-row gap-2 items-center"><Button label={radio.hasKey ? "Replace API key from clipboard" : "Paste API key from clipboard"} disabled={disabled} onClick={() => act(() => radio.pasteKey(form.base), "API key stored in the system keychain.")} /><Button label="Remove key" disabled={disabled || !radio.hasKey} onClick={() => act(() => radio.removeKey(), "Key removed.")} /></div>
    <div class="text-xs text-muted">{radio.hasKey ? "Key saved for this server" : "No key saved for the active server"}. The key is never displayed or saved in preferences. Save the URL before pasting.</div>
    <div class="text-sm font-semibold text-foreground">Automatic setup</div>
    <div class="text-xs text-muted">Create or recover a dedicated tool-free Volta DJ agent, team and workspace in the project associated with the saved key. Existing unrelated resources are never modified. No inference runs during setup.</div>
    <Button label="Configure Volta DJ" primary disabled={disabled || !radio.hasKey} onClick={() => act(async () => { const configured = await radio.provision(form); if (configured) setForm(old => ({ ...old, workspace: configured.workspace, team: configured.team, model: configured.model })); }, "")} />
    <Field label="Workspace ID (automatic or manual)" value={form.workspace} onChange={v => change("workspace", v)} />
    <Field label="Team ID (automatic or manual)" value={form.team} onChange={v => change("team", v)} />
    <Field label="Model ID (optional exact override)" value={form.model} placeholder="Choose your DeepSeek Flash catalog ID" onChange={v => change("model", v)} />
    <div class="flex flex-row gap-2"><Button label="Load available models" disabled={disabled || !radio.hasKey} onClick={() => act(() => radio.loadModels(form), "")} /><Button label="Test saved connection" disabled={disabled || !radio.hasKey} onClick={() => act(() => radio.check(), "")} /></div>
    {radio.models.filter(m => /deepseek.*flash/i.test(m)).slice(0, 12).map(m => <Button key={m} label={m} onClick={() => change("model", m)} />)}
    <div class="text-sm font-semibold text-foreground">News sources</div>
    <div class="text-xs text-muted">Add RSS/Atom feeds you have permission to summarize and read aloud. No full article scraping. Maximum eight feeds.</div>
    {form.feeds.map(url => <div key={url} class="flex flex-row gap-2 items-center"><div class="flex-1 text-xs truncate">{url}</div><Button label="Test" disabled={disabled} onClick={() => act(() => radio.checkFeed(url), "")} /><Button label="Remove" onClick={() => change("feeds", form.feeds.filter(x => x !== url))} /></div>)}
    <Field label="RSS or Atom feed URL" value={feed} placeholder="https://example.org/feed.xml" onChange={setFeed} />
    <div class="flex flex-row gap-2"><Button label="Test feed" disabled={disabled || !feed.trim()} onClick={() => act(() => radio.checkFeed(feed.trim()), "")} /><Button label="Add source" disabled={!feed.trim() || form.feeds.length >= 8} onClick={() => { change("feeds", [...form.feeds, feed.trim()]); setFeed(""); }} /></div>
    <Field label="Minutes between news bulletins (5–120)" value={String(form.minutes)} onChange={v => change("minutes", Number(v))} />
    <div class="text-sm font-semibold text-foreground">Local voice</div>
    <div class="flex flex-row gap-2"><Button label="Kokoro-82M" primary={form.engine === "kokoro"} onClick={() => change("engine", "kokoro")} /><Button label="System voice" primary={form.engine === "system"} onClick={() => change("engine", "system")} /></div>
    {form.engine === "kokoro" ? <div class="flex flex-row gap-2"><Button label="Nicola" primary={form.voice === "im_nicola"} onClick={() => change("voice", "im_nicola")} /><Button label="Sara" primary={form.voice === "if_sara"} onClick={() => change("voice", "if_sara")} /></div> : null}
    <Field label="Python executable" value={form.python} onChange={v => change("python", v)} />
    {form.engine === "kokoro" ? <Field label="Model directory (kokoro-v1.0.onnx and voices-v1.0.bin)" value={form.models} onChange={v => change("models", v)} /> : null}
    <div class="flex flex-row gap-2"><Button label="Save settings" primary disabled={disabled} onClick={() => act(() => radio.save(form), "Settings saved.")} /><Button label="Preview saved voice" disabled={disabled} onClick={() => act(() => radio.listen("Buonasera! Questa è Volta, la tua radio personale. Tra poco torniamo alla musica."), "")} /></div>
    <div class="text-xs text-muted">{message || radio.status}</div>
  </div>;
}
