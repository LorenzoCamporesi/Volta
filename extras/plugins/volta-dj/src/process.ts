import { spawn, write, closeStdin, kill, output, exit } from "ardia/process";
import { paths } from "ardia/fs";

type Out = { id: number; stream: "stdout" | "stderr"; data: string };
type End = { id: number; code: number | null; signal: number | null };
export class LocalJob {
  private id = 0;
  private stopped = false;
  private early: (Out | End)[] = [];
  private stdout = "";
  private complete: ((value: any) => void) | null = null;
  private reject: ((reason: Error) => void) | null = null;
  private timer = 0;
  constructor() {}
  receive(value: Out | End) {
    if (this.stopped) return;
    if (!this.id) { if (this.early.length < 20) this.early.push(value); return; }
    if (value.id !== this.id) return;
    if ("stream" in value) {
      if (value.stream === "stdout") this.stdout += value.data;
      if (this.stdout.length > 512 * 1024) this.abort("Local helper response too large.");
      return;
    }
    clearTimeout(this.timer);
    this.stopped = true;
    try {
      const lines = this.stdout.trim().split("\n");
      const result = JSON.parse(lines[lines.length - 1] || "null");
      if (value.code !== 0 || !result?.ok) throw Error(typeof result?.error === "string" ? result.error : "Local DJ helper failed; check Python and TTS setup.");
      this.complete?.(result.result);
    } catch (e) { this.reject?.(e instanceof Error ? e : Error("Local DJ helper failed.")); }
  }
  async run(python: string, value: unknown): Promise<any> {
    const result = new Promise((resolve, reject) => { this.complete = resolve; this.reject = reject; });
    this.timer = setTimeout(() => this.abort("Local DJ operation timed out; no automatic retry."), 300000);
    void (async () => {
      try {
        const started = await spawn(python, [paths().pluginDir + "/helper/radio.py"], { pty: false });
        this.id = started.id;
        if (this.stopped) { await kill(this.id, "term").catch(() => {}); return; }
        for (const event of this.early.splice(0)) this.receive(event);
        if (this.stopped) return;
        await write(this.id, JSON.stringify(value));
        closeStdin(this.id);
      } catch { this.abort("Could not start the configured Python helper."); }
    })();
    return result;
  }
  abort(message = "Stopped.") {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.id) void kill(this.id, "term").catch(() => {});
    this.reject?.(Error(message));
  }
}
let job: LocalJob | null = null;
output.on((e: Out) => job?.receive(e));
exit.on((e: End) => job?.receive(e));
export async function local(python: string, value: unknown): Promise<any> {
  if (job) throw Error("A local operation is already running.");
  const run = new LocalJob();
  job = run;
  try { return await run.run(python, value); }
  finally { if (job === run) job = null; }
}
export const stopLocal = () => job?.abort();
