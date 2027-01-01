import type { ViewContext } from "ardia/ui";
import { TextInput } from "ardia/widgets";
import { radio } from "./controller.ts";
import { Button } from "./widgets.tsx";

export default function DJ(_props: {}, cx: ViewContext<{}>) {
  const [, refresh] = cx.useState(0);
  const [question, setQuestion] = cx.useState("");
  const [search, setSearch] = cx.useState("");
  const wired = cx.useRef(false);
  if (!wired.current) { wired.current = true; radio.subscribe(() => refresh(v => v + 1)); void radio.init(); }
  const tabs = radio.musicTabs();
  const media = radio.media;
  const bulletin = radio.bulletin ?? radio.lastBulletin;
  return <div class="flex flex-col size-full bg-background text-foreground">
    <div class="flex flex-row items-center justify-between p-3 border-b border-border"><div class="flex flex-col gap-1"><div class="text-sm font-semibold">Volta DJ</div><div class="text-xs text-muted">Personal radio</div></div><Button label={radio.enabled ? "Stop radio" : "Start radio"} primary={!radio.enabled} disabled={!radio.enabled && radio.busy} onClick={() => radio.enabled ? radio.stop() : radio.start()} /></div>
    <div class="flex flex-col flex-1 min-h-0 overflow-y-scroll p-3 gap-3">
      <div class="flex flex-col gap-2 bg-surface p-3 rounded-xl border border-border">
        <div class="text-xs font-semibold text-muted">YOUTUBE MUSIC</div>
        {tabs.length ? tabs.map(tab => <Button key={tab.id} label={(tab.id === radio.target ? "Selected: " : "Select: ") + (tab.title || "YouTube Music")} primary={tab.id === radio.target} disabled={radio.enabled || radio.busy} onClick={() => radio.select(tab.id)} />) : <Button label="Open YouTube Music" onClick={() => radio.openSource("https://music.youtube.com/")} />}
        <div class="text-sm font-semibold truncate">{media?.title || "Nothing playing"}</div><div class="text-xs text-muted truncate">{media?.artist || "Choose a regular music tab"}</div>
        {media && media.duration > 0 ? <div class="text-xs text-muted">{Math.floor(media.position)} / {Math.floor(media.duration)} s</div> : null}
        <div class="flex flex-row gap-2"><Button label="Previous" disabled={!media} onClick={() => radio.control("previous")} /><Button label={media?.state === "playing" ? "Pause" : "Play"} disabled={!media} onClick={() => radio.control(media?.state === "playing" ? "pause" : "play")} /><Button label="Next" disabled={!media} onClick={() => radio.control("next")} /></div>
        <TextInput value={search} placeholder="Search YouTube Music…" onChange={setSearch} onSubmit={v => { void radio.search(v); setSearch(""); }} />
        <Button label="Search in YouTube Music" disabled={!search.trim()} onClick={() => { void radio.search(search); setSearch(""); }} />
      </div>
      <div class="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3">
        <div class="text-xs font-semibold text-muted">NEWS RADIO</div>
        <div class="text-xs text-muted">{radio.status}</div>
        <div class="flex flex-row gap-2"><Button label="Get news now" primary disabled={radio.busy || !!radio.bulletin} onClick={() => radio.news()} /><Button label="Stop" disabled={!radio.busy} onClick={() => radio.stop()} /></div>
        {bulletin ? <div class="flex flex-col gap-2"><div class="text-sm text-foreground">{bulletin.text}</div>{bulletin.sources.map(s => <div key={s.id} class="flex flex-col gap-1"><div class="text-xs text-muted">{s.source} · {s.published.slice(0, 10)}</div><Button label={s.title} onClick={() => radio.openSource(s.url)} /></div>)}<div class="flex flex-row gap-2"><Button label="Listen" disabled={radio.busy} onClick={() => radio.bulletin ? radio.listen() : radio.listen(bulletin.text)} /><Button label="Dismiss" disabled={radio.busy || !radio.bulletin} onClick={() => radio.dismiss()} /></div></div> : <div class="text-xs text-muted">Fresh stories from your selected feeds will appear here. No music is recorded or sent to the AI.</div>}
      </div>
      <div class="text-xs font-semibold text-muted">ASSISTANT</div>
      {radio.messages.map((m, i) => <div key={i} class={m.role === "user" ? "bg-surface-hover rounded-xl p-3" : "flex flex-col gap-2 p-2"}><div class="text-xs text-muted">{m.role === "user" ? "You" : "Volta"}</div><div class="text-sm text-foreground">{m.text}</div>{m.role === "assistant" ? <Button label="Listen" disabled={radio.busy} onClick={() => radio.listen(m.text)} /> : null}</div>)}
    </div>
    <div class="flex flex-col gap-2 p-3 border-t border-border"><TextInput value={question} placeholder="Ask about a story or request music ideas…" onChange={setQuestion} onSubmit={v => { if (!radio.busy && v.trim()) { void radio.chat(v); setQuestion(""); } }} /><div class="flex flex-row gap-2 items-center"><Button primary label="Send" disabled={radio.busy || !question.trim()} onClick={() => { void radio.chat(question); setQuestion(""); }} /><div class="text-xs text-muted">OS dictation works in the text field.</div></div></div>
  </div>;
}
