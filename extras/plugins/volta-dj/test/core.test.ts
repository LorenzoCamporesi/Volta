import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT, checkedConfig, baseUrl, isMusic, chooseMedia, canResume, heardIds, safeBulletin } from "../src/core.ts";
const source = { id: "a", title: "Story", url: "https://example.org/a", source: "example.org", summary: "Facts", published: "2027-01-01" };
const playing = { tab: "a", title: "Track", artist: "Artist", state: "playing", position: 10, duration: 100 };
const music = { id: "a", url: "https://music.youtube.com/watch?v=example", private: false };

test("only a selected regular exact YouTube Music tab can be controlled", () => {
  assert.equal(chooseMedia([music], [playing], "a"), playing);
  for (const tab of [{ ...music, private: true }, { ...music, url: "https://music.youtube.com.evil.example/" }, { ...music, url: "https://example.org/#music.youtube.com" }]) assert.equal(chooseMedia([tab], [playing], "a"), undefined);
  assert.equal(isMusic(music), true);
  assert.equal(chooseMedia([music], [playing], "b"), undefined);
});
test("resume only the same paused session at the same position", () => {
  const paused = { ...playing, state: "paused" };
  assert.equal(canResume(playing, paused), true);
  for (const later of [undefined, playing, { ...paused, tab: "b" }, { ...paused, title: "Different" }, { ...paused, position: 20 }]) assert.equal(canResume(playing, later), false);
});
test("settings reject credential-bearing URLs, unknown engines and unsafe intervals", () => {
  assert.equal(baseUrl("https://APP.envai-teams.com/"), DEFAULT.base);
  for (const base of ["http://example.org", "https://key@example.org", "https://example.org/api/v1", "https://example.org?x=1"]) assert.throws(() => checkedConfig({ ...DEFAULT, base }));
  assert.throws(() => checkedConfig({ ...DEFAULT, feeds: ["file:///etc/passwd"] }));
  assert.throws(() => checkedConfig({ ...DEFAULT, minutes: 0 }));
  assert.equal(checkedConfig({ ...DEFAULT, feeds: [source.url, source.url] }).feeds.length, 1);
});
test("heard IDs stay unique and bounded; reject unsafe source links", () => {
  assert.deepEqual(heardIds(["old", "a"], [source]), ["old", "a"]);
  assert.equal(heardIds(Array.from({ length: 1600 }, (_, i) => `${i}`), [source]).length, 1500);
  assert.throws(() => safeBulletin({ text: "News", failed: 0, sources: [{ ...source, url: "javascript:alert(1)" }] }));
  assert.throws(() => safeBulletin({ text: "News", failed: 0, sources: [] }));
  assert.equal(safeBulletin({ text: "News", failed: 0, sources: [source] }).sources[0].id, "a");
});
