// node site/build.mjs -> dist/ : landing + docs at /, the tool at /app/, examples, and eskima.zip (the skill).
// No dependencies, so Vercel (or anyone) can build it with plain Node.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const out = path.join(root, 'dist');
const viewer = path.join(root, 'skills/eskima/viewer');
fs.rmSync(out, { recursive: true, force: true });

const copy = (from, to) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
for (const f of ['index.html', 'docs.html', 'site.css', 'site.js', 'bg.js', 'motion.js', 'favicon.svg']) copy(`site/${f}`, f);
copy('skills/eskima/viewer/tokens.css', 'tokens.css');
for (const f of fs.readdirSync(viewer)) copy(`skills/eskima/viewer/${f}`, `app/${f}`);
copy('examples', 'examples');
// stamp asset links so browsers fetch fresh files after every deploy
const stamp = Date.now().toString(36);
for (const f of ['index.html', 'docs.html']) fs.writeFileSync(path.join(out, f), fs.readFileSync(path.join(out, f), 'utf8').replaceAll('?v=BUILD', '?v=' + stamp));


// ---- eskima.zip: everything a user needs to install the skill, under an eskima/ folder
const files = [];
const walk = rel => {
  const abs = path.join(root, rel);
  if (fs.statSync(abs).isDirectory()) fs.readdirSync(abs).forEach(n => walk(path.posix.join(rel, n)));
  else files.push(rel);
};
['.claude-plugin', 'skills', 'commands', 'examples', 'README.md'].forEach(walk);

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = buf => { let c = ~0; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
const locals = [], centrals = [];
let offset = 0;
for (const rel of files) {
  const data = fs.readFileSync(path.join(root, rel)), packed = zlib.deflateRawSync(data), name = Buffer.from('eskima/' + rel);
  const crc = crc32(data);
  const head = (sig, extra) => { // the fields local and central headers share
    const b = Buffer.alloc(extra);
    b.writeUInt32LE(sig, 0);
    return b;
  };
  const local = head(0x04034b50, 30);
  local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const central = head(0x02014b50, 46);
  central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  locals.push(local, name, packed); centrals.push(central, name);
  offset += local.length + name.length + packed.length;
}
const dir = Buffer.concat(centrals), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
fs.writeFileSync(path.join(out, 'eskima.zip'), Buffer.concat([...locals, dir, end]));

console.log(`dist ready: ${files.length} files in eskima.zip`);
