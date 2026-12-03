// 保存・読み込み・データの検査と移行
import { EX, CATS, TYPES, HRS, LEGACY, WARMUP, FLAGS } from './data.js';

export const KEY = 'thursday-menu:data';
const OLD_KEY = 'thuMenu';
export const VERSION = 3;
export const MAX_BLOCKS = 20;
export const MAX_CUSTOM = 300;

const MODES = ['circ', 'list', 'rest'];
const builtinIds = new Set(EX.map(e => e.id));
const catIds = new Set(CATS.map(c => c[0]));
// 自分で追加した種目の ID（u- で始まる）。削除済みでもメニューには「（削除された種目）」として残す
export const isUserId = id => typeof id === 'string' && /^u-[a-z0-9]{4,40}$/i.test(id);
const okId = id => builtinIds.has(id) || isUserId(id);
// 種目の目安（初期の「目安」の文字）を引く。sanitize の中で自作種目も引けるように差し替える
let doseOf = id => (EX.find(e => e.id === id) || {}).dose || '';
const dose = id => doseOf(id);

// 種目1つを検査する（自作・初期の種目の編集で共通）。合わない項目は def の値にする
export function cleanEx(raw, def) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const nm = str(r.nm, '', 60).trim();
  const e = {
    nm: nm || def.nm,
    cat: catIds.has(r.cat) ? r.cat : def.cat,
    tg: str(r.tg, def.tg, 100),
    tp: str(r.tp, def.tp, 100),
    dose: str(r.dose, def.dose, 100),
    hr: int(r.hr, 1, 3, def.hr)
  };
  for (const [f] of FLAGS) e[f] = typeof r[f] === 'boolean' ? r[f] : !!def[f];
  return e;
}
const BLANK = { nm: '（名前なし）', cat: 'whole', tg: '', tp: '', dose: '', hr: 2, jump: false, throw: false, cue: false, equip: false, backNG: false };

// 種目の追加・編集・非表示のデータを検査する
export function cleanLib(raw) {
  const lib = { custom: [], over: {}, hidden: [] };
  if (!raw || typeof raw !== 'object') return lib;
  const seen = new Set();
  if (Array.isArray(raw.custom)) {
    for (const c of raw.custom) {
      if (!c || typeof c !== 'object' || !isUserId(c.id) || seen.has(c.id)) continue;
      if (lib.custom.length >= MAX_CUSTOM) break;
      seen.add(c.id);
      lib.custom.push({ id: c.id, ...cleanEx(c, BLANK) });
    }
  }
  if (raw.over && typeof raw.over === 'object' && !Array.isArray(raw.over)) {
    for (const e of EX) {
      if (raw.over[e.id] && typeof raw.over[e.id] === 'object') lib.over[e.id] = cleanEx(raw.over[e.id], e);
    }
  }
  if (Array.isArray(raw.hidden)) lib.hidden = [...new Set(raw.hidden.filter(id => builtinIds.has(id)))];
  return lib;
}

const int = (v, lo, hi, def) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def;
};
const str = (v, def, max = 200) => (typeof v === 'string' ? v.slice(0, max) : def);

// 枠の識別子（作るときに1回だけ発行する）
export const newKey = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// 種類のテンプレートから、新しい枠を作る
export function fromTemplate(type, nm) {
  const t = TYPES[type] || TYPES.free;
  const b = { k: newKey(), type: TYPES[type] ? type : 'free', nm: nm || t.nm, dur: t.dur, mode: t.mode, hr: t.hr, cat: t.cat,
    w: t.w ?? 20, r: t.r ?? 10, n: t.n ?? 2, rr: t.rr ?? 60, items: [] };
  return b;
}

export const warmupBlock = () => {
  const b = fromTemplate('warmup'); b.k = 'w';
  b.items = WARMUP.map(id => ({ id, note: dose(id) }));
  return b;
};

// 1つの枠を検査して作り直す。合わない項目はテンプレートの値にする
function cleanBlock(saved, type) {
  const t = TYPES[type];
  const nm = str(saved.nm, '', 40).replace(/^[①-⑳]\s*/, '').trim();
  const b = {
    k: '', type, nm: nm || t.nm,
    dur: int(saved.dur, 1, 60, t.dur),
    mode: MODES.includes(saved.mode) ? saved.mode : t.mode,
    hr: HRS.includes(saved.hr) ? saved.hr : t.hr,
    cat: catIds.has(saved.cat) ? saved.cat : t.cat,
    w: int(saved.w, 0, 600, t.w ?? 20),
    r: int(saved.r, 0, 600, t.r ?? 10),
    n: int(saved.n, 1, 600, t.n ?? 2),
    rr: int(saved.rr, 0, 600, t.rr ?? 60),
    items: Array.isArray(saved.items)
      ? saved.items
          .filter(i => i && typeof i === 'object' && okId(i.id))
          .slice(0, 40)
          .map(i => ({ id: i.id, note: str(i.note, dose(i.id)) }))
      : []
  };
  if (type === 'warmup') b.mode = 'list'; // ウォームアップはモードを変えられない
  return b;
}

// 枠の一覧を検査する。ウォームアップは必ず先頭に1つだけ
function cleanBlocks(list, legacy) {
  const seen = new Set();
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    let type, nm = s.nm;
    if (legacy) {
      const m = LEGACY[s.k];
      if (!m) continue;
      type = m.type; nm = m.nm;
    } else {
      type = TYPES[s.type] ? s.type : 'free';
    }
    const b = cleanBlock({ ...s, nm }, type);
    let k = typeof s.k === 'string' && /^[\w-]{1,40}$/.test(s.k) ? s.k : '';
    if (legacy) k = type === 'warmup' ? 'w' : 'm' + s.k;
    if (!k || seen.has(k)) k = newKey();
    seen.add(k); b.k = k;
    out.push(b);
  }
  // ウォームアップを先頭に。2つ目以降は自由枠にする（中身は残す）
  const wi = out.findIndex(b => b.type === 'warmup');
  let warm;
  if (wi >= 0) warm = out.splice(wi, 1)[0];
  else { warm = warmupBlock(); if (seen.has(warm.k)) warm.k = newKey(); }
  out.forEach(b => { if (b.type === 'warmup') { b.type = 'free'; } });
  return [warm, ...out].slice(0, MAX_BLOCKS);
}

// どんな形のデータが来ても、正しい形の状態を返す
export function sanitize(raw, fallback) {
  const st = JSON.parse(JSON.stringify(fallback));
  st.lib = cleanLib(st.lib);
  doseOf = id => (EX.find(e => e.id === id) || {}).dose || '';
  if (!raw || typeof raw !== 'object') return st;
  st.ppl = int(raw.ppl, 1, 20, st.ppl);
  if (typeof raw.cat === 'string' && catIds.has(raw.cat)) st.cat = raw.cat;
  // 種目の追加・編集（version 3 から。なければ空）
  st.lib = cleanLib(raw.lib);
  const cd = Object.fromEntries(st.lib.custom.map(c => [c.id, c.dose]));
  doseOf = id => cd[id] ?? (st.lib.over[id] || EX.find(e => e.id === id) || {}).dose ?? '';
  if (Array.isArray(raw.blocks) && raw.blocks.length) {
    // version 2 より前（段階1・土台）のデータは、k='1'〜'7' の7枠
    const legacy = !(Number(raw.version) >= 2);
    const blocks = cleanBlocks(raw.blocks, legacy);
    if (blocks.length) st.blocks = blocks;
    if (typeof raw.act === 'string') {
      const a = legacy ? (raw.act === '1' ? 'w' : 'm' + raw.act) : raw.act;
      st.act = a;
    }
  }
  if (!st.blocks.some(b => b.k === st.act)) st.act = (st.blocks[1] || st.blocks[0]).k;
  return st;
}

// 書き出す形（保存・JSON のコピーで共通）
export const toJSON = st => ({ version: VERSION, ppl: st.ppl, act: st.act, cat: st.cat, blocks: st.blocks, lib: st.lib });

export function load(fallback) {
  let raw = null;
  try {
    const s = localStorage.getItem(KEY);
    if (s) raw = JSON.parse(s);
    else {
      // 古いキー（土台の index.html）からの移行
      const o = localStorage.getItem(OLD_KEY);
      if (o) raw = JSON.parse(o);
    }
  } catch (e) { raw = null; }
  return sanitize(raw, fallback);
}

export function save(st) {
  try {
    localStorage.setItem(KEY, JSON.stringify(toJSON(st)));
  } catch (e) { /* 保存できない環境では何もしない */ }
}

export function clearAll() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch (e) { /* noop */ }
}
