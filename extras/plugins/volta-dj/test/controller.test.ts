import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { DEFAULT } from "../src/core.ts";
const h: any = { store: {}, key: null, clipboard: "envai_sk_synthetic", tabs: [], media: [], calls: [], inputs: [], children: new Map(), id: 0, out: [], end: [], hold: "" };
(globalThis as any).voltaDJHost = h;
const modules: Record<string, string> = {
  "ardia/tabs": `export const list=()=>h.tabs; export async function open(url){h.calls.push(['open',url]);return 'new'}`,
  "ardia/browser": `export async function call(method,args){h.calls.push([method,args]); if(method==='media.list')return h.media.map(m=>({...m}));if(args.action==='pause'||args.action==='play')h.media=h.media.map(m=>m.tab===args.tab?{...m,state:args.action==='pause'?'paused':'playing'}:m);return {ok:true}}`,
  "ardia/storage": `export async function get(k){return h.store[k]??null} export async function set(k,v){h.store[k]=v}`,
  "ardia/secrets": `export async function get(){return h.key} export async function set(k,v){h.key=v} export async function remove(){h.key=null}`,
  "ardia/clipboard": `export async function readText(){return h.clipboard}`,
  "ardia/fs": `export function paths(){return {pluginDir:'/plugin',storageDir:'/storage'}} export async function remove(){}`,
  "ardia/process": `export const output={on:f=>h.out.push(f)},exit={on:f=>h.end.push(f)}; export async function spawn(){return {id:++h.id,pid:h.id}};export async function write(id,value){h.children.set(id,JSON.parse(value));h.inputs.push(JSON.parse(value));if(h.children.get(id).action===h.hold)h.onHold?.()};export function closeStdin(id){const input=h.children.get(id);if(input.action===h.hold)return true;queueMicrotask(()=>{const result=input.action==='bulletin'?{text:'A news bulletin.',sources:[{id:'one',title:'News',url:'https://example.org/news',source:'example.org',published:'2027-01-01',summary:'A source'}],failed:0}:input.action==='chat'?{text:'Response'}:input.action==='check'||input.action==='models'?{models:['deepseek/flash']}:input.action==='provision'?{workspace:'wsp_configured',team:'team_configured',model:'deepseek/flash'}:input.action==='feed-check'?{fresh:3}:{};h.out.forEach(f=>f({id,stream:'stdout',data:JSON.stringify({ok:true,result})}));h.end.forEach(f=>f({id,code:0,signal:null}))});return true};export async function kill(id){h.calls.push(['kill',id]);h.end.forEach(f=>f({id,code:null,signal:15}))}`,
};
registerHooks({resolve(specifier, context, next) {const mock=modules[specifier];return mock ? {url:"data:text/javascript,"+encodeURIComponent("const h=globalThis.voltaDJHost;"+mock),shortCircuit:true}:next(specifier,context);}});
const { Radio } = await import("../src/controller.ts");
const originalInterval = globalThis.setInterval;
globalThis.setInterval = ((fn: (...args: any[])=>void, ms: number) => originalInterval(fn,ms).unref()) as typeof setInterval;
const music = { id: "music", url: "https://music.youtube.com/watch?v=example", title: "Music", private: false };
const session = { tab: "music", title: "Track", artist: "Artist", state: "playing", position: 11, duration: 100 };
const create = async () => {
  h.store = {}; h.key = null; h.clipboard = "envai_sk_synthetic"; h.tabs = [music]; h.media = [session]; h.calls = []; h.inputs = []; h.hold = "";
  const radio = new Radio(); await radio.init();
  await radio.save({...DEFAULT, workspace:"wsp_synthetic",team:"team_synthetic",feeds:["https://example.org/feed"],model:"deepseek/flash"});
  await radio.pasteKey(DEFAULT.base); radio.target = music.id;
  return radio;
};

test("preview bulletin, synthesize before music pause, play, restore and remember source", async () => {
  const radio = await create();
  assert.equal(radio.enabled, false);
  await radio.news();
  assert.equal(radio.bulletin?.text, "A news bulletin.");
  assert.equal(h.calls.some((c: any[])=>c[0]==="media.control"), false);
  await radio.listen();
  assert.deepEqual(h.inputs.map((i:any)=>i.action),["bulletin","render","play"]);
  assert.deepEqual(h.calls.filter((c:any[])=>c[0]==="media.control").map((c:any[])=>c[1].action),["pause","play"]);
  assert.deepEqual(h.store.heard,["one"]);
  assert.equal(radio.lastBulletin?.sources[0].id,"one");
  assert.equal(radio.bulletin,null);
  await radio.chat("Tell me more");
  assert.equal(h.inputs.at(-1).conversation.news[0].id,"one");
});
test("API key is not stored in preferences or feed requests, and is bound to the saved origin", async () => {
  const radio = await create();
  assert.equal(JSON.stringify(h.store).includes("envai_sk_"),false);
  await radio.checkFeed("https://example.org/feed");
  assert.deepEqual(h.inputs.at(-1),{action:"feed-check",url:"https://example.org/feed"});
  await radio.save({...radio.config,base:"https://another.example"});
  assert.equal(radio.hasKey,false);
  await radio.news();
  assert.equal(h.inputs.length,1);
  assert.match(radio.status,/Paste an API key/);
});
test("stop during synthesis does not pause music or mark stories heard", async () => {
  const radio = await create(); await radio.news(); h.hold="render";
  const reached = new Promise<void>(resolve => { h.onHold = resolve; });
  const speaking=radio.listen();
  await reached;
  radio.stop();await speaking;
  assert.equal(h.calls.some((c:any[])=>c[0]==="media.control"),false);
  assert.equal(h.store.heard,undefined);
  assert.equal(radio.bulletin?.text,"A news bulletin.");
});


test("explicit automatic setup persists returned resource IDs and the selected model, never the key", async () => {
  const radio = await create();
  const result = await radio.provision({...radio.config,workspace:"",team:"",model:""});
  assert.equal(result?.workspace,"wsp_configured");
  assert.equal(radio.config.team,"team_configured");
  assert.equal(radio.config.model,"deepseek/flash");
  assert.equal(h.store.settings.workspace,"wsp_configured");
  assert.equal(JSON.stringify(h.store).includes("envai_sk_"),false);
  assert.equal(h.inputs.at(-1).action,"provision");
  await assert.rejects(() => radio.provision({...radio.config,base:"https://other.example"}), /Save the Envai URL/);
  assert.equal(h.inputs.filter((i:any)=>i.action==="provision").length,1);
});
