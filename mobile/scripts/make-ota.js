#!/usr/bin/env node
// Builds a self-hosted expo-updates "update" from `npx expo export --platform <p>` output.
// Usage: node scripts/make-ota.js <android|ios> <exportDir> <outRoot>
// Result: <outRoot>/ota/<runtimeVersion>/<platform>/manifest.json + <outRoot>/ota/<rv>/<platform>/<updateId>/... (bundle, assets)
// Publish = copy <outRoot>/ota into the site repo root (main) — Vercel serves it; vercel.json adds the protocol headers.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [platform, exportDir, outRoot] = process.argv.slice(2);
if (!platform || !exportDir || !outRoot) { console.error('usage: make-ota.js <platform> <exportDir> <outRoot>'); process.exit(1); }
process.env.OTA_PLATFORM = platform;
const appJson = require(path.join(__dirname, '..', 'app.json')).expo;
const config = require(path.join(__dirname, '..', 'app.config.js'))({ config: appJson });
const rv = config.runtimeVersion;
const meta = JSON.parse(fs.readFileSync(path.join(exportDir, 'metadata.json'), 'utf8')).fileMetadata[platform];
if (!meta) throw new Error('no ' + platform + ' in metadata.json');

const id = crypto.randomUUID();
const base = `/ota/${rv}/${platform}`;
const outDir = path.join(outRoot, 'ota', rv, platform);
const updDir = path.join(outDir, id);
fs.mkdirSync(updDir, { recursive: true });

const MIME = { ttf: 'font/ttf', otf: 'font/otf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', json: 'application/json' };
function describe(rel, ext, isLaunch) {
  const buf = fs.readFileSync(path.join(exportDir, rel));
  const name = path.basename(rel) + (isLaunch ? '' : '.' + ext);
  fs.writeFileSync(path.join(updDir, name), buf);
  const a = {
    hash: crypto.createHash('sha256').update(buf).digest('base64url'),
    key: crypto.createHash('md5').update(buf).digest('hex'),
    contentType: isLaunch ? 'application/javascript' : (MIME[ext] || 'application/octet-stream'),
    url: `${base}/${id}/${name}`,
  };
  if (!isLaunch) a.fileExtension = '.' + ext;
  return a;
}

const manifest = {
  id,
  createdAt: new Date().toISOString(),
  runtimeVersion: rv,
  launchAsset: describe(meta.bundle, 'js', true),
  assets: meta.assets.map((a) => describe(a.path, a.ext, false)),
  metadata: {},
  extra: { expoClient: config },
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));
console.log('OTA', platform, 'runtime', rv, 'id', id, 'assets', manifest.assets.length, '->', outDir);
