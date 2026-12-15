// Refreshes data.js (the built-in offline snapshot) from Beacon's public data file.
// Run: node tools/update-data.mjs   (Node 18 or newer)
// The conversion below is a copy of the one in app.js; keep the two in step.
import { writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const BEACON_DELTAS = 'https://api.usebeacon.app/v4/deltas?version=7';
const OFFICIAL_PACK = 'b32a3d73-9406-56f2-bd8f-936ee0275249';
const TB = [0, 0.5, 3, 5, 8.7, 12.5, 20, 40, 60, 80, 100];
const snap = b => { let t = 0; for (let i = 0; i < TB.length; i++) if (b >= TB[i] - 1e-9) t = i; return t; };

function untar(u) {
  const td = new TextDecoder(), files = {}; let off = 0;
  while (off + 512 <= u.length) {
    const name = td.decode(u.subarray(off, off + 100)).replace(/\0.*$/s, '');
    if (!name) break;
    const size = parseInt(td.decode(u.subarray(off + 124, off + 136)).replace(/\0/g, '').trim(), 8) || 0;
    files[name] = u.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
function beaconToRaw(files) {
  const td = new TextDecoder(), J = n => JSON.parse(td.decode(files[n]));
  if (!files['Main.json']) throw new Error('This is not a Beacon data file.');
  const man = files['Manifest.json'] ? J('Manifest.json') : {};
  const main = J('Main.json').payloads.find(p => p.gameId === 'ArkSA');
  let packId = OFFICIAL_PACK;
  if (!files[packId + '.json']) { const p = (main.contentPacks || []).find(p => p.isOfficial && p.isDefaultEnabled); if (!p) throw new Error('No official ARK: Survival Ascended data in this file.'); packId = p.contentPackId; }
  const pay = J(packId + '.json').payloads.find(p => p.gameId === 'ArkSA');
  const eng = new Map();
  for (const n of Object.keys(files)) { if (!/^[0-9a-f-]{36}\.json$/.test(n)) continue; let j; try { j = J(n); } catch (e) { continue; } for (const p of j.payloads || []) if (p.gameId === 'ArkSA') for (const e of p.engrams || []) if (!eng.has(e.engramId)) eng.set(e.engramId, e); }
  const items = [], iidx = new Map();
  const item = id => { const e = eng.get(id); const cls = e ? e.classString : 'Unknown_' + id; if (!iidx.has(cls)) { iidx.set(cls, items.length); items.push([cls, e ? e.label : null, e && (e.tags || []).includes('blueprintable') ? 1 : 0]); } return iidx.get(cls); };
  const tier = q => typeof q === 'string' ? (/^Tier(\d+)$/.test(q) ? +q.slice(4) : 0) : snap(+q || 0);
  const pool = [], pk = new Map();
  const addPool = o => { const k = JSON.stringify(o); if (!pk.has(k)) { pk.set(k, pool.length); pool.push(o); } return pk.get(k); };
  const byCls = new Map(), crates = [];
  for (const l of pay.lootDrops || []) {
    if (!l.itemSets || !l.itemSets.length) continue;
    if (byCls.has(l.classString)) { const c = byCls.get(l.classString); c[1] += ' / ' + l.label; c[2] |= l.availability; c[5] = [...new Set((c[5] + ' ' + (l.tags || []).join(' ')).split(' ').filter(Boolean))].join(' '); continue; }
    const sets = l.itemSets.map(s => [s.label, s.minEntries, s.maxEntries, s.weight, s.preventDuplicates ? 1 : 0, (s.entries || []).map(e => [e.weight, e.minQuantity, e.maxQuantity, tier(e.minQuality), tier(e.maxQuality), e.blueprintChance, e.singleItemQuantity ? 1 : 0, addPool((e.options || []).map(o => [item(o.engramId), o.weight]))])]);
    const c = [l.classString, l.label, l.availability, l.multipliers.min, l.multipliers.max, (l.tags || []).join(' '), l.iconColor || '', l.experimental ? 1 : 0, l.minItemSets, l.maxItemSets, l.preventDuplicates ? 1 : 0, sets];
    byCls.set(l.classString, c); crates.push(c);
  }
  crates.sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
  const maps = (pay.maps || []).slice().sort((a, b) => (b.isOfficial - a.isOfficial) || (a.sortOrder - b.sortOrder)).map(m => [m.label, m.mask]);
  // creature name -> maps it spawns on; same-named variants are merged
  const spawn = {}; for (const c of pay.creatures || []) spawn[c.label] = (spawn[c.label] || 0) | c.availability;
  return { ts: man.timestamp || Math.floor(Date.now() / 1000), src: 'live', maps, creatures: Object.entries(spawn), items, pool, crates };
}

const meta = await (await fetch(BEACON_DELTAS)).json();
const file = meta.files && meta.files[0];
if (!file) throw new Error('Beacon returned no data file');
const res = await fetch(file.url);
if (!res.ok) throw new Error('Download failed: HTTP ' + res.status);
const buf = new Uint8Array(gunzipSync(Buffer.from(await res.arrayBuffer())));
const raw = beaconToRaw(untar(buf));
raw.src = 'snapshot';
if (raw.creatures.length < 100) throw new Error('Only ' + raw.creatures.length + ' creatures found; refusing to overwrite data.js');
if (raw.crates.length < 100) throw new Error('Only ' + raw.crates.length + ' containers found; refusing to overwrite data.js');
const out = fileURLToPath(new URL('../data.js', import.meta.url));
writeFileSync(out, 'window.ASA_DATA=' + JSON.stringify(raw) + ';\n');
console.log('Wrote ' + raw.crates.length + ' containers and ' + raw.items.length + ' items, Beacon timestamp ' + new Date(raw.ts * 1000).toISOString());
