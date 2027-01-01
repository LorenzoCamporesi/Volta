export type Config = { base: string; workspace: string; team: string; model: string; feeds: string[]; minutes: number; python: string; models: string; engine: "kokoro" | "system"; voice: "im_nicola" | "if_sara" };
export type Source = { id: string; title: string; url: string; source: string; published: string; summary: string };
export type Bulletin = { text: string; sources: Source[]; failed: number };
export type Tab = { id: string; url: string; private: boolean; title?: string };
export type Media = { tab: string; title: string; artist: string; state: string; position: number; duration: number };
export const DEFAULT: Config = { base: "https://app.envai-teams.com", workspace: "", team: "", model: "", feeds: [], minutes: 20, python: "python3", models: "", engine: "kokoro", voice: "im_nicola" };
export const isMusic = (tab?: Tab) => !!tab && !tab.private && /^https:\/\/music\.youtube\.com(?:\/|$)/i.test(tab.url);
export const isHttps = (value: string) => /^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(?:[/?][^\s#]*)?$/i.test(value) && !value.includes("\\");
export const baseUrl = (value: string) => {
  const base = value.trim().replace(/\/$/, "");
  if (!/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(base)) throw Error("Enter an HTTPS origin without /api/v1.");
  return base.toLowerCase();
};
export function checkedConfig(value: Config): Config {
  const feeds = [...new Set(value.feeds.map(x => x.trim()).filter(Boolean))];
  if (feeds.length > 8 || feeds.some(x => !isHttps(x) || x.length > 2048)) throw Error("Enter at most eight HTTPS RSS/Atom URLs.");
  if (!Number.isInteger(value.minutes) || value.minutes < 5 || value.minutes > 120) throw Error("Choose an interval of 5–120 minutes.");
  if (!value.python.trim() || value.python.length > 1024 || value.models.length > 2048 || value.model.length > 200) throw Error("Invalid runtime or model configuration.");
  if (![value.workspace, value.team].every(x => !x || /^[A-Za-z0-9_-]{1,128}$/.test(x))) throw Error("Invalid workspace or team ID.");
  if (!["kokoro", "system"].includes(value.engine) || !["im_nicola", "if_sara"].includes(value.voice)) throw Error("Invalid voice configuration.");
  return { ...value, base: baseUrl(value.base), feeds, python: value.python.trim(), model: value.model.trim() };
}
export function chooseMedia(tabs: Tab[], media: Media[], target: string): Media | undefined {
  const tab = tabs.find(t => t.id === target);
  return isMusic(tab) ? media.find(m => m.tab === target) : undefined;
}
export function canResume(before: Media, after: Media | undefined): boolean {
  return !!after && before.tab === after.tab && before.title === after.title && before.artist === after.artist && after.state === "paused" && Number.isFinite(before.position) && Number.isFinite(after.position) && Math.abs(before.position - after.position) <= 3;
}
export const heardIds = (history: string[], sources: Source[]) => [...new Set([...history, ...sources.map(s => s.id)])].slice(-1500);
export function safeBulletin(value: Bulletin): Bulletin {
  if (!value || typeof value.text !== "string" || value.text.length > 1800 || !Array.isArray(value.sources) || value.sources.length > 3 || (!value.text && value.sources.length) || (value.text && !value.sources.length)) throw Error("Invalid bulletin.");
  if (value.sources.some(s => typeof s.id !== "string" || typeof s.title !== "string" || typeof s.source !== "string" || typeof s.published !== "string" || !isHttps(s.url))) throw Error("Invalid bulletin source.");
  return value;
}
