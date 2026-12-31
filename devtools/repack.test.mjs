import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {brotliCompressSync} from 'node:zlib';
import {readPack,writePack,decoded,hash,makeOverlay,applyOverlay,verifyArtifact} from './repack.mjs';

const digest=hash(Buffer.from('fixture'));
const sample=Buffer.from('original network bytes');
const replacement=Buffer.from('replacement network bytes');
const packFor=entries => writePack({encoding:1,data:new Map(entries),aliases:new Map([[20,2]])});
const brotli=bytes => {
  const marker=Buffer.alloc(8);
  marker[0]=0x1e;marker[1]=0x9b;marker.writeUIntLE(bytes.length,2,6);
  return Buffer.concat([marker,brotliCompressSync(bytes)]);
};
function fixtures(t, path='front_end/network.js') {
  const tmp=mkdtempSync(join(tmpdir(),'volta-devtools-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const stock=join(tmp,'stock'),patched=join(tmp,'patched');
  for(const [dir,bytes] of [[stock,sample],[patched,replacement]]) {
    mkdirSync(join(dir,'front_end'),{recursive:true});
    writeFileSync(join(dir,path),bytes);
    writeFileSync(join(dir,'expected_grd_files.json'), JSON.stringify([path]));
  }
  return {stock,patched};
}
test('preserves canonical entries, aliases, encoding, and writes exact original pack',()=>{
  const base=packFor([[2,Buffer.from('not DevTools')],[17,brotli(sample)]]);
  assert.deepEqual(writePack(readPack(base)),base);
  assert.throws(()=>readPack(base.subarray(0,base.length-1)));
});
test('repack updates only unique exact path mapping',t=>{
  const {stock,patched}=fixtures(t);
  const base=packFor([[2,Buffer.from('keep')],[17,brotli(sample)]]);
  const overlay=makeOverlay(base,stock,patched,digest,digest);
  assert.equal(overlay.changed[0].id,17);
  const result=readPack(applyOverlay(base,overlay,digest,digest));
  assert.deepEqual(decoded(result.data.get(17)),replacement);
  assert.deepEqual(result.data.get(2),Buffer.from('keep'));
  assert.equal(result.aliases.get(20),2);
  assert.throws(()=>applyOverlay(base,overlay,hash(Buffer.from('wrong')),digest),/provenance/);
  assert.throws(()=>applyOverlay(base,{...overlay,outputHash:digest},digest,digest),/output hash/);
  assert.throws(()=>applyOverlay(base,{...overlay,changed:[{...overlay.changed[0],id:2}]},digest,digest),/mapping/);
});
test('rejects ambiguous resources, aliases, and changed manifest',t=>{
  const {stock,patched}=fixtures(t);
  assert.throws(()=>makeOverlay(packFor([[2,Buffer.from('keep')],[17,sample],[18,sample]]),stock,patched,digest,digest),/unique stock/);
  assert.throws(()=>makeOverlay(packFor([[2,sample],[17,Buffer.from('keep')]]),stock,patched,digest,digest),/unique stock/);
  assert.throws(()=>makeOverlay(packFor([[2,Buffer.from('keep')],[17,Buffer.from('different')]]),stock,patched,digest,digest),/unique stock/);
  writeFileSync(join(patched,'expected_grd_files.json'),'["front_end/other.js"]');
  assert.throws(()=>makeOverlay(packFor([[2,Buffer.from('keep')],[17,sample]]),stock,patched,digest,digest),/path list changed/);
});
test('actual engine pack roundtrip and change preserving all other resources',{skip:!process.env.VOLTA_TEST_ENGINE_PACK},t=>{
  const base=readFileSync(process.env.VOLTA_TEST_ENGINE_PACK);
  const before=readPack(base);
  assert.deepEqual(writePack(before),base);
  const {stock,patched}=fixtures(t);
  const resource=decoded(before.data.get(53160));
  writeFileSync(join(stock,'front_end/network.js'),resource);
  writeFileSync(join(patched,'front_end/network.js'),Buffer.concat([resource,Buffer.from('\n')]));
  const overlay=makeOverlay(base,stock,patched,digest,digest);
  assert.equal(overlay.changed[0].id,53160);
  const after=readPack(applyOverlay(base,overlay,digest,digest));
  assert.deepEqual(after.aliases,before.aliases);
  for(const [id,bytes] of before.data) {
    if(id!==53160) assert.deepEqual(after.data.get(id),bytes);
  }
});

test('checked-in macOS overlay matches its checksum and source patches',()=>{
  const artifact=readFileSync(fileURLToPath(new URL('./overlays/macos-arm64.json',import.meta.url)));
  const expected=readFileSync(fileURLToPath(new URL('./overlays/macos-arm64.sha256',import.meta.url)),'utf8').trim();
  const overlay=verifyArtifact(artifact,expected);
  assert.ok(overlay.changed.length > 0);
  assert.throws(()=>verifyArtifact(Buffer.concat([artifact,Buffer.from(' ')]),expected),/artifact hash/);
  const stale=Buffer.from(JSON.stringify({...overlay,patchesHash:digest}));
  assert.throws(()=>verifyArtifact(stale,hash(stale)),/provenance/);
  const changed=Buffer.from(JSON.stringify({...overlay,changed:[{...overlay.changed[0],bytes:''}]}));
  assert.throws(()=>verifyArtifact(changed,hash(changed)),/replacement/);
});
test('checked-in overlay applies to its exact engine and preserves every other entry',
  {skip:!process.env.VOLTA_TEST_ENGINE_PACK || !process.env.VOLTA_TEST_ENGINE_BINARY},()=>{
  const artifact=readFileSync(fileURLToPath(new URL('./overlays/macos-arm64.json',import.meta.url)));
  const expected=readFileSync(fileURLToPath(new URL('./overlays/macos-arm64.sha256',import.meta.url)),'utf8').trim();
  const overlay=verifyArtifact(artifact,expected);
  const base=readFileSync(process.env.VOLTA_TEST_ENGINE_PACK);
  const before=readPack(base);
  const engineHash=hash(readFileSync(process.env.VOLTA_TEST_ENGINE_BINARY));
  const result=applyOverlay(base,overlay,engineHash,overlay.patchesHash);
  const after=readPack(result);
  assert.deepEqual(after.aliases,before.aliases);
  assert.equal(after.data.size,before.data.size);
  const changed=new Set(overlay.changed.map(entry=>entry.id));
  for (const [id,bytes] of before.data) {
    assert.equal(after.data.get(id).equals(bytes),!changed.has(id));
  }
  assert.equal(hash(result),overlay.outputHash);
  assert.throws(()=>applyOverlay(base,overlay,digest,overlay.patchesHash),/provenance/);
});
