// 保存・読み込み・データの検査と移行
import { EX, CATS, BASE } from './data.js';

export const KEY = 'thursday-menu:data';
const OLD_KEY = 'thuMenu';
export const VERSION = 1;

const MODES = ['circ', 'list', 'rest'];
const ids = new Set(EX.map(e => e.id));
const catIds = new Set(CATS.map(c => c[0]));

const int = (v, lo, hi, def) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def;
};
const str = (v, def, max = 200) => (typeof v === 'string' ? v.slice(0, max) : def);

// 1つの枠を、初期値をもとに検査して作り直す
// 数値が範囲外のときは端の値に寄せ、数値でないときは初期値にする
function cleanBlock(saved, base) {
  const b = JSON.parse(JSON.stringify(base));
  if (!saved || typeof saved !== 'object') { b.items = []; return b; }
  b.dur = int(saved.dur, 1, 60, base.dur);
  b.mode = MODES.includes(saved.mode) ? saved.mode : base.mode;
  b.w = int(saved.w, 0, 600, base.w ?? 20);
  b.r = int(saved.r, 0, 600, base.r ?? 10);
  b.n = int(saved.n, 1, 600, base.n ?? 2);
  b.rr = int(saved.rr, 0, 600, base.rr ?? 60);
  b.items = Array.isArray(saved.items)
    ? saved.items
        .filter(i => i && typeof i === 'object' && ids.has(i.id))
        .map(i => ({ id: i.id, note: str(i.note, EX.find(e => e.id === i.id).dose) }))
    : [];
  return b;
}

// どんな形のデータが来ても、正しい形の状態を返す
export function sanitize(raw, fallback) {
  const st = JSON.parse(JSON.stringify(fallback));
  if (!raw || typeof raw !== 'object') return st;
  st.ppl = int(raw.ppl, 1, 20, st.ppl);
  if (typeof raw.act === 'string' && BASE.some(b => b.k === raw.act)) st.act = raw.act;
  if (typeof raw.cat === 'string' && catIds.has(raw.cat)) st.cat = raw.cat;
  // blocks が配列でなければ、初期値（fallback の枠）をそのまま使う
  if (!Array.isArray(raw.blocks)) return st;
  st.blocks = BASE.map(base => {
    const def = st.blocks.find(x => x.k === base.k) || { ...base, items: [] };
    const saved = raw.blocks.find(s => s && s.k === base.k);
    return saved ? cleanBlock(saved, base) : def;
  });
  return st;
}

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
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ppl: st.ppl, act: st.act, cat: st.cat, blocks: st.blocks }));
  } catch (e) { /* 保存できない環境では何もしない */ }
}

export function clearAll() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch (e) { /* noop */ }
}
