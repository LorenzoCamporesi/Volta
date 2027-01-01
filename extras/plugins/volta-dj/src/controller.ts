import { list, open } from "ardia/tabs";
import { call } from "ardia/browser";
import { get, set } from "ardia/storage";
import { get as secretGet, set as secretSet, remove as secretRemove } from "ardia/secrets";
import { readText } from "ardia/clipboard";
import { paths, remove } from "ardia/fs";
import { local, stopLocal } from "./process.ts";
import { DEFAULT, checkedConfig, baseUrl, isMusic, isHttps, chooseMedia, canResume, heardIds, safeBulletin } from "./core.ts";
import type { Config, Bulletin, Media, Tab } from "./core.ts";

export class Radio {
  config = { ...DEFAULT };
  enabled = false;
  ready = false;
  busy = false;
  status = "Configure Envai Teams and your news sources in Settings.";
  target = "";
  media: Media | undefined;
  bulletin: Bulletin | null = null;
  lastBulletin: Bulletin | null = null;
  messages: { role: string; text: string }[] = [];
  models: string[] = [];
  hasKey = false;
  private heard: string[] = [];
  private next = 0;
  private version = 0;
  private listeners: (() => void)[] = [];
  private lastPause: Media | null = null;
  private started = false;
  private talking = false;
  private counter = 0;
  private loading = false;
  subscribe(listener: () => void) { this.listeners.push(listener); if (this.listeners.length > 64) this.listeners.shift(); }
  changed() { this.listeners.forEach(listener => listener()); }
  musicTabs(): Tab[] { return (list() as Tab[]).filter(isMusic); }
  async init() {
    if (this.started) return;
    this.started = true;
    try {
      const stored = await get("settings");
      if (stored && typeof stored === "object") this.config = checkedConfig({ ...DEFAULT, ...stored } as Config);
      const ids = await get("heard");
      if (Array.isArray(ids)) this.heard = ids.filter(x => typeof x === "string").slice(-1500);
      this.hasKey = !!await this.key().catch(() => null);
      this.ready = true;
      if (this.hasKey) this.status = "Ready. Select your music tab and start the radio.";
    } catch { this.status = "Could not load DJ configuration."; }
    this.changed();
    setInterval(() => { void this.tick(); }, 5000);
  }
  private async key(): Promise<string> {
    const raw = await secretGet("envai-key");
    const stored = raw ? JSON.parse(raw) : null;
    if (!stored || stored.base !== this.config.base || typeof stored.key !== "string") throw Error("Paste an API key for the configured Envai server.");
    return stored.key;
  }
  async save(value: Config) {
    if (this.busy || this.enabled) throw Error("Stop the radio and current operation before editing settings.");
    const validated = checkedConfig(value);
    await set("settings", validated);
    this.config = validated;
    this.hasKey = !!await this.key().catch(() => null);
    this.models = [];
    this.bulletin = null;
    this.lastBulletin = null;
    this.messages = [];
    this.status = "Settings saved.";
    this.changed();
  }
  async pasteKey(base: string) {
    if (this.busy || this.enabled) throw Error("Stop the radio first.");
    if (baseUrl(base) !== this.config.base) throw Error("Save the Envai URL before pasting the key.");
    const key = (await readText())?.trim();
    if (!key || !/^envai_sk_\S{1,8192}$/.test(key)) throw Error("Copy a project API key to the clipboard first.");
    await secretSet("envai-key", JSON.stringify({ base: this.config.base, key }));
    this.hasKey = true;
    this.changed();
  }
  async removeKey() {
    if (this.busy || this.enabled) throw Error("Stop the radio first.");
    await secretRemove("envai-key");
    this.hasKey = false;
    this.changed();
  }
  async checkFeed(url: string) {
    if (!isHttps(url)) throw Error("Enter a valid HTTPS RSS or Atom URL.");
    await this.operation(async token => {
      this.status = "Checking RSS/Atom feed…"; this.changed();
      const result = await local(this.config.python, { action: "feed-check", url });
      if (!this.live(token)) return;
      this.status = `Feed valid: ${result.fresh} recent eligible stories.`;
    });
  }
  async loadModels(value: Config) {
    const selected = checkedConfig(value);
    if (selected.base !== this.config.base) throw Error("Save the Envai URL before loading the model catalog.");
    await this.operation(async token => {
      const key = await this.key();
      if (!this.live(token)) return;
      const result = await local(selected.python, { action: "models", config: selected, key });
      if (!this.live(token)) return;
      this.models = Array.isArray(result.models) ? result.models.filter((x: unknown) => typeof x === "string") : [];
      this.status = `Connected. ${this.models.length} models available.`;
    });
  }
  async provision(value: Config) {
    if (this.busy || this.enabled) throw Error("Stop the radio and current operation before configuring Envai.");
    const selected = checkedConfig(value);
    if (selected.base !== this.config.base) throw Error("Save the Envai URL and paste its project API key first.");
    let saved: Config | undefined;
    await this.operation(async token => {
      this.status = "Creating or recovering the dedicated Envai team and workspace…";
      this.changed();
      const key = await this.key();
      if (!this.live(token)) return;
      const result = await local(selected.python, { action: "provision", config: selected, key });
      if (!this.live(token)) return;
      if (typeof result.workspace !== "string" || !/^wsp_[A-Za-z0-9_-]+$/.test(result.workspace) || typeof result.team !== "string" || !/^team_[A-Za-z0-9_-]+$/.test(result.team) || typeof result.model !== "string" || !result.model.trim()) throw Error("Invalid provisioning result from Envai.");
      const configured = checkedConfig({ ...selected, workspace: result.workspace, team: result.team, model: result.model });
      await set("settings", configured);
      if (!this.live(token)) return;
      this.config = configured;
      this.bulletin = null;
      this.lastBulletin = null;
      this.messages = [];
      this.status = `Volta DJ configured with ${configured.model}.`;
      saved = configured;
    });
    return saved;
  }
  async check() {
    await this.operation(async token => {
      const key = await this.key();
      if (!this.live(token)) return;
      const result = await local(this.config.python, { action: "check", config: this.config, key });
      if (!this.live(token)) return;
      this.models = Array.isArray(result.models) ? result.models.filter((x: unknown) => typeof x === "string") : [];
      this.status = `Connected. ${this.models.length} models available.`;
    });
  }
  private async snapshot(): Promise<Media | undefined> {
    const tabs = this.musicTabs();
    if (!this.target) return undefined;
    const rows = await call("media.list", {}) as Media[];
    return chooseMedia(tabs, Array.isArray(rows) ? rows : [], this.target);
  }
  select(id: string) {
    if (this.enabled || this.busy) return;
    if (!this.musicTabs().some(t => t.id === id)) return;
    this.target = id;
    this.changed();
    void this.tick();
  }
  async control(action: "play" | "pause" | "next" | "previous") {
    if (!this.musicTabs().some(t => t.id === this.target)) return;
    if (this.talking) this.stop();
    if (this.lastPause) this.lastPause = null;
    await call("media.control", { tab: this.target, action });
    await this.tick();
  }
  start() {
    if (this.busy || this.enabled) return;
    if (!this.ready || !this.hasKey || !this.config.feeds.length || !this.config.team || !this.config.workspace || !this.musicTabs().some(t => t.id === this.target)) {
      this.status = "Select a regular YouTube Music tab, configure Envai and add at least one licensed RSS feed.";
      this.changed(); return;
    }
    this.enabled = true;
    this.next = Date.now();
    this.changed();
    void this.tick();
  }
  stop() {
    this.enabled = false;
    this.version += 1;
    stopLocal();
    this.lastPause = null;
    this.status = "Stopped. Use Play to resume music if it was paused for a bulletin.";
    this.changed();
  }
  async tick() {
    if (this.loading) return;
    this.loading = true;
    try {
      if (this.target && !this.musicTabs().some(t => t.id === this.target)) { this.stop(); this.target = ""; }
      this.media = await this.snapshot();
      if (this.talking && this.lastPause && this.media?.state === "playing") this.stop();
      this.changed();
      if (this.enabled && !this.busy && this.media?.state === "playing" && Date.now() >= this.next) {
        this.next = Date.now() + this.config.minutes * 60000;
        void this.news(true);
      }
    } catch { if (this.enabled) this.stop(); }
    finally { this.loading = false; }
  }
  private async operation(fn: (token: number) => Promise<void>) {
    if (this.busy || !this.ready) return;
    const token = ++this.version;
    this.busy = true;
    this.changed();
    try { await fn(token); }
    catch (error) { if (token === this.version) { this.status = error instanceof Error ? error.message : "DJ operation failed."; this.enabled = false; } }
    finally { this.busy = false; this.changed(); }
  }
  private live(token: number) { return token === this.version; }
  async news(automatic = false) {
    await this.operation(async token => {
      if (this.bulletin?.text) { this.status = "Listen to or dismiss the current bulletin before generating another."; return; }
      this.status = "Preparing a fresh news bulletin…"; this.changed();
      const key = await this.key();
      if (!this.live(token)) return;
      const body = safeBulletin(await local(this.config.python, { action: "bulletin", config: this.config, key, heard: this.heard }));
      if (!this.live(token)) return;
      this.bulletin = body.text ? body : null;
      this.status = body.text ? "Bulletin ready." : body.failed ? "No fresh stories; some feeds were unavailable." : "No new stories since the last bulletin.";
      this.changed();
      if (body.text && automatic && this.enabled) await this.speak(body.text, token, body);
    });
  }
  async chat(question: string) {
    const prompt = question.trim().slice(0, 1200);
    if (!prompt) return;
    await this.operation(async token => {
      this.messages = [...this.messages, { role: "user", text: prompt }].slice(-12);
      this.status = "Envai is answering…"; this.changed();
      const key = await this.key();
      if (!this.live(token)) return;
      const result = await local(this.config.python, { action: "chat", config: this.config, key, conversation: { messages: this.messages, news: (this.bulletin ?? this.lastBulletin)?.sources.map(({ id, title, source, summary, published }) => ({ id, title, source, summary, published })) ?? [] } });
      if (!this.live(token)) return;
      if (typeof result.text !== "string" || !result.text.trim()) throw Error("No answer from Envai.");
      this.messages = [...this.messages, { role: "assistant", text: result.text.slice(0, 5000) }].slice(-12);
      this.status = "Answer ready.";
    });
  }
  async listen(message?: string) {
    await this.operation(async token => {
      const speech = message ?? this.bulletin?.text;
      if (!speech) return;
      await this.speak(speech, token, message ? null : this.bulletin);
    });
  }
  async dismiss() {
    if (this.busy || !this.bulletin) return;
    this.lastBulletin = this.bulletin;
    this.heard = heardIds(this.heard, this.bulletin.sources);
    await set("heard", this.heard);
    this.bulletin = null;
    this.changed();
  }
  private async speak(text: string, token: number, bulletin: Bulletin | null) {
    const path = `${paths().storageDir}/radio-${Date.now()}-${++this.counter}.wav`;
    this.status = "Synthesizing speech locally…"; this.changed();
    try {
      await local(this.config.python, { action: "render", config: this.config, text, path });
      if (!this.live(token)) return;
      const before = await this.snapshot();
      if (!this.live(token)) return;
      if (before?.state === "playing") {
        await call("media.control", { tab: before.tab, action: "pause" });
        this.lastPause = before;
        let paused = await this.snapshot();
        for (let attempt = 0; attempt < 8 && paused?.state === "playing" && this.live(token); attempt++) {
          await new Promise(resolve => setTimeout(resolve, 250));
          paused = await this.snapshot();
        }
        if (!canResume(before, paused)) throw Error("Could not pause the selected music session safely. No speech was played.");
      }
      if (!this.live(token)) return;
      this.talking = true;
      this.status = "On air"; this.changed();
      await local(this.config.python, { action: "play", path });
      if (!this.live(token)) return;
      if (bulletin) {
        this.lastBulletin = bulletin;
        this.heard = heardIds(this.heard, bulletin.sources);
        await set("heard", this.heard);
        this.bulletin = null;
      }
      this.status = "Ready for the next bulletin.";
    } finally {
      this.talking = false;
      const paused = this.lastPause;
      this.lastPause = null;
      if (paused && this.live(token)) {
        try { if (canResume(paused, await this.snapshot())) await call("media.control", { tab: paused.tab, action: "play" }); } catch {}
      }
      await remove(path, {}).catch(() => {});
    }
  }
  async openSource(url: string) { if (isHttps(url)) await open(url); }
  async search(query: string) { if (query.trim()) await open("https://music.youtube.com/search?q=" + encodeURIComponent(query.trim().slice(0, 500))); }
}
export const radio = new Radio();
