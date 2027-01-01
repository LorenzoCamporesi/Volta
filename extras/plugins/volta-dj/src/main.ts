import { command } from "ardia/chrome";
import { radio } from "./controller.ts";
command.on((event: { command: string }) => { if (event.command === "volta-dj.stop") radio.stop(); });
void radio.init();
