{
const TB = [0, 0.5, 3, 5, 8.7, 12.5, 20, 40, 60, 80, 100];
const TN = ['No quality', 'Primitive', 'Ramshackle', 'Apprentice', 'Journeyman', 'Mastercraft', 'Ascendant', 'Ascendant (high)', 'Ascendant (high)', 'Ascendant (high)', 'Ascendant (high)'];
const TC = ['#7d8786', '#a3abab', '#47b350', '#3b82f6', '#a259e6', '#f2c94c', '#2dd4e0', '#ff8a3d', '#ff5a5f', '#e879f9', '#f5f5f5'];
const CRATE_COL = { White: '#d8dedc', Green: '#3fae4a', Blue: '#3b82f6', Purple: '#a259e6', Yellow: '#f2c94c', Red: '#e5484d' };
const ALL = 2147483647;
// Starting values for new visitors (1 = the game's default): SupplyCrateLootQualityMultiplier and FishingLootQualityMultiplier
const SERVER_QM = 1, SERVER_FQ = 1;
// Difficulty value (highest wild creature level / 30); official servers use 5
const SERVER_DIFF = 5;
const BEACON_DELTAS = 'https://api.usebeacon.app/v4/deltas?version=7';
const OFFICIAL_PACK = 'b32a3d73-9406-56f2-bd8f-936ee0275249';
const CATS = ['Supply drops', 'Caves', 'Bosses', 'Creatures', 'Missions', 'Treasure', 'Other'];
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const caq = m => m + (m - 1) * 0.2;
const snap = b => { let t = 0; for (let i = 0; i < TB.length; i++) if (b >= TB[i] - 1e-9) t = i; return t; };
// Beacon's BaseArbitraryQuality: how much difficulty scales loot quality (2.5 at difficulty 5)
const diffFactor = d => 0.75 + 1.75 * (d - 0.5) / 4.5;
const OFFICIAL_FACTOR = diffFactor(5); // Beacon's tiers are worked out at difficulty 5
const pretty = c => c.replace(/_C$/, '').replace(/^PrimalItem(Armor|Consumable|Resource|Structure|Ammo|Skin|Costume|Trophy)?_?/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || c;
const store = { get(k, d) { try { const v = localStorage.getItem('asaloot:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('asaloot:' + k, JSON.stringify(v)); } catch (e) {} } };

function fmtPct(p) {
  if (p <= 0) return '0%';
  if (p >= 0.9995) return p >= 1 - 1e-12 ? '100%' : '99.9%';
  const v = p * 100;
  if (v >= 10) return v.toFixed(1) + '%';
  if (v >= 1) return v.toFixed(2) + '%';
  if (v >= 0.01) return v.toFixed(3) + '%';
  return '<0.01%';
}
const fmtRange = (lo, hi) => (Math.abs(hi - lo) < 5e-5 || fmtPct(lo) === fmtPct(hi)) ? fmtPct(hi) : fmtPct(lo) + '–' + fmtPct(hi);
const fmtNum = x => (Math.round(x * 100) / 100).toString();
const mulRange = (a, b) => a === b ? '×' + fmtNum(a) : '×' + fmtNum(a) + '–×' + fmtNum(b);
const qRange = (a, b) => a === b ? (Number.isInteger(a) ? String(a) : fmtNum(a)) : fmtNum(a) + '–' + fmtNum(b);

// ---------- IndexedDB cache (one viewer's browser only) ----------
const idb = {
  open() { return new Promise((res, rej) => { try { const r = indexedDB.open('asaloot', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); },
  async get(k) { try { const db = await this.open(); return await new Promise((res) => { const t = db.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(undefined); }); } catch (e) { return undefined; } },
  async set(k, v) { try { const db = await this.open(); await new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); } catch (e) {} },
  async del(k) { try { const db = await this.open(); await new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); } catch (e) {} }
};

// ---------- crate descriptions (from Beacon label, tags and class) ----------
function describe(c) {
  const t = c.tags, L = c.label, cls = c.cls;
  const diff = t.has('easy') ? 'Easy' : t.has('medium') ? 'Medium' : t.has('hard') ? 'Hard' : '';
  if (/^TOF_ShipLoot/.test(cls) && !/Outpost/.test(cls)) return { cat: 'Creatures', where: 'Ship cargo', text: 'Cargo hold loot from ships of this type.' };
  if (t.has('dino')) return { cat: 'Creatures', where: 'Creature kill', text: 'Looted from the body after a kill' + (t.has('alpha') ? ' (alpha variant)' : '') + '. Found wherever this creature spawns.' };
  if (t.has('artifact') && /Kaiju_EX/.test(cls)) return { cat: 'Bosses', where: 'Titan kill', text: 'Holds the artifact dropped when the matching Titan is defeated.' };
  if (t.has('artifact')) return { cat: 'Caves', where: 'Cave', text: 'Artifact container at the end of an artifact cave.' };
  if (t.has('boss')) return { cat: 'Bosses', where: /Titan/.test(L) ? 'Titan fight' : 'Boss arena', text: 'Reward for defeating ' + L.replace(/ (Easy|Medium|Hard)$/, '') + (diff ? ' on ' + diff.toLowerCase() + ' difficulty' : '') + '.' };
  if (t.has('orbital')) return { cat: 'Supply drops', where: 'Surface', text: 'Orbital supply drop that you defend until it opens' + (diff ? ' (' + diff.toLowerCase() + ')' : '') + '.' };
  if (/ElementVeinReward/.test(cls)) return { cat: 'Other', where: 'Element vein', text: 'Reward for defending an element vein on Dragontopia' + (diff ? ' (' + diff.toLowerCase() + ')' : '') + '.' };
  if (/^MissionType_/.test(cls)) return { cat: 'Missions', where: 'Mission', text: 'Reward for completing the "' + L.replace(/ (Easy|Medium|Hard)$/, '') + '" mission' + (diff ? ' on ' + diff.toLowerCase() : '') + '.' };
  if (/^StructureBP_Mission_Outpost/.test(cls)) return { cat: 'Missions', where: 'Outpost', text: 'Reward chest from a Lost Colony outpost activity' + (diff ? ' (' + diff.toLowerCase() + ')' : '') + '.' };
  if (/^StructureBP_Gen_Outpost/.test(cls)) return { cat: 'Missions', where: 'Pirate camp', text: 'Loot structure found at a pirate camp.' };
  if (/^TOF_ShipLoot_Outpost/.test(cls)) return { cat: 'Missions', where: 'Outpost', text: 'Loot from clearing an outpost (' + L + ').' };
  if (t.has('treasure')) return { cat: 'Treasure', where: 'Buried', text: /Dragon Hoard|Armadoggo/.test(L) ? L + ': a treasure cache.' : 'Buried treasure, dug up at a treasure map location.' };
  if (t.has('cave')) {
    const w = /Underwater/.test(L) ? 'Underwater cave' : /Ice Cave/.test(L) ? 'Ice cave' : /Swamp Cave/.test(L) ? 'Swamp cave' : /Dungeon/.test(L) ? 'Underground' : 'Cave';
    return { cat: 'Caves', where: w, text: 'Loot crate found inside caves. Its colour shows its tier.' };
  }
  if (/Deep Sea/.test(L)) return { cat: 'Caves', where: 'Ocean floor', text: 'Deep-sea loot crate on the sea floor.' };
  if (/Desert Crate/.test(L)) return { cat: 'Caves', where: 'Desert', text: 'Rare desert loot crate.' };
  if (/LostLootChest_T/.test(cls)) return { cat: 'Supply drops', where: 'City', text: 'Loot crate in Lost Colony city areas.' };
  if (t.has('drop') || /SupplyCrate_Level|Val_SupplyCrate/.test(cls)) {
    if (/Cave_Aberration/.test(cls)) return { cat: 'Supply drops', where: 'Underground', text: 'Supply crate that appears underground on Aberration' + (t.has('bonus') ? ' (bonus variant)' : '') + '.' };
    if (t.has('surface')) return { cat: 'Supply drops', where: 'Surface', text: 'Supply drop on Aberration\'s surface' + (t.has('bonus') ? ' (bonus variant)' : '') + '.' };
    return { cat: 'Supply drops', where: 'Surface', text: 'Supply drop (beacon) that falls from the sky' + (t.has('bonus') ? ' (bonus variant)' : '') + '.' };
  }
  if (t.has('quake')) return { cat: 'Other', where: 'Underground', text: 'Loot that drops during an Aberration earthquake.' };
  if (t.has('fishing')) return { cat: 'Other', where: 'Water', text: 'Reward from fishing (' + L + ').' };
  if (t.has('beaver')) return { cat: 'Other', where: 'Rivers', text: 'Loot inside a beaver dam or den.' };
  if (t.has('volcano')) return { cat: 'Other', where: 'Volcano', text: 'Loot from volcanic rocks.' };
  if (t.has('event')) return { cat: 'Other', where: 'Event', text: 'Only appears during an event.' };
  return { cat: 'Other', where: 'Location varies', text: 'No location details are available for this source.' };
}

// ---------- creature maps ----------
// Beacon marks nearly every creature drop as "all maps", but its creature list says where each one spawns, so a
// drop takes its maps from the creature it is named after. This table is only for drops whose label isn't a
// creature name. Drops found in neither (Small Carnivores, treasure map carriers, player ships) stay on any map.
const DDIC = 'DinoDropInventoryComponent_';
const DROP_CREATURES = {
  TOF_ShipLoot_C: ['Pirate Brigantine'],
  TOF_ShipLoot_Miniboss_C: ['Pirate Brigantine Miniboss'],
  TOF_ShipLoot_Trireme_C: ['Pirate Trireme'],
  TOF_ShipLoot_SmallFleet_C: ['Pirate Fleet Admiral Brigantine Small', 'Pirate Fleet Admiral Trireme Small'],
  TOF_ShipLoot_MediumFleet_C: ['Pirate Fleet Admiral Brigantine Medium', 'Pirate Fleet Admiral Trireme Medium'],
  TOF_ShipLoot_LargeFleet_C: ['Pirate Fleet Admiral Brigantine Large', 'Pirate Fleet Admiral Trireme Large'],
  [DDIC + 'Corrupted_Huge_C']: ['Corrupted Paraceratherium', 'Corrupted Reaper King', 'Enraged Corrupted Triceratops'],
  [DDIC + 'Carnivore_Deathworm_C']: ['Deathworm', 'Iceworm Male', 'Iceworm Queen'],
  [DDIC + 'Carnivore_Huge_C']: ['Magmasaur'],
  [DDIC + 'Fireworks_C']: ['Mosasaurus', 'Plesiosaur'],
  [DDIC + 'Rhino_C']: ['Woolly Rhino'],
  [DDIC + 'SpiderL_Val_C']: ['Broodmother (Valguero)'],
  [DDIC + 'Carnivore_Huge_Spino_C']: ['Spinosaurus', 'Aberrant Spino', 'X-Spino'],
  [DDIC + 'Carnivore_Large_Sarco_C']: ['Sarcosuchus', 'Aberrant Sarco'],
  [DDIC + 'Dragon_Hydra_C']: ['Khoron'],
  [DDIC + 'Dragon_HydraToxic_C']: ['Khoron'],
  [DDIC + 'DragonScale_HydraQuartz_C']: ['Alpha Khoron'],
  [DDIC + 'DragonScale_HydraToxic_C']: ['Alpha Khoron'],
  [DDIC + 'Carnivore_MegaCarno_Skel_C']: ['Skeletal Carnotaurus'],
  [DDIC + 'Carnivore_Mega_Raptor_Skel_C']: ['Skeletal Raptor'],
  [DDIC + 'Carnivore_Huge_MegaFireWyvern_Bone_C']: ['Skeletal Bone Fire Wyvern'],
  [DDIC + 'Carnivore_Huge_Giga_Bone_C']: ['Skeletal Giganotosaurus']
};
// Regional variants are taken to share the base creature's drop, so a Rex drop also counts where only Aberrant or X- ones live.
const VARIANTS = ['', 'Aberrant ', 'X-', 'Lost '];
function creatureMaps(c, spawns) {
  let m = 0;
  for (const n of DROP_CREATURES[c.cls] || c.label.split(' / ')) for (const v of VARIANTS) m |= spawns.get((v + n).toLowerCase()) || 0;
  return m || c.avail;
}

// ---------- loot Beacon doesn't list yet ----------
// Dragontopia's element vein rewards, the only crates that give Alchemy gear. Rolls, weights and class names come from
// Obelisk's read of the game files (obelisk-ark.com, 11 Dec 2026), written in Beacon's units: weights × 500, and quality
// tiers matched against crates both sources list. Each crate is dropped here as soon as Beacon's data has its class.
const ALCHEMY_WEAPONS = { ChainSaw: 'Chainsaw', WeapFlamethrower: 'Flamethrower', WeaponCompoundBow: 'Compound Bow', WeaponCrossbow: 'Crossbow', WeaponHarpoon: 'Harpoon Launcher', WeaponMachinedPistol: 'Fabricated Pistol', WeaponMachinedShotgun: 'Pump-Action Shotgun', WeaponMachinedSniper: 'Fabricated Sniper Rifle', WeaponMetalHatchet: 'Metal Hatchet', WeaponMetalPick: 'Metal Pick', WeaponOneShotRifle: 'Longneck Rifle', WeaponPike: 'Pike', WeaponRifle: 'Assault Rifle', WeaponSword: 'Sword' };
const ALCHEMY_ARMOR = { MetalBoots: 'Flak Boots', MetalGloves: 'Flak Gauntlets', MetalHelmet: 'Flak Helmet', MetalPants: 'Flak Leggings', MetalShirt: 'Flak Chestpiece', RiotBoots: 'Riot Boots', RiotGloves: 'Riot Gauntlets', RiotHelmet: 'Riot Helmet', RiotPants: 'Riot Leggings', RiotShirt: 'Riot Chestpiece' };
// difficulty, crate colour, fewest and most items, weapon tiers, armour tiers (TB indexes)
const VEIN_REWARDS = [['Easy', 'Green', 1, 3, [1, 2], [1, 2]], ['Medium', 'Yellow', 3, 5, [3, 5], [3, 5]], ['Hard', 'Red', 4, 6, [3, 5], [5, 6]]];
const DRAGONTOPIA = 1024;
function withExtras(raw) {
  const have = new Set(raw.crates.map(c => c[0])), missing = VEIN_REWARDS.filter(v => !have.has('SupplyCrate_ElementVeinReward_' + v[0] + '_C'));
  if (!missing.length) return raw;
  const items = raw.items.slice(), pool = raw.pool.slice(), crates = raw.crates.slice(), iidx = new Map(items.map((it, i) => [it[0], i]));
  const addPool = (prefix, names) => pool.push(Object.entries(names).map(([k, label]) => {
    const cls = prefix + k + '_Alchemy_C';
    if (!iidx.has(cls)) { iidx.set(cls, items.length); items.push([cls, 'Alchemy ' + label, 0]); }
    return [iidx.get(cls), 500];
  })) - 1;
  const weapons = addPool('PrimalItem_', ALCHEMY_WEAPONS), armor = addPool('PrimalItemArmor_', ALCHEMY_ARMOR);
  for (const [diff, color, min, max, wt, at] of missing) crates.push(['SupplyCrate_ElementVeinReward_' + diff + '_C', 'Element Vein Reward ' + diff, DRAGONTOPIA, 1, 1, diff.toLowerCase(), color, 0, 1, 1, 0, [['Alchemy items', min, max, 500, 0, [[500, 1, 1, wt[0], wt[1], 0, 0, weapons], [350, 1, 1, at[0], at[1], 0, 0, armor]]]], 1]);
  crates.sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
  return { ...raw, items, pool, crates };
}

// ---------- model ----------
let RAW = null, SNAP = null, OV = null, DB = null;
function build() {
  const raw = withExtras(RAW);
  const items = raw.items.map(i => ({ cls: i[0], label: i[1] || pretty(i[0]), bp: !!i[2] }));
  const iidx = new Map(items.map((it, i) => [it.cls, i]));
  const pool = raw.pool.slice();
  const poolKey = new Map();
  const addPool = opts => { const k = JSON.stringify(opts); if (!poolKey.has(k)) { poolKey.set(k, pool.length); pool.push(opts); } return poolKey.get(k); };
  const crates = raw.crates.map(c => ({ extra: !!c[12], cls: c[0], label: c[1], avail: c[2], mmin: c[3], mmax: c[4], tags: new Set(String(c[5]).split(' ').filter(Boolean)), color: c[6], exp: !!c[7], minS: c[8], maxS: c[9], u: !!c[10], sets: c[11].map(s => ({ label: s[0], min: s[1], max: s[2], w: s[3], u: !!s[4], entries: s[5].map(e => ({ w: e[0], qmin: e[1], qmax: e[2], t0: e[3], t1: e[4], bp: e[5], single: !!e[6], o: e[7] })) })) }));
  // data cached by an older version of this page has no creature list, so use the snapshot's
  const spawns = new Map((RAW.creatures || (SNAP && SNAP.creatures) || []).map(([n, m]) => [n.toLowerCase(), m]));
  for (const c of crates) if (c.tags.has('dino')) c.avail = creatureMaps(c, spawns);
  const byCls = new Map(crates.map((c, i) => [c.cls, i]));
  let ovCount = 0;
  if (OV) for (const o of OV.crates) {
    let c = byCls.has(o.cls) ? crates[byCls.get(o.cls)] : null;
    if (!c) { c = { cls: o.cls, label: pretty(o.cls.replace(/^SupplyCrate_|^DinoDropInventoryComponent_/, '')), avail: 0, mmin: 1, mmax: 1, tags: new Set(), color: 'White', exp: false, sets: [] }; byCls.set(o.cls, crates.length); crates.push(c); c.unknown = true; }
    const sets = o.sets.map(s => ({ label: s.label, min: s.min, max: s.max, w: s.w, u: s.u, entries: s.entries.map(e => ({ w: e.w, qmin: e.qmin, qmax: e.qmax, c0: e.c0, c1: e.c1, bp: e.bp, single: e.single, o: addPool(e.opts.map(([cls, w]) => { if (!iidx.has(cls)) { iidx.set(cls, items.length); items.push({ cls, label: pretty(cls), bp: true, unknown: true }); } return [iidx.get(cls), w]; })) })) }));
    c.sets = o.append ? c.sets.concat(sets) : sets;
    c.minS = o.minS; c.maxS = o.maxS; c.u = o.u; c.ov = o.append ? 'append' : 'replace'; ovCount++;
  }
  const src = items.map(() => new Set());
  crates.forEach((c, ci) => { c.d = describe(c); for (const s of c.sets) for (const e of s.entries) for (const [ix] of pool[e.o]) src[ix].add(ci); });
  DB = { ts: RAW.ts, src: RAW.src, maps: RAW.maps, items, pool, crates, sources: src.map(s => [...s]), ovCount };
}

// ---------- Beacon data file (gzip tar of JSON) ----------
async function gunzip(buf) { const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')); return new Uint8Array(await new Response(ds).arrayBuffer()); }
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
async function readBeaconBuffer(buf) { return beaconToRaw(untar(await gunzip(buf))); }

// ---------- Game.ini parser ----------
function tokenize(s) {
  const out = []; let i = 0; const n = s.length;
  while (i < n) {
    const c = s[i];
    if ('(),='.includes(c)) { out.push(c); i++; }
    else if (c === '"') { const j = s.indexOf('"', i + 1); if (j < 0) throw new Error('unclosed quote'); out.push({ s: s.slice(i + 1, j) }); i = j + 1; }
    else if (/\s/.test(c)) i++;
    else { let j = i; while (j < n && !'(),="'.includes(s[j])) j++; out.push({ w: s.slice(i, j).trim() }); i = j; }
  }
  return out;
}
function parseVal(t, p) {
  const k = t[p];
  if (k === '(') {
    p++;
    if (t[p] === ')') return [[], p + 1];
    if (k !== undefined && t[p] && t[p].w !== undefined && t[p + 1] === '=') {
      const d = {};
      for (;;) { const key = t[p].w; const [v, q] = parseVal(t, p + 2); d[key] = v; p = q; if (t[p] === ',') { p++; continue; } if (t[p] === ')') return [d, p + 1]; throw new Error('missing comma or bracket'); }
    }
    const L = [];
    for (;;) { const [v, q] = parseVal(t, p); L.push(v); p = q; if (t[p] === ',') { p++; continue; } if (t[p] === ')') return [L, p + 1]; throw new Error('missing comma or bracket'); }
  }
  if (k && k.s !== undefined) return [k.s, p + 1];
  if (k && k.w !== undefined) { const w = k.w; if (/^(true|false)$/i.test(w)) return [/^true$/i.test(w), p + 1]; const f = Number(w); return [isNaN(f) ? w : f, p + 1]; }
  throw new Error('incomplete or misplaced text');
}
const arr = v => Array.isArray(v) ? v : v == null ? [] : [v];
const num = (v, d) => typeof v === 'number' ? v : d;
const bool = (v, d) => typeof v === 'boolean' ? v : d;
function classFromPath(x) { x = String(x).replace(/^BlueprintGeneratedClass'|'$/g, '').replace(/^"|"$/g, ''); const last = x.includes('.') ? x.slice(x.lastIndexOf('.') + 1) : x.slice(x.lastIndexOf('/') + 1); return /_C$/.test(last) ? last : last + '_C'; }
// Async so a very long paste/file doesn't freeze the page: yields to the browser every ~30 ms.
async function parseIni(text, onProgress) {
  const crates = [], errors = [];
  const lines = text.split(/\r?\n/); let last = performance.now();
  for (let li = 0; li < lines.length; li++) {
    if (performance.now() - last > 30) { if (onProgress) onProgress(li, lines.length); await new Promise(r => setTimeout(r)); last = performance.now(); }
    const line = lines[li].trim().replace(/^﻿/, '');
    if (!/^ConfigOverrideSupplyCrateItems\s*=/i.test(line)) continue;
    try {
      const body = line.slice(line.indexOf('=') + 1);
      const [d] = parseVal(tokenize(body), 0);
      const cls = d.SupplyCrateClassString; if (!cls) throw new Error('SupplyCrateClassString is missing');
      const sets = arr(d.ItemSets).map(s => ({ label: s.SetName || 'Item set', min: num(s.MinNumItems, 1), max: num(s.MaxNumItems, 1), w: num(s.SetWeight, 1), u: bool(s.bItemsRandomWithoutReplacement, true), entries: arr(s.ItemEntries).map(e => {
        const classes = arr(e.ItemClassStrings).length ? arr(e.ItemClassStrings).map(String) : arr(e.Items).map(classFromPath);
        const ws = arr(e.ItemsWeights);
        const force = bool(e.bForceBlueprint, true);
        return { w: num(e.EntryWeight, 1), qmin: num(e.MinQuantity, 1), qmax: num(e.MaxQuantity, 1), c0: num(e.MinQuality, 0), c1: num(e.MaxQuality, 0), bp: force ? 1 : num(e.ChanceToBeBlueprintOverride, 0), single: bool(e.bApplyQuantityToSingleItem, false), opts: classes.map((c, i) => [c, num(ws[i], 1)]) };
      }) }));
      const i = crates.findIndex(c => c.cls === cls); const o = { cls, minS: num(d.MinItemSets, 1), maxS: num(d.MaxItemSets, 1), u: bool(d.bSetsRandomWithoutReplacement, true), append: bool(d.bAppendItemSets, false), sets };
      if (i >= 0) crates[i] = o; else crates.push(o);
    } catch (e) { errors.push('line ' + (li + 1) + ': ' + e.message); }
  }
  return { crates, errors };
}

// ---------- state ----------
const S = { qm: store.get('qm2', SERVER_QM), fq: store.get('fq2', SERVER_FQ), df: store.get('df2', SERVER_DIFF), item: -1, maps: new Set(store.get('maps', [])), cats: new Set(store.get('cats', [])), anymap: store.get('anymap', true), sort: store.get('sort', 'chance'), minQ: store.get('minq', 0), page: 0, psize: store.get('psize', 20), sig: '', cursed: store.get('cursed', false), alchemy: store.get('alchemy', false), tab: 'item', open: new Set() };
const mapMask = () => { let m = 0; for (const x of S.maps) m |= x; return m; };
function mapsText(c) {
  if (c.avail === ALL) return c.d.cat === 'Creatures' ? 'Any map where it spawns' : 'All maps';
  if (!c.avail) return 'Maps unknown';
  const names = DB.maps.filter(m => c.avail & m[1]).map(m => m[0]);
  if (names.length === DB.maps.length) return 'All maps';
  let known = 0; for (const m of DB.maps) known |= m[1];
  if (c.avail & ~known) names.push('other maps');
  return names.join(', ');
}
function passes(c) {
  if (S.cats.size && !S.cats.has(c.d.cat)) return false;
  if (!S.anymap && c.d.cat === 'Creatures') return false;
  const m = mapMask();
  return !m || (c.avail & m) !== 0;
}

// server SupplyCrateLootQualityMultiplier scales the final quality value
const qmFor = c => c.tags.has('fishing') ? S.fq : S.qm;
const round4 = x => Math.round(x * 1e4) / 1e4;
// Worst and best tier (TB indexes) an entry can roll with the visitor's server settings. Overrides have exact quality
// values (c0, c1). Beacon's tables only have the tier reached at difficulty 5, so those are scaled from the tier's start.
function tiers(e, c) {
  const k = diffFactor(S.df) * qmFor(c);
  if (e.c0 !== undefined) { const lo = snap(round4(e.c0 * k * caq(c.mmin))); return [lo, Math.max(lo, snap(round4(e.c1 * k * caq(c.mmax))))]; }
  const adj = t => t <= 0 ? t : Math.max(1, snap(round4(TB[t] * k / OFFICIAL_FACTOR)));
  const a = adj(e.t0), b = adj(e.t1);
  return [Math.min(a, b), Math.max(a, b)];
}
// ---------- analysis ----------
function analyse(c, X) {
  const pool = DB.pool, bpOK = DB.items[X].bp;
  const sw = Engine.shares(c.sets.map(s => s.w));
  const hits = []; let perRoll = 0;
  c.sets.forEach((s, si) => { const ew = Engine.shares(s.entries.map(e => e.w)); s.entries.forEach((e, ei) => { const p = Engine.optShare(pool, e, X); if (p > 0) { hits.push({ s, e, si, ei, ss: sw[si], es: ew[ei], os: p }); perRoll += sw[si] * ew[ei] * p; } }); });
  const lo = Engine.crateChance(pool, c, X, false, bpOK, false), hi = Engine.crateChance(pool, c, X, false, bpOK, true);
  const canBP = bpOK && hits.some(h => h.e.bp > 0);
  const blo = canBP ? Engine.crateChance(pool, c, X, true, true, false) : 0, bhi = canBP ? Engine.crateChance(pool, c, X, true, true, true) : 0;
  let t0 = 99, t1 = -1, q0 = Infinity, q1 = 0, b0 = 1, b1 = 0;
  for (const h of hits) { const [lo, hi] = tiers(h.e, c); t0 = Math.min(t0, lo); t1 = Math.max(t1, hi); q0 = Math.min(q0, h.e.qmin, h.e.qmax); q1 = Math.max(q1, h.e.qmin, h.e.qmax); b0 = Math.min(b0, h.e.bp); b1 = Math.max(b1, h.e.bp); }
  return { c, hits, perRoll, lo, hi, blo, bhi, canBP, bpOK, t0, t1, q0, q1, b0, b1 };
}

// ---------- rendering ----------
function ladder(t0, t1) {
  const cell = i => { const on = i <= 6 ? (i >= Math.min(t0, 7) && i <= Math.min(t1, 7)) : t1 >= 7; const col = TC[Math.min(i, 7)]; return '<i style="' + (on ? 'background:' + col : '') + '"></i>'; };
  let h = ''; for (let i = 1; i <= 7; i++) h += cell(i); return '<div class="ladder" aria-hidden="true">' + h + '</div>';
}
const qtext = (t0, t1) => { if (t1 <= 0) return 'No quality roll'; const lo = TN[Math.max(t0, 1)]; return lo === TN[t1] ? lo : lo + ' → ' + TN[t1]; };
// Shown wherever a result reaches the page's own tier above Ascendant.
const highNote = t1 => t1 >= 7 ? '<p class="where">"Ascendant (high)" isn\'t a game tier. It marks Ascendant rolls that may be overcapped, where a stat goes too high and wraps around to a low value.</p>' : '';
const isCursed = it => /_Cursed/i.test(it.cls) || /^Cursed /i.test(it.label);
const isAlchemy = it => /_Alchemy_C$/i.test(it.cls);
// Quality filter: minimum best-case tier a source must be able to give (TB index). 0 = any.
const QFILTERS = [[0, 'Any'], [2, 'Ramshackle'], [3, 'Apprentice'], [4, 'Journeyman'], [5, 'Mastercraft']];
const crateCol = c => CRATE_COL[c.color] || '#888';

function rowHTML(a, X) {
  const c = a.c, ci = DB.crates.indexOf(c), key = ci;
  const zero = a.hi <= 0;
  const chance = zero ? 'Can\'t drop' : fmtRange(a.lo, a.hi);
  const bpTxt = !a.bpOK ? 'No blueprint' : !a.canBP ? 'Item only' : (a.b0 === a.b1 ? fmtPct(a.b1) : fmtPct(a.b0) + '–' + fmtPct(a.b1));
  let s = '<details class="row" style="--crate:' + crateCol(c) + '" data-ci="' + ci + '"' + (S.open.has(key) ? ' open' : '') + '><summary>';
  s += '<div><div class="cname">' + esc(c.label) + (c.ov ? ' <span class="badge ov">override' + (c.ov === 'append' ? ' (append)' : '') + '</span>' : '') + '</div><div class="where">' + esc(c.d.where) + ' · ' + esc(mapsText(c)) + '</div></div>';
  s += '<div><span class="lbl">Drop chance</span><span class="pct">' + chance + '</span><div class="track"><i style="width:' + (a.hi * 100).toFixed(2) + '%;background:var(--bar);opacity:.45"></i><i style="width:' + (a.lo * 100).toFixed(2) + '%;background:var(--bar)"></i></div></div>';
  s += '<div><span class="lbl">Quality</span><div class="qtxt">' + esc(qtext(a.t0, a.t1)) + '</div>' + (a.t1 > 0 ? ladder(a.t0, a.t1) : '') + '</div>';
  s += '<div><span class="lbl">Blueprint</span><span class="bpv">' + esc(bpTxt) + '</span></div>';
  s += '</summary><div class="det">' + (S.open.has(key) ? detHTML(a, X) : '') + '</div></details>';
  return s;
}
function detHTML(a, X) {
  const c = a.c;
  let s = '<p>' + esc(c.d.text) + '</p><p class="mapsline"><b>Maps:</b> ' + esc(mapsText(c)) + '</p>';
  if (c.exp) s += '<p class="warnline">Beacon hasn\'t verified this source\'s data yet.</p>';
  if (c.extra && !c.ov) s += '<p class="warnline">Beacon doesn\'t list this reward yet, so its loot table comes from <a href="https://obelisk-ark.com/en/loot/dragontopia/">Obelisk</a> (11 Dec 2026).</p>';
  if (c.ov === 'append') s += '<p class="warnline">This override adds item sets to the official loot. The number of sets rolled in game may differ.</p>';
  if (c.unknown) s += '<p class="warnline">Beacon doesn\'t list this source, so its name, maps and quality multiplier are unknown (×1 is assumed).</p>';
  const setsTxt = qRange(Math.min(c.minS, c.maxS), Math.max(c.minS, c.maxS));
  s += '<div class="kv">';
  s += '<div><b>' + (a.hi > 0 ? fmtRange(a.lo, a.hi) : '0%') + '</b><span>drop chance</span></div>';
  s += '<div><b>' + fmtPct(a.perRoll) + '</b><span>chance per roll</span></div>';
  if (a.canBP) s += '<div><b>' + fmtRange(a.blo, a.bhi) + '</b><span>chance to get the blueprint</span></div>';
  s += '<div><b>' + mulRange(c.mmin, c.mmax) + '</b><span>quality multiplier' + (qmFor(c) !== 1 ? ', then server ×' + fmtNum(qmFor(c)) : '') + (S.df !== 5 ? ', at difficulty ' + fmtNum(S.df) : '') + '</span></div>';
  s += '<div><b>' + setsTxt + '</b><span>item sets ' + (c.u ? '(no repeats)' : '(repeats allowed)') + '</span></div>';
  s += '<div><b>' + qRange(a.q0, a.q1) + '</b><span>quantity per roll</span></div>';
  s += '</div>';
  s += '<div class="scroll"><table><thead><tr><th>Item set</th><th class="n">Set</th><th class="n">Entry</th><th class="n">Item</th><th class="n">Qty</th><th>Entry → final quality</th><th class="n">Blueprint</th></tr></thead><tbody>';
  for (const h of a.hits) {
    const e = h.e;
    const p0 = e.c0 !== undefined ? e.c0 : TB[e.t0] / (OFFICIAL_FACTOR * caq(c.mmin)), p1 = e.c1 !== undefined ? e.c1 : TB[e.t1] / (OFFICIAL_FACTOR * caq(c.mmax));
    const approx = e.c0 === undefined ? '≈' : '';
    const [q0, q1] = tiers(e, c);
    const pool = q1 > 0 ? approx + fmtNum(p0) + '–' + fmtNum(p1) + ' → ' + qtext(q0, q1).replace(' → ', ' to ') : 'No quality';
    const nSets = qRange(Math.min(h.s.min, h.s.max), Math.max(h.s.min, h.s.max));
    s += '<tr><td>' + esc(h.s.label) + '<br><span class="where">' + nSets + ' pick' + (Math.max(h.s.min, h.s.max) === 1 ? '' : 's') + (h.s.u ? ', no repeats' : '') + '</span></td><td class="n">' + fmtPct(h.ss) + '</td><td class="n">' + (h.es > 0 ? fmtPct(h.es) : '0%') + '</td><td class="n">' + fmtPct(h.os) + '</td><td class="n">' + qRange(Math.min(e.qmin, e.qmax), Math.max(e.qmin, e.qmax)) + (e.single ? '' : (DB.pool[e.o].length > 1 && Math.max(e.qmin, e.qmax) > 1 ? '*' : '')) + '</td><td>' + esc(pool) + '</td><td class="n">' + (a.bpOK ? fmtPct(e.bp) : '–') + '</td></tr>';
  }
  s += '</tbody></table></div>';
  if (a.hits.some(h => !h.e.single && DB.pool[h.e.o].length > 1 && Math.max(h.e.qmin, h.e.qmax) > 1)) s += '<p class="where">* Each one is a separate pick from the entry\'s item list.</p>';
  s += highNote(a.t1);
  s += '<p><button class="btn" type="button" data-crate="' + DB.crates.indexOf(c) + '">Full loot table</button></p>';
  return s;
}

// Starting points for the empty page; any that the current data doesn't have are left out.
const EXAMPLES = ['PrimalItemArmor_RiotHelmet_C', 'PrimalItem_WeaponMachinedSniper_C', 'PrimalItemArmor_RexSaddle_Tek_C'];
function examplesHTML() {
  const ix = EXAMPLES.map(cls => DB.items.findIndex(it => it.cls === cls)).filter(i => i >= 0 && DB.sources[i].length);
  return ix.length ? '<div class="chips">' + ix.map(i => '<button class="chip" type="button" data-item="' + i + '">' + esc(DB.items[i].label) + '</button>').join('') + '</div>' : '';
}
function renderItem() {
  const out = $('out');
  const X = S.item;
  if (X < 0) { out.innerHTML = '<div class="empty"><p>Search for an item to see every crate, boss, creature and mission that can give it.</p>' + examplesHTML() + '</div>'; setPager(0); return; }
  const it = DB.items[X];
  const all = DB.sources[X].map(ci => DB.crates[ci]);
  const shown = all.filter(passes).map(c => analyse(c, X)).filter(a => !S.minQ || a.t1 >= S.minQ);
  const by = { chance: (a, b) => b.hi - a.hi || b.lo - a.lo, quality: (a, b) => b.t1 - a.t1 || b.hi - a.hi, bp: (a, b) => b.bhi - a.bhi || b.hi - a.hi, name: (a, b) => a.c.label < b.c.label ? -1 : 1 };
  shown.sort(by[S.sort] || by.chance);
  const best = shown.filter(a => a.hi > 0).sort(by.chance)[0];
  let s = '<div class="itemhead"><div><h2>' + esc(it.label) + '</h2><div class="cls">' + esc(it.cls) + '</div><div class="badges">' + (it.bp ? '<span class="badge bp">Can be a blueprint</span>' : '<span class="badge">No blueprint</span>') + '<span class="badge">' + all.length + ' source' + (all.length === 1 ? '' : 's') + '</span>' + (shown.length !== all.length ? '<span class="badge">' + shown.length + ' shown with filters</span>' : '') + '</div></div>';
  s += '<div class="best">' + (best ? '<span class="num">' + fmtPct(best.hi) + '</span><small>best drop chance: ' + esc(best.c.label) + '</small>' : '<small>No matching sources</small>') + '</div></div>';
  if (!shown.length) s += '<div class="empty">No sources match these filters. Try clearing the map, source or quality filter.</div>';
  const pg = setPager(shown.length);
  s += '<div class="rows">' + shown.slice(pg.start, pg.end).map(a => rowHTML(a, X)).join('') + '</div>';
  out.innerHTML = s;
}
function renderCrates() {
  const q = $('cq').value.trim().toLowerCase();
  const list = DB.crates.map((c, i) => [c, i]).filter(([c]) => passes(c) && (!q || c.label.toLowerCase().includes(q) || c.cls.toLowerCase().includes(q)));
  const pg = setPager(list.length);
  $('out').innerHTML = list.length ? '<p class="where ccount">' + list.length + (list.length === 1 ? ' source' : ' sources') + '</p><div class="clist">' + list.slice(pg.start, pg.end).map(([c, i]) => '<button class="cbtn" type="button" data-crate="' + i + '" style="--crate:' + crateCol(c) + '"><div class="cname">' + esc(c.label) + '</div><div class="where">' + esc(c.d.where) + ' · ' + esc(mapsText(c)) + '</div></button>').join('') + '</div>' : '<div class="empty">No sources match. Try another name or clear a filter.</div>';
}
// ---------- pagination ----------
const PAGE_SIZES = [10, 20, 50];
function setPager(total) {
  const size = PAGE_SIZES.includes(S.psize) ? S.psize : 20, pages = Math.max(1, Math.ceil(total / size));
  S.page = Math.max(0, Math.min(S.page, pages - 1));
  const start = S.page * size, end = Math.min(total, start + size), box = $('pager');
  if (!total) { box.hidden = true; box.innerHTML = ''; return { start: 0, end: 0 }; }
  box.hidden = false;
  box.innerHTML = '<span class="pinfo" aria-live="polite">Showing ' + (start + 1) + '–' + end + ' of ' + total + '</span>' +
    '<button class="btn" type="button" data-page="' + (S.page - 1) + '"' + (S.page === 0 ? ' disabled' : '') + '>Previous</button>' +
    '<span class="pinfo">Page ' + (S.page + 1) + ' of ' + pages + '</span>' +
    '<button class="btn" type="button" data-page="' + (S.page + 1) + '"' + (S.page >= pages - 1 ? ' disabled' : '') + '>Next</button>' +
    '<label for="psize">Per page <select id="psize">' + PAGE_SIZES.map(n => '<option value="' + n + '"' + (n === size ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>';
  return { start, end };
}
// Go back to page 1 whenever what is being listed changes (item, filters, sort, search, data); paging itself keeps the page.
function pageSig() { return JSON.stringify([S.tab, S.item, [...S.maps], [...S.cats], S.anymap, S.qm, S.fq, S.df, S.sort, S.minQ, S.tab === 'crate' ? $('cq').value : '', DB.ts, DB.ovCount]); }
function render() {
  const sig = pageSig(); if (sig !== S.sig) { S.sig = sig; S.page = 0; }
  S.tab === 'item' ? renderItem() : renderCrates();
}

function openCrate(ci) {
  const c = DB.crates[ci], X = S.tab === 'item' ? S.item : -1;
  $('dlgt').textContent = c.label;
  $('dlgs').textContent = c.d.where + ' · ' + mapsText(c) + ' · ' + c.cls;
  const sw = Engine.shares(c.sets.map(s => s.w));
  let s = '<p>' + esc(c.d.text) + '</p><p class="where">Rolls ' + qRange(Math.min(c.minS, c.maxS), Math.max(c.minS, c.maxS)) + ' item set' + (Math.max(c.minS, c.maxS) === 1 ? '' : 's') + (c.u ? ', no repeats' : ', repeats allowed') + '. Quality multiplier ' + mulRange(c.mmin, c.mmax) + '.</p>';
  c.sets.forEach((st, si) => {
    const ew = Engine.shares(st.entries.map(e => e.w));
    s += '<div class="crateset"><header><b>' + esc(st.label) + '</b><span class="where">' + fmtPct(sw[si]) + ' of set rolls · picks ' + qRange(Math.min(st.min, st.max), Math.max(st.min, st.max)) + ' entr' + (Math.max(st.min, st.max) === 1 ? 'y' : 'ies') + (st.u ? ', no repeats' : '') + '</span></header><ul>';
    st.entries.forEach((e, ei) => {
      const [q0, q1] = tiers(e, c);
      const opts = DB.pool[e.o], osh = Engine.shares(opts.map(o => o[1]));
      const names = opts.map((o, k) => { const it = DB.items[o[0]]; const t = esc(it.label) + (opts.length > 1 ? ' ' + fmtPct(osh[k]) : ''); return o[0] === X ? '<span class="hl">' + t + '</span>' : t; }).join(', ');
      s += '<li><b>' + fmtPct(ew[ei]) + '</b> · qty ' + qRange(Math.min(e.qmin, e.qmax), Math.max(e.qmin, e.qmax)) + (q1 > 0 ? ' · ' + esc(qtext(q0, q1)) : '') + (e.bp > 0 ? ' · blueprint ' + fmtPct(e.bp) : '') + ': ' + names + '</li>';
    });
    s += '</ul></div>';
  });
  s += highNote(Math.max(...c.sets.flatMap(st => st.entries.map(e => tiers(e, c)[1]))));
  $('dlgb').innerHTML = s;
  $('dlg').classList.add('open');
  $('dlgx').focus();
}

// ---------- search ----------
let suggIdx = -1, suggList = [];
function searchItems(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const terms = q.split(/\s+/);
  const res = [];
  DB.items.forEach((it, i) => {
    if (!DB.sources[i].length) return;
    if ((S.cursed || S.alchemy) && !(S.cursed && isCursed(it)) && !(S.alchemy && isAlchemy(it))) return;
    const L = it.label.toLowerCase(), C = it.cls.toLowerCase();
    if (!terms.every(t => L.includes(t) || C.includes(t))) return;
    const score = (L === q ? 0 : L.startsWith(q) ? 1 : L.includes(q) ? 2 : 3);
    res.push([score, it.label, i]);
  });
  res.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
  return res.slice(0, 40).map(r => r[2]);
}
function showSugg() {
  const box = $('sugg');
  suggList = searchItems($('q').value);
  if (!$('q').value.trim()) { box.hidden = true; return; }
  if (!suggList.length) { box.innerHTML = '<p>No ' + (S.cursed || S.alchemy ? 'matching items. Try turning off the cursed or alchemy filter.' : 'items found.') + '</p>'; box.hidden = false; return; }
  box.innerHTML = suggList.map((i, k) => '<button type="button" role="option" data-item="' + i + '" class="' + (k === suggIdx ? 'on' : '') + '"><span>' + esc(DB.items[i].label) + '</span><small>' + DB.sources[i].length + (DB.sources[i].length === 1 ? ' source' : ' sources') + '</small></button>').join('');
  box.hidden = false;
}
const slug = c => 'i-' + c.replace(/_C$/, '').replace(/_/g, '-').toLowerCase();
function pick(i, push) {
  S.item = i; S.itemCls = DB.items[i].cls; S.open.clear(); $('sugg').hidden = true; $('q').value = DB.items[i].label;
  if (push) { try { history.replaceState(null, '', '#' + slug(DB.items[i].cls)); } catch (e) { location.hash = slug(DB.items[i].cls); } }
  render();
}
function fromHash() {
  const h = location.hash.slice(1); if (!h.startsWith('i-')) return false;
  const i = DB.items.findIndex(it => slug(it.cls) === h); if (i >= 0) { pick(i, false); return true; } return false;
}

// ---------- chips ----------
function renderChips() {
  const mc = $('mapchips');
  mc.innerHTML = '<button class="chip" type="button" data-map="0" aria-pressed="' + (S.maps.size === 0) + '">All</button>' + DB.maps.map(m => '<button class="chip" type="button" data-map="' + m[1] + '" aria-pressed="' + S.maps.has(m[1]) + '">' + esc(m[0]) + '</button>').join('');
  $('catchips').innerHTML = '<button class="chip" type="button" data-cat="" aria-pressed="' + (S.cats.size === 0) + '">All</button>' + CATS.map(c => '<button class="chip" type="button" data-cat="' + esc(c) + '" aria-pressed="' + S.cats.has(c) + '">' + esc(c) + '</button>').join('');
  $('qchips').innerHTML = QFILTERS.map(f => '<button class="chip" type="button" data-tier="' + f[0] + '" aria-pressed="' + (S.minQ === f[0]) + '"' + (f[0] ? ' title="Can roll ' + esc(f[1]) + ' or better"><i class="dot" style="background:' + TC[f[0]] + '"></i>' : '>') + esc(f[1]) + '</button>').join('');
  $('cursed').checked = S.cursed; $('alchemy').checked = S.alchemy;
  $('anymap').checked = S.anymap; $('sort').value = S.sort; $('qm').value = S.qm; $('fq').value = S.fq; $('df').value = S.df;
}

// ---------- status & loading ----------
function setStatus(extra) {
  const d = new Date(DB.ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  $('status').innerHTML = '<span><b>Beacon data</b> from ' + esc(d) + '<span id="checked"></span> · ' + DB.items.length.toLocaleString('en-GB') + ' items · ' + DB.crates.length.toLocaleString('en-GB') + ' sources' + (DB.ovCount ? ' · <b>' + DB.ovCount + ' server override' + (DB.ovCount === 1 ? '' : 's') + '</b>' : '') + '</span>' + (extra ? '<span>' + extra + '</span>' : '');
  showChecked();
}
// When the page last asked Beacon for new data (successful checks only); refreshed every 30 s.
function agoText(ms) {
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' h ago';
  const days = Math.floor(h / 24);
  return days === 1 ? 'yesterday' : days < 7 ? days + ' days ago' : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
function showChecked() {
  const el = $('checked'); if (!el) return;
  const last = store.get('lastCheck', 0);
  el.textContent = last ? ', checked ' + agoText(last) : ', not checked yet';
  el.title = last ? 'Last checked with Beacon: ' + new Date(last).toLocaleString('en-GB') : '';
}
setInterval(showChecked, 30000);
function apply(raw) { RAW = raw; build(); renderChips(); setStatus(); if (S.item >= 0 && S.itemCls) { const i = DB.items.findIndex(it => it.cls === S.itemCls); S.item = i; } render(); }
async function liveCheck(force) {
  const btn = $('refresh'); btn.disabled = true;
  try {
    setStatus('Checking Beacon for updates…');
    let meta;
    try { const r = await fetch(BEACON_DELTAS, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); meta = await r.json(); }
    catch (e) { setStatus('Couldn\'t reach Beacon, so this is the last saved data.'); return; }
    store.set('lastCheck', Date.now());
    const f = meta.files && meta.files[0]; if (!f) { setStatus('Beacon has no data file available right now.'); return; }
    const cached = await idb.get('live');
    if (!force && cached && cached.key === f.url) { setStatus(); return; }
    const r = await fetch(f.url); if (!r.ok) throw new Error('download failed (HTTP ' + r.status + ')');
    const total = f.size || +r.headers.get('content-length') || 0, reader = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; setStatus('Downloading Beacon data ' + (got / 1048576).toFixed(1) + (total ? ' of ' + (total / 1048576).toFixed(1) : '') + ' MB…'); }
    const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    setStatus('Reading Beacon data…');
    const raw = await readBeaconBuffer(buf);
    await idb.set('live', { key: f.url, raw });
    apply(raw);
  } catch (e) { setStatus('Update failed: ' + esc(e.message)); }
  finally { btn.disabled = false; }
}

// ---------- events ----------
$('q').addEventListener('input', () => { suggIdx = -1; showSugg(); });
$('q').addEventListener('focus', () => { if ($('q').value) showSugg(); });
$('q').addEventListener('keydown', e => {
  if ($('sugg').hidden && e.key !== 'Enter') return;
  if (e.key === 'ArrowDown') { suggIdx = Math.min(suggIdx + 1, suggList.length - 1); showSugg(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { suggIdx = Math.max(suggIdx - 1, 0); showSugg(); e.preventDefault(); }
  else if (e.key === 'Enter') { const l = searchItems($('q').value); const i = suggIdx >= 0 ? suggList[suggIdx] : l[0]; if (i !== undefined) { S.itemCls = DB.items[i].cls; pick(i, true); } e.preventDefault(); }
  else if (e.key === 'Escape') { $('sugg').hidden = true; }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-item]'); if (b) { const i = +b.dataset.item; S.itemCls = DB.items[i].cls; pick(i, true); return; }
  const cr = e.target.closest('[data-crate]'); if (cr) { openCrate(+cr.dataset.crate); return; }
  const m = e.target.closest('[data-map]'); if (m) { const v = +m.dataset.map; if (!v) S.maps.clear(); else S.maps.has(v) ? S.maps.delete(v) : S.maps.add(v); store.set('maps', [...S.maps]); renderChips(); render(); return; }
  const ct = e.target.closest('[data-cat]'); if (ct) { const v = ct.dataset.cat; if (!v) S.cats.clear(); else S.cats.has(v) ? S.cats.delete(v) : S.cats.add(v); store.set('cats', [...S.cats]); renderChips(); render(); return; }
  const qt = e.target.closest('[data-tier]'); if (qt) { S.minQ = +qt.dataset.tier; store.set('minq', S.minQ); renderChips(); render(); return; }
  if (!e.target.closest('.searchrow')) $('sugg').hidden = true;
});
$('out').addEventListener('toggle', e => {
  const d = e.target; if (!d.matches || !d.matches('details.row')) return;
  const ci = +d.dataset.ci;
  if (d.open) { S.open.add(ci); const det = d.querySelector('.det'); if (!det.innerHTML) det.innerHTML = detHTML(analyse(DB.crates[ci], S.item), S.item); } else S.open.delete(ci);
}, true);
for (const k of ['cursed', 'alchemy']) $(k).addEventListener('change', () => { S[k] = $(k).checked; store.set(k, S[k]); if (!$('sugg').hidden) showSugg(); });
$('pager').addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (!b || b.disabled) return; S.page = +b.dataset.page; render(); $('out').scrollIntoView({ block: 'start' }); });
$('pager').addEventListener('change', e => { if (e.target.id !== 'psize') return; S.psize = +e.target.value; store.set('psize', S.psize); S.page = 0; render(); $('psize').focus(); });
$('anymap').addEventListener('change', () => { S.anymap = $('anymap').checked; store.set('anymap', S.anymap); render(); });
// Server settings save as you type (debounced); an empty or invalid box snaps back to the last saved value on blur.
let rateTimer = 0, savedTimer = 0;
function flashSaved() { const el = $('saved'); el.classList.add('on'); clearTimeout(savedTimer); savedTimer = setTimeout(() => el.classList.remove('on'), 1600); }
for (const k of ['qm', 'fq', 'df']) {
  const el = $(k), valid = v => isFinite(v) && v >= +el.min;
  const commit = () => {
    clearTimeout(rateTimer);
    const v = parseFloat(el.value);
    if (!valid(v) || v === S[k]) return false;
    S[k] = v; store.set(k + '2', v); setStatus(); render(); flashSaved(); return true;
  };
  el.addEventListener('input', () => { clearTimeout(rateTimer); rateTimer = setTimeout(commit, 300); });
  el.addEventListener('change', () => { commit(); const v = parseFloat(el.value); if (!valid(v)) el.value = S[k]; });
}
$('sort').addEventListener('change', () => { S.sort = $('sort').value; store.set('sort', S.sort); render(); });
$('cq').addEventListener('input', () => render());
for (const [id, tab] of [['t-item', 'item'], ['t-crate', 'crate']]) $(id).addEventListener('click', () => { S.tab = tab; $('t-item').setAttribute('aria-selected', tab === 'item'); $('t-crate').setAttribute('aria-selected', tab === 'crate'); $('v-item').hidden = tab !== 'item'; $('v-crate').hidden = tab !== 'crate'; render(); });
$('dlgx').addEventListener('click', () => $('dlg').classList.remove('open'));
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').classList.remove('open'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('dlg').classList.remove('open'); });
$('refresh').addEventListener('click', () => liveCheck(true));
$('manageov').addEventListener('click', () => { $('overrides').open = true; $('overrides').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); });
window.addEventListener('hashchange', () => { if (DB) fromHash(); });
$('fbd').addEventListener('change', async () => {
  const f = $('fbd').files[0]; if (!f) return; $('fbdmsg').textContent = 'Reading ' + f.name + '…';
  try { const raw = await readBeaconBuffer(new Uint8Array(await f.arrayBuffer())); await idb.set('live', { key: 'file:' + f.name + ':' + f.size, raw }); apply(raw); $('fbdmsg').textContent = 'Loaded and saved in this browser.'; }
  catch (e) { $('fbdmsg').textContent = 'Couldn\'t read that file: ' + e.message; }
  $('fbd').value = '';
});
// Decode a file as text; Windows tools sometimes save Game.ini as UTF-16.
async function fileText(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  return new TextDecoder('utf-8').decode(b);
}
let ovBusy = false;
async function loadOverrides(text) {
  if (ovBusy) return false; ovBusy = true;
  const msg = $('finimsg'), btns = [$('pasteini'), $('clearini')]; btns.forEach(b => b.disabled = true);
  try {
    msg.textContent = 'Reading overrides…';
    const res = await parseIni(text, (i, n) => { msg.textContent = 'Reading overrides… ' + Math.round(i / n * 100) + '%'; });
    if (!res.crates.length) throw new Error('no ConfigOverrideSupplyCrateItems lines found' + (res.errors.length ? ' that could be read (' + res.errors[0] + ')' : ''));
    OV = { crates: res.crates }; await idb.set('ov', OV); build(); setStatus(); render();
    msg.textContent = res.crates.length + ' crate override' + (res.crates.length === 1 ? '' : 's') + ' loaded' + (res.errors.length ? '; ' + res.errors.length + ' line' + (res.errors.length === 1 ? '' : 's') + ' skipped (' + res.errors.slice(0, 3).join('; ') + (res.errors.length > 3 ? '; …' : '') + ')' : '') + '.';
    return true;
  } catch (e) { msg.textContent = 'Couldn\'t read those overrides: ' + e.message; return false; }
  finally { ovBusy = false; btns.forEach(b => b.disabled = false); }
}
$('fini').addEventListener('change', async () => {
  const f = $('fini').files[0]; if (!f) return;
  try { await loadOverrides(await fileText(f)); } catch (e) { $('finimsg').textContent = 'Couldn\'t read that file: ' + e.message; }
  $('fini').value = '';
});
$('pasteini').addEventListener('click', async () => {
  const t = $('pastetxt').value; if (!t.trim()) { $('finimsg').textContent = 'Paste your override lines into the box first.'; return; }
  if (await loadOverrides(t)) $('pastetxt').value = '';
});
$('clearini').addEventListener('click', async () => { OV = null; await idb.del('ov'); build(); setStatus(); render(); $('finimsg').textContent = 'Overrides cleared.'; });

// ---------- installable app (only when hosted on a website) ----------
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install').hidden = false; });
$('install').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; $('install').hidden = true; });
window.addEventListener('appinstalled', () => { $('install').hidden = true; });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} }

// ---------- boot ----------
(async () => {
  try {
    let snapRaw = window.ASA_DATA;
    if (!snapRaw) { const r = await fetch('data.json'); if (!r.ok) throw new Error('HTTP ' + r.status); snapRaw = await r.json(); }
    const cached = await idb.get('live');
    const ov = await idb.get('ov'); if (ov && ov.crates) OV = ov;
    SNAP = snapRaw;
    RAW = (cached && cached.raw && cached.raw.ts > snapRaw.ts) ? cached.raw : snapRaw;
    build(); renderChips(); setStatus();
    if (!fromHash()) render();
    const last = store.get('lastCheck', 0);
    if (Date.now() - last > 12 * 3600e3) liveCheck(false);
  } catch (e) { $('status').textContent = 'Couldn\'t load loot data: ' + e.message; }
})();
}
