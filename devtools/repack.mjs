import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, writeFileSync, renameSync, realpathSync, statSync} from 'node:fs';
import {join, resolve, dirname, basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {brotliCompressSync, brotliDecompressSync, gzipSync, gunzipSync} from 'node:zlib';

const root = dirname(fileURLToPath(import.meta.url));
export const revision = '40da9a2f224cd64c35cc55d804891e70885339ba';
export const engine = '159.0.8154.58';
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const ensure = (ok, message) => { if (!ok) throw new Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const safePath = path => typeof path === 'string' && /^front_end\/[a-zA-Z0-9_.\/-]+$/.test(path) && !path.split('/').some(part => part === '' || part === '.' || part === '..');
const read = path => readFileSync(path);
const parse = path => JSON.parse(read(path));
export function readPack(bytes) {
  ensure(bytes.length >= 18 && bytes.readUInt32LE(0) === 5 && bytes[4] <= 2 && bytes.subarray(5, 8).equals(Buffer.alloc(3)), 'Unsupported DataPack header');
  const count = bytes.readUInt16LE(8), aliasCount = bytes.readUInt16LE(10);
  const end = 12 + 6 * (count + 1) + 4 * aliasCount;
  ensure(end <= bytes.length, 'Truncated DataPack table');
  const ids = [], data = new Map(), aliases = new Map();
  let last = 0;
  for (let i = 0; i < count; i++) {
    const pos = 12 + i * 6;
    const id = bytes.readUInt16LE(pos), start = bytes.readUInt32LE(pos + 2), stop = bytes.readUInt32LE(pos + 8);
    ensure(id > last && start >= end && (i !== 0 || start === end) && stop >= start && stop <= bytes.length, 'Invalid DataPack entry');
    ids.push(id);
    data.set(id, bytes.subarray(start, stop));
    last = id;
  }
  ensure(bytes.readUInt16LE(12 + count * 6) === 0 && bytes.readUInt32LE(14 + count * 6) === bytes.length, 'Invalid DataPack sentinel');
  let lastAlias = 0;
  for (let i = 0; i < aliasCount; i++) {
    const pos = 12 + 6 * (count + 1) + 4 * i;
    const id = bytes.readUInt16LE(pos), index = bytes.readUInt16LE(pos + 2);
    ensure(id > lastAlias && !data.has(id) && index < count, 'Invalid DataPack alias');
    aliases.set(id, ids[index]);
    lastAlias = id;
  }
  return {encoding: bytes[4], data, aliases};
}
export function writePack(pack) {
  const ids = [...pack.data.keys()].sort((a,b) => a-b), aliases = [...pack.aliases].sort((a,b) => a[0]-b[0]);
  const header = Buffer.alloc(12 + 6*(ids.length+1) + aliases.length*4);
  header.writeUInt32LE(5, 0); header[4] = pack.encoding;
  header.writeUInt16LE(ids.length, 8); header.writeUInt16LE(aliases.length,10);
  let offset = header.length;
  for (const [i,id] of ids.entries()) {
    header.writeUInt16LE(id,12+i*6); header.writeUInt32LE(offset,14+i*6);
    offset += pack.data.get(id).length;
  }
  header.writeUInt32LE(offset,14+ids.length*6);
  for (const [i,[id,target]] of aliases.entries()) {
    const index=ids.indexOf(target);
    ensure(index >= 0, 'Unknown alias target');
    header.writeUInt16LE(id,12+6*(ids.length+1)+4*i);
    header.writeUInt16LE(index,14+6*(ids.length+1)+4*i);
  }
  return Buffer.concat([header,...ids.map(id => pack.data.get(id))]);
}
export function decoded(bytes) {
  if (bytes[0] === 0x1e && bytes[1] === 0x9b) {
    ensure(bytes.length >= 8, 'Truncated Brotli resource');
    const size = bytes.readUIntLE(2,6);
    ensure(size <= 128*1024*1024, 'Oversized Brotli resource');
    const raw = brotliDecompressSync(bytes.subarray(8), {maxOutputLength:128*1024*1024});
    ensure(raw.length === size, 'Brotli resource size mismatch');
    return raw;
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return gunzipSync(bytes, {maxOutputLength:128*1024*1024});
  return bytes;
}
function encodedLike(bytes, raw) {
  if (bytes[0] === 0x1e && bytes[1] === 0x9b) {
    const header = Buffer.alloc(8);
    header[0] = 0x1e; header[1] = 0x9b; header.writeUIntLE(raw.length,2,6);
    return Buffer.concat([header,brotliCompressSync(raw)]);
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return gzipSync(raw);
  return raw;
}
export function patchHash(directory=join(root,'patches')) {
  const files = readdirSync(directory).filter(name=>name.endsWith('.patch')).sort();
  ensure(files.length > 0, 'No DevTools patches');
  const parts = files.map(name => {
    ensure(/^[a-zA-Z0-9_.-]+\.patch$/.test(name) && statSync(join(directory,name)).isFile(), 'Invalid patch path');
    return [name, hash(read(join(directory,name)))];
  });
  return hash(Buffer.from(JSON.stringify(parts)));
}
function list(gen) {
  const entries = parse(join(gen,'expected_grd_files.json'));
  ensure(Array.isArray(entries) && entries.length>0 && entries.every(safePath) && new Set(entries).size===entries.length, 'Invalid generated resource list');
  return entries;
}
function generated(gen,path) {
  const base=realpathSync(gen), file=realpathSync(join(base,path));
  ensure(file.startsWith(base+'/') && statSync(file).isFile(), 'Resource outside generated directory');
  return read(file);
}
export function makeOverlay(base, stock, patched, engineHash, patchesHash) {
  ensure(hex(engineHash) && hex(patchesHash), 'Invalid provenance hashes');
  const before = list(stock), after = list(patched);
  ensure(JSON.stringify(before)===JSON.stringify(after), 'GRIT resource path list changed; Chromium resource regeneration required');
  const pack = readPack(base);
  const index = new Map();
  for (const [id,bytes] of pack.data) {
    let digest;
    try { digest=hash(decoded(bytes)); } catch { continue; }
    const matches=index.get(digest) ?? [];
    matches.push(id); index.set(digest,matches);
  }
  const changed=[];
  for (const path of before) {
    const old=generated(stock,path), replacement=generated(patched,path);
    if (old.equals(replacement)) continue;
    const oldHash=hash(old), ids=index.get(oldHash) ?? [];
    ensure(ids.length===1 && ![...pack.aliases.values()].includes(ids[0]), `No unique stock DataPack mapping for ${path}; use matching Chromium GRIT build instead`);
    const id=ids[0], original=pack.data.get(id);
    ensure(decoded(original).equals(old), 'Stock bytes mismatch');
    const bytes=encodedLike(original,replacement);
    changed.push({path,id,original:hash(original),stock:oldHash,replacement:hash(replacement),bytes:bytes.toString('base64')});
  }
  ensure(changed.length>0 && new Set(changed.map(x=>x.id)).size===changed.length, 'No unique changed resources');
  const result={format:1,revision,engine,engineHash,patchesHash,baseHash:hash(base),changed};
  result.outputHash=hash(applyOverlay(base,result,engineHash,patchesHash,false));
  return result;
}
export function applyOverlay(base, overlay, engineHash, patchesHash, verifyOutput=true) {
  ensure(overlay.format===1 && overlay.revision===revision && overlay.engine===engine && hex(engineHash) && overlay.engineHash===engineHash && hex(patchesHash) && overlay.patchesHash===patchesHash && overlay.baseHash===hash(base), 'Overlay provenance mismatch');
  ensure(Array.isArray(overlay.changed) && overlay.changed.length>0, 'Empty overlay');
  const pack=readPack(base), seen=new Set(), paths=new Set();
  for (const entry of overlay.changed) {
    const {id,path,original,stock,replacement,bytes}=entry;
    ensure(Number.isInteger(id) && safePath(path) && !seen.has(id) && !paths.has(path) && pack.data.has(id) && ![...pack.aliases.values()].includes(id), 'Invalid overlay mapping');
    const old=pack.data.get(id);
    ensure(hash(old)===original && hash(decoded(old))===stock, 'Overlay original resource mismatch');
    ensure(typeof bytes==='string', 'Missing replacement bytes');
    const data=Buffer.from(bytes,'base64');
    ensure(data.toString('base64')===bytes && hash(decoded(data))===replacement && replacement!==stock, 'Overlay replacement mismatch');
    pack.data.set(id,data); seen.add(id); paths.add(path);
  }
  const output=writePack(pack);
  ensure(!verifyOutput || hash(output)===overlay.outputHash, 'Overlay output hash mismatch');
  return output;
}
export function verifyArtifact(data, expected) {
  ensure(hex(expected) && hash(data)===expected,'Overlay artifact hash mismatch');
  const overlay=JSON.parse(data);
  ensure(overlay.format===1 && overlay.revision===revision && overlay.engine===engine &&
    hex(overlay.engineHash) && hex(overlay.baseHash) && hex(overlay.outputHash) &&
    overlay.patchesHash===patchHash(), 'Overlay provenance mismatch');
  ensure(Array.isArray(overlay.changed) && overlay.changed.length>0, 'Empty overlay');
  const ids=new Set(), paths=new Set();
  for (const {id,path,original,stock,replacement,bytes} of overlay.changed) {
    ensure(Number.isInteger(id) && safePath(path) && !ids.has(id) && !paths.has(path) &&
      hex(original) && hex(stock) && hex(replacement) && stock!==replacement &&
      typeof bytes==='string', 'Invalid overlay mapping');
    const data=Buffer.from(bytes,'base64');
    ensure(data.toString('base64')===bytes && hash(decoded(data))===replacement, 'Overlay replacement mismatch');
    ids.add(id); paths.add(path);
  }
  return overlay;
}
function main() {
  const [cmd,...args]=process.argv.slice(2);
  if (cmd==='create') {
    ensure(args.length===5,'Usage: create BASE_PAK ENGINE_BINARY STOCK_GEN PATCHED_GEN OUTPUT_JSON');
    const [base,binary,stock,patched,out]=args;
    const overlay=makeOverlay(read(base),stock,patched,hash(read(binary)),patchHash());
    const data=Buffer.from(JSON.stringify(overlay)+'\n');
    writeFileSync(out,data,{flag:'wx'});
    console.log(`Overlay SHA256: ${hash(data)}; ${overlay.changed.length} resources`);
  } else if (cmd==='verify') {
    ensure(args.length===2,'Usage: verify OVERLAY_JSON EXPECTED_OVERLAY_SHA256');
    const overlay=verifyArtifact(read(args[0]),args[1]);
    console.log(`Verified DevTools overlay artifact: ${overlay.changed.length} resources`);
  } else if (cmd==='apply') {
    ensure(args.length===4,'Usage: apply PACK ENGINE_BINARY OVERLAY_JSON EXPECTED_OVERLAY_SHA256');
    const [pack,binary,file,expected]=args;
    const data=read(file);
    const overlay=verifyArtifact(data,expected);
    ensure(realpathSync(pack)===join(realpathSync(dirname(pack)),basename(pack)),'Pack must be an actual file, not a symlink');
    const output=applyOverlay(read(pack),overlay,hash(read(binary)),patchHash());
    const tmp=pack+'.volta-new';
    writeFileSync(tmp,output,{flag:'wx',mode:statSync(pack).mode});
    renameSync(tmp,pack);
    console.log(`Verified DevTools overlay: ${hash(output)}`);
  } else throw new Error('Expected create, verify or apply');
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { main(); } catch(error) { console.error(error.message); process.exitCode=1; }
}
