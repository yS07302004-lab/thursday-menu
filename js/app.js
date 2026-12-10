// 画面と操作
import { EX, CATS, TYPES, BASE, PRE, SETS, WARMUP, COOL, CAUTIONS, FLAGS, HOW } from './data.js';
import { load, save as saveData, clearAll, sanitize, toJSON, fromTemplate, cleanEx, VERSION, MAX_BLOCKS, MAX_CUSTOM } from './storage.js';

const NUMS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const MISSING = { id: '', nm: '（削除された種目）', cat: '', hr: 0, tg: '', tp: '', dose: '', jump: false, throw: false, cue: false, equip: false, backNG: false, missing: true };
const CATNAME = Object.fromEntries(CATS);

// 種目の一覧：最初から入っている種目（編集を反映）＋自分で追加した種目
let BY = {}, LIST = [];
function rebuild(lib) {
  BY = {};
  for (const e of EX) {
    const o = lib.over[e.id];
    BY[e.id] = { ...e, ...(o || {}), id: e.id, builtin: true, edited: !!o, hidden: lib.hidden.includes(e.id) };
  }
  for (const c of lib.custom) BY[c.id] = { ...c, builtin: false, edited: false, hidden: false };
  LIST = Object.values(BY);
}
const EMPTY_LIB = { custom: [], over: {}, hidden: [] };
rebuild(EMPTY_LIB);

// 種目の参照は必ずここを通す（非表示の種目も引ける。削除された種目は MISSING）
const getEx = id => BY[id] || MISSING;
const flag = (id, f) => !!getEx(id)[f];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const mmss = s => Math.floor(s / 60) + ':' + pad(Math.round(s % 60));
const stars = n => { const k = Math.max(0, Math.min(3, Math.round(Number(n)) || 0)); return '★'.repeat(k) + '☆'.repeat(3 - k); };
const item = id => ({ id, note: getEx(id).dose });
const no = i => NUMS[i] || String(i + 1);
const isWarm = b => b.type === 'warmup';

// A/B/C週を、今の枠構成に入れる。枠の長さ・モード・秒数は変えない
// 戻り値：入れられなかった種目の一覧
function applyWeek(blocks, p) {
  const pre = PRE[p] || {};
  const cnt = {};
  for (const b of blocks) {
    if (isWarm(b)) continue;
    if (b.type === 'cooldown') { b.items = COOL.map(item); continue; }
    const lists = pre[b.type];
    if (!lists) continue;
    const i = cnt[b.type] = (cnt[b.type] || 0);
    cnt[b.type]++;
    if (lists[i]) b.items = lists[i].map(item);
  }
  const left = [];
  for (const [type, lists] of Object.entries(pre)) {
    for (let i = cnt[type] || 0; i < lists.length; i++) {
      left.push({ where: TYPES[type].label + 'の' + (i + 1) + 'つ目', names: lists[i].map(id => getEx(id).nm) });
    }
  }
  return left;
}

function initialBlocks() {
  // サーキット以外の枠にも秒数を持たせる（あとでサーキットに切り替えたとき用）
  const blocks = JSON.parse(JSON.stringify(BASE)).map(b => ({ w: 20, r: 10, n: 2, rr: 60, ...b, items: [] }));
  blocks[0].items = WARMUP.map(item);
  applyWeek(blocks, 'A');
  return blocks;
}

const INITIAL = { ppl: 6, act: 'c1', cat: 'lower', blocks: initialBlocks(), lib: EMPTY_LIB };
let st = load(INITIAL);
rebuild(st.lib);
st.date = today();   // 日付は起動のたびに今日
st.back = false;     // 腰痛チェックは起動のたびにオフ

const hist = [];
const save = () => saveData(st);
const push = () => { hist.push(JSON.stringify(st.blocks)); if (hist.length > 40) hist.shift(); };
let tt;
const toast = m => {
  const t = $('toast');
  // ダイアログを開いているときは、ダイアログの中に出す（背景の後ろに隠れないように）
  const d = document.querySelector('dialog[open]') || document.body;
  if (t.parentElement !== d) d.appendChild(t);
  t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1400); };
const blk = k => st.blocks.find(b => b.k === k) || st.blocks[0];
const idx = k => Math.max(0, st.blocks.findIndex(b => b.k === k));
const label = b => no(idx(b.k)) + esc(b.nm);

function work(b) {
  const n = b.items.length;
  if (b.mode !== 'circ' || !n) return 0;
  return b.n * n * (b.w + b.r) + (b.n - 1) * b.rr;
}

function warns(b) {
  const w = [];
  if (b.mode === 'rest') return w;
  if (b.mode === 'circ') {
    const J = b.items.map(i => flag(i.id, 'jump'));
    const jc = J.filter(Boolean).length;
    if (jc > 2) w.push('ジャンプ系が' + jc + '種目あります（目安は2種目まで）');
    if (J.some((v, i) => v && J[i + 1])) w.push('ジャンプ系が続けて並んでいます');
    // 周回のつなぎ目（最後の種目→次の周の最初の種目）
    else if (b.n > 1 && J.length > 2 && J[0] && J[J.length - 1]) w.push('周回のつなぎ目（最後→最初）でジャンプ系が続きます');
    if (b.items.some(i => flag(i.id, 'cue'))) w.push('指導者の合図が必要な種目が入っています（アジリティ・フィニッシャー向き）');
    if (b.items.some(i => flag(i.id, 'equip'))) w.push('器具種目は、指導者がつくステーションだけにしてください');
    const s = work(b);
    if (s > b.dur * 60) w.push('運動時間が枠を' + mmss(s - b.dur * 60) + '超えています');
  }
  if (b.items.some(i => flag(i.id, 'throw'))) w.push('投げる種目：同じ向きに投げ、線を交差させない');
  if (st.back && b.items.some(i => flag(i.id, 'backNG'))) w.push('腰に痛みのある子は、印（腰痛NG）の種目を別の種目に替えてください');
  return w;
}

function strip() {
  const tot = st.blocks.reduce((a, b) => a + b.dur, 0);
  $('strip').innerHTML = st.blocks.map((b, i) =>
    `<div class="seg${b.k === st.act ? ' on' : ''}${b.mode === 'rest' ? ' rest' : ''}" role="tab" tabindex="0" aria-selected="${b.k === st.act}" data-k="${esc(b.k)}" style="flex:${Number(b.dur)} 1 0"><b>${esc(b.nm)}</b><span>${no(i)} ${Number(b.dur)}分</span></div>`
  ).join('');
  const on = $('strip').querySelector('.seg.on');
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const ok = tot === 75;
  $('total').innerHTML = `合計 <b>${tot}分</b> ／ 予定 75分 ${ok ? '' : `<span class="bad">予定との差 ${tot > 75 ? '+' : ''}${tot - 75}分</span>`}`;
  const p = st.ppl, h2 = Math.ceil(p / 2);
  const txt = p <= 3 ? p + 'か所（1人1か所）' : p <= 8 ? p + 'か所（1人1か所）か' + h2 + 'か所（2人1組）' : h2 + 'か所（2人1組）';
  $('hint').textContent = p + '人なら：' + txt;
}

function startOf(k) { let t = 0; for (const b of st.blocks) { if (b.k === k) return t; t += b.dur; } return t; }

function editor() {
  const b = blk(st.act);
  const i = idx(b.k);
  const s = startOf(b.k);
  const W = warns(b);
  const sec = work(b);
  const warm = isWarm(b);
  let h = `<div class="ed-h"><h2>${label(b)}</h2><span class="when">${s}–${s + b.dur}分</span></div>`;
  if (warm) {
    h += `<p class="info">固定の枠です（いつも先頭）。長さと各種目の目安は変えられます。</p>`;
  } else {
    h += `<div class="bops"><label class="bnm">名前<input id="bname" data-nm="1" maxlength="40" value="${esc(b.nm)}"></label>
<div class="acts"><button data-bm="up" aria-label="枠を前へ"${i <= 1 ? ' disabled' : ''}>↑</button><button data-bm="down" aria-label="枠を後ろへ"${i >= st.blocks.length - 1 ? ' disabled' : ''}>↓</button><button data-bm="del" class="del" aria-label="枠を削除">削除</button></div></div>`;
  }
  h += `<div class="step" style="margin-top:6px"><span style="margin-right:6px">枠の長さ</span><button data-a="dur-" aria-label="枠を短く">−</button><output>${Number(b.dur)}分</output><button data-a="dur+" aria-label="枠を長く">＋</button></div>`;
  if (!warm) h += `<div class="modes">${[['circ', 'サーキット'], ['list', '種目リスト'], ['rest', '休憩']].map(m => `<button data-m="${m[0]}" class="${b.mode === m[0] ? 'on' : ''}">${m[1]}</button>`).join('')}</div>`;
  else h += `<div style="height:12px"></div>`;
  if (b.mode === 'circ') {
    h += `<div class="params">${[['w', '動く（秒）'], ['r', '移動（秒）'], ['n', '周回数'], ['rr', '周の間の休憩（秒）']].map(p => `<label>${p[1]}<input type="number" inputmode="numeric" min="0" max="600" id="p-${p[0]}" data-p="${p[0]}" value="${Number(b[p[0]])}"></label>`).join('')}</div>
<div class="calc">1周 ${mmss(b.items.length * (b.w + b.r))} × ${b.n}周${b.n > 1 ? ` ＋ 周間休憩 ${mmss(b.rr)}×${b.n - 1}` : ''} → 運動 <strong>${mmss(sec)}</strong> ／ 枠 ${b.dur}:00 ${sec <= b.dur * 60 && b.items.length ? `→ 説明・デモに ${mmss(b.dur * 60 - sec)}` : ''}</div>`;
  }
  if (b.mode === 'rest') h += `<div class="calc">給水・休憩の枠です。フォームの声かけと次の説明に使います。</div>`;
  h += W.map(x => `<p class="warn">！ ${esc(x)}</p>`).join('');
  const nI = b.items.length;
  if (b.mode === 'circ' && nI && st.ppl > nI && st.ppl % nI) h += `<p class="info">${st.ppl}人で${nI}か所なので、1か所の人数が少しばらつきます</p>`;
  if (b.mode !== 'rest') {
    h += nI ? `<ol class="items">${b.items.map((it, n) => {
      const e = getEx(it.id);
      const ng = st.back && e.backNG ? ' <i class="ngt">腰痛NG</i>' : '';
      const body = b.mode === 'circ'
        ? `<small>${Number(b.w)}秒・${esc(e.tp)}</small>`
        : `<input aria-label="${esc(e.nm)}の目安" data-n="${n}" value="${esc(it.note)}">`;
      return `<li><span class="num">${n + 1}</span><div class="it"><b>${esc(e.nm)}${ng}</b>${body}</div><div class="acts"><button data-u="${n}" aria-label="上へ">↑</button><button data-d="${n}" aria-label="下へ">↓</button><button data-x="${n}" aria-label="外す">×</button></div></li>`;
    }).join('')}</ol>` : `<div class="empty">右（スマホでは下）の種目をタップすると、ここに入ります</div>`;
  }
  $('editor').innerHTML = h;
}

function cats() { $('cats').innerHTML = `<button data-c="all" class="${st.cat === 'all' ? 'on' : ''}">すべて</button>` + CATS.map(c => `<button data-c="${esc(c[0])}" class="${st.cat === c[0] ? 'on' : ''}">${esc(c[1])}</button>`).join(''); }

function box() {
  const b = blk(st.act);
  const used = b.items.map(i => i.id);
  const isAll = st.cat === 'all';
  const list = LIST.filter(e => (isAll || e.cat === st.cat) && !e.hidden);
  if (!list.length) { $('box').innerHTML = `<div class="empty">このカテゴリに表示する種目がありません（「種目を管理」で追加・表示できます）</div>`; return; }
  // 「すべて」のときは、カテゴリの見出しを入れて並べる
  const order = Object.fromEntries(CATS.map((c, i) => [c[0], i]));
  if (isAll) list.sort((a, b) => (order[a.cat] ?? 99) - (order[b.cat] ?? 99));
  let last = null;
  $('box').innerHTML = list.map(e => {
    const head = isAll && e.cat !== last ? `<h3 class="cathead">${esc(CATNAME[e.cat] || 'その他')}</h3>` : '';
    last = e.cat;
    const ng = st.back && e.backNG;
    const badges = [e.jump ? 'ジャンプ' : '', e.throw ? '投げる' : '', e.cue ? '指導者の合図' : '', e.equip ? '器具' : '', !e.builtin ? '自作' : '', used.includes(e.id) ? '追加済' : ''].filter(Boolean);
    return head + `<button class="card${b.mode === 'rest' ? ' dim' : ''}" data-e="${esc(e.id)}"><span class="nm">${esc(e.nm)}<span class="how" data-how="${esc(e.id)}">やり方</span></span><span class="tg">${esc(e.tg)} <span class="hr" aria-label="心拍${Number(e.hr)}">${stars(e.hr)}</span></span>${e.tp ? `<span class="tp">${esc(e.tp)}</span>` : ''}<span class="bd"><i>${esc(e.dose)}</i>${badges.map(x => `<i>${x}</i>`).join('')}${ng ? '<i class="ng">腰痛NG</i>' : ''}</span></button>`;
  }).join('');
}

function rows() {
  let t = 0;
  return st.blocks.map((b, k) => {
    const s = t; t += b.dur;
    let c;
    if (b.mode === 'rest') c = '給水・休憩';
    else if (!b.items.length) c = '（未設定）';
    else if (b.mode === 'circ') c = b.items.map((i, n) => (n + 1) + '. ' + getEx(i.id).nm).join(' / ') + `\n各${b.w}秒（移動${b.r}秒）×${b.n}周、周の間${b.rr}秒`;
    else c = b.items.map(i => getEx(i.id).nm + '（' + i.note + '）').join(' / ');
    return { time: s + '–' + t + '分', no: no(k), nm: b.nm, c, hr: b.hr };
  });
}

function out() {
  $('out').innerHTML = rows().map(r => `<tr><td class="t">${esc(r.time)}</td><td><span class="bn">${esc(r.no)}</span><span class="bl">${esc(r.nm)}</span></td><td style="white-space:pre-line">${esc(r.c)}</td><td style="white-space:nowrap">${esc(r.hr)}</td></tr>`).join('');
  $('cautions').innerHTML = CAUTIONS.map(c => `<li>${esc(c)}</li>`).join('');
}

function all() {
  $('date').value = st.date;
  $('ppl').textContent = st.ppl + '人';
  $('back').checked = st.back;
  strip(); editor(); cats(); box(); out(); save();
}

// 読み込めなかった種目などを、帯の下に出す
function notice(html) {
  const n = $('notice');
  if (!html) { n.hidden = true; n.innerHTML = ''; return; }
  n.innerHTML = html + '<button id="closeNotice" class="ghost">閉じる</button>';
  n.hidden = false;
}

// ---- 操作 ----
$('strip').addEventListener('click', e => {
  const s = e.target.closest('.seg'); if (!s) return;
  st.act = s.dataset.k;
  st.cat = blk(st.act).cat || st.cat;
  all();
});
$('strip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); } });
$('pm').onclick = () => { st.ppl = Math.max(1, st.ppl - 1); all(); };
$('pp').onclick = () => { st.ppl = Math.min(20, st.ppl + 1); all(); };
$('date').onchange = e => { st.date = e.target.value; };
$('back').onchange = e => { st.back = e.target.checked; all(); };
function loadWeek(p) {
  push();
  const left = applyWeek(st.blocks, p);
  all();
  if (left.length) {
    notice(`<b>${esc(p)}週のうち、入れる枠がなかった種目</b><ul>${left.map(l => `<li>${esc(l.where)}：${esc(l.names.join(' / '))}</li>`).join('')}</ul>`);
    toast(p + '週を読み込みました（入らなかった種目あり）');
  } else { notice(''); toast(p + '週を読み込みました'); }
}
document.querySelectorAll('button[data-p]').forEach(b => { b.onclick = () => loadWeek(b.dataset.p); });
// 枠構成ごと読み込む（ウォームアップの枠はそのまま残す・元に戻せる）
function loadSet(key) {
    const set = SETS[key]; if (!set) return;
    push();
    const warm = st.blocks.find(isWarm);
    const rest = set.blocks.map(t => {
      const nb = fromTemplate(t.type, t.nm);
      Object.assign(nb, { dur: t.dur, mode: t.mode, hr: t.hr, cat: t.cat });
      for (const f of ['w', 'r', 'n', 'rr']) if (t[f] != null) nb[f] = t[f];
      nb.items = t.items.map(([id, note]) => ({ id, note: note ?? getEx(id).dose }));
      return nb;
    });
    st.blocks = warm ? [warm, ...rest] : rest;
    st.act = (st.blocks[1] || st.blocks[0]).k; st.cat = blk(st.act).cat || st.cat;
    all();
    notice(`<b>${esc(set.label)}</b><p style="margin:4px 0 0">${esc(set.note)}</p>`);
    toast('読み込みました（元に戻せます）');
}
document.querySelectorAll('button[data-set]').forEach(b => { b.onclick = () => loadSet(b.dataset.set); });

// ---- やり方 ----
function showHow(id) {
  const e = getEx(id);
  const steps = (!e.edited && HOW[id]) || null;
  $('howBody').innerHTML = `<h2>${esc(e.nm)}</h2>`
    + (steps ? `<ol class="howlist">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '')
    + (e.tp ? `<p><b>ポイント</b>：${esc(e.tp)}</p>` : '')
    + (e.dose ? `<p><b>目安</b>：${esc(e.dose)}</p>` : '')
    + (e.tg ? `<p class="setnote">主な標的：${esc(e.tg)}</p>` : '')
    + (!steps && !e.tp ? '<p>やり方の説明はまだありません。</p>' : '');
  const d = $('how'); if (d.showModal) d.showModal(); else d.setAttribute('open', '');
}
$('closeHow').onclick = () => { const d = $('how'); if (d.close) d.close(); else d.removeAttribute('open'); };
document.addEventListener('click', e => {
  const h = e.target.closest('[data-how]'); if (!h) return;
  e.preventDefault(); e.stopImmediatePropagation(); showHow(h.dataset.how);
}, true);

// ---- 一覧で見る ----
const openDlg = d => { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
const shutDlg = d => { if (d.close) d.close(); else d.removeAttribute('open'); };
const exNames = ids => ids.map(id => esc(getEx(id).nm)).join(' / ');

// 指導中に見る全画面のメニュー
$('openView').onclick = () => {
  $('viewBody').innerHTML = `<p class="vmeta">${esc(st.date)}　${esc(st.ppl)}人</p>` + rows().map((r, i) =>
    { const b = st.blocks[i];
      const c = (b.mode === 'rest' || !b.items.length) ? esc(r.c)
        : b.items.map((it, n) => `<button class="vitem" data-how="${esc(it.id)}">${b.mode === 'circ' ? (n + 1) + '. ' : ''}${esc(getEx(it.id).nm)}${b.mode !== 'circ' && it.note ? `<small>（${esc(it.note)}）</small>` : ''}<span class="how">やり方</span></button>`).join('')
          + (b.mode === 'circ' ? `<div class="vsub">各${b.w}秒（移動${b.r}秒）×${b.n}周、周の間${b.rr}秒</div>` : '');
      return `<div class="vrow"><div class="vtime">${esc(r.time)}</div><div class="vname"><span class="bn">${esc(r.no)}</span>${esc(r.nm)}<span class="vhr">心拍${esc(r.hr)}</span></div><div class="vc">${c}</div></div>`; }).join('')
    + `<ul class="cautions">${CAUTIONS.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`;
  openDlg($('view'));
};
$('closeView').onclick = () => shutDlg($('view'));

// 読み込めるメニューの一覧
$('openSets').onclick = () => {
  const weeks = Object.entries(PRE).map(([p, pre]) => {
    const lines = Object.entries(pre).flatMap(([type, lists]) => lists.map((ids, i) =>
      `<li><b>${esc(TYPES[type].label)}${lists.length > 1 ? (i + 1) : ''}</b>：${exNames(ids)}</li>`));
    return `<div class="setcard"><div class="seth"><h3>${esc(p)}週</h3><button data-lp="${esc(p)}">読み込む</button></div><p class="setnote">今の枠構成のまま、同じ種類の枠に種目を入れます。</p><ul>${lines.join('')}</ul></div>`;
  });
  const sets = Object.entries(SETS).map(([key, set]) => {
    let t = 10;
    const lines = set.blocks.map(b => { const s = t; t += b.dur;
      return `<li><b>${s}–${t}分 ${esc(b.nm)}</b>${b.items.length ? '：' + exNames(b.items.map(x => x[0])) : ''}</li>`; });
    return `<div class="setcard"><div class="seth"><h3>${esc(set.label)}</h3><button data-ls="${esc(key)}">読み込む</button></div><p class="setnote">枠構成ごと入れ替えます（ウォームアップ0–10分はそのまま）。${esc(set.note)}</p><ul>${lines.join('')}</ul></div>`;
  });
  $('setsBody').innerHTML = sets.join('') + weeks.join('');
  openDlg($('sets'));
};
$('closeSets').onclick = () => shutDlg($('sets'));
$('setsBody').addEventListener('click', e => {
  const w = e.target.closest('[data-lp]'), s = e.target.closest('[data-ls]');
  if (!w && !s) return;
  shutDlg($('sets'));
  if (w) loadWeek(w.dataset.lp); else loadSet(s.dataset.ls);
});
$('notice').addEventListener('click', e => { if (e.target.id === 'closeNotice') notice(''); });
$('undo').onclick = () => { const h = hist.pop(); if (!h) { toast('戻せる操作がありません'); return; } st.blocks = JSON.parse(h);
  // 選んでいた枠が戻した結果なくなったときは、近い枠を選び直す
  if (!st.blocks.some(b => b.k === st.act)) { st.act = (st.blocks[1] || st.blocks[0]).k; st.cat = blk(st.act).cat || st.cat; }
  all(); toast('元に戻しました'); };
$('clear').onclick = () => { push(); st.blocks.forEach(b => { if (!isWarm(b)) b.items = []; }); all(); toast('全部外しました（ウォームアップは残します・元に戻せます）'); };

// 枠の追加：選んでいる枠のすぐ後ろに入れる
$('addType').innerHTML = Object.entries(TYPES).filter(([t]) => t !== 'warmup').map(([t, v]) => `<option value="${esc(t)}">${esc(v.label)}</option>`).join('');
$('addBlock').onclick = () => {
  if (st.blocks.length >= MAX_BLOCKS) { toast('枠は' + MAX_BLOCKS + '個までです'); return; }
  const type = $('addType').value;
  let nm;
  if (type === 'circuit') {
    // まだ使っていない一番前の文字（A, B, C…）を付ける
    const names = new Set(st.blocks.map(b => b.nm));
    const L = [...'ABCDEFGHIJKLMNOPQRST'].find(c => !names.has('サーキット' + c));
    nm = 'サーキット' + (L || '');
  }
  const b = fromTemplate(type, nm);
  push();
  st.blocks.splice(Math.max(1, idx(st.act) + 1), 0, b);
  st.act = b.k; st.cat = b.cat;
  all(); toast(b.nm + 'を追加しました');
};

$('cats').addEventListener('click', e => { const c = e.target.closest('[data-c]'); if (!c) return; st.cat = c.dataset.c; cats(); box(); });
$('box').addEventListener('click', e => {
  const c = e.target.closest('[data-e]'); if (!c) return;
  const b = blk(st.act);
  if (b.mode === 'rest') { toast('休憩の枠には追加できません'); return; }
  push(); b.items.push(item(c.dataset.e)); toast(no(idx(b.k)) + b.nm + 'に追加'); all();
});
$('editor').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || t.disabled) return;
  const b = blk(st.act); const d = t.dataset;
  const i = idx(b.k);
  if (d.bm) {
    if (isWarm(b)) return;
    const L = st.blocks;
    if (d.bm === 'up') { if (i <= 1) return; push(); [L[i - 1], L[i]] = [L[i], L[i - 1]]; }
    else if (d.bm === 'down') { if (i >= L.length - 1) return; push(); [L[i + 1], L[i]] = [L[i], L[i + 1]]; }
    else if (d.bm === 'del') { push(); L.splice(i, 1); st.act = (L[i] || L[i - 1] || L[0]).k; st.cat = blk(st.act).cat || st.cat; toast(b.nm + 'を削除しました（元に戻せます）'); }
  }
  else if (d.a) { push(); b.dur = Math.max(1, Math.min(60, b.dur + (d.a === 'dur+' ? 1 : -1))); }
  else if (d.m) { if (isWarm(b)) return; push(); b.mode = d.m; if (d.m === 'circ') { b.w ??= 20; b.r ??= 10; b.n ??= 2; b.rr ??= 60; } }
  else if (d.x != null) { push(); b.items.splice(+d.x, 1); }
  else if (d.u != null) { const n = +d.u; if (n < 1) return; push(); [b.items[n - 1], b.items[n]] = [b.items[n], b.items[n - 1]]; }
  else if (d.d != null) { const n = +d.d; if (n >= b.items.length - 1) return; push(); [b.items[n + 1], b.items[n]] = [b.items[n], b.items[n + 1]]; }
  else return;
  all();
});
$('editor').addEventListener('change', e => {
  const t = e.target; const b = blk(st.act);
  if (t.dataset.p) {
    const x = parseInt(t.value, 10);
    if (isNaN(x)) { all(); return; }
    push(); b[t.dataset.p] = Math.max(t.dataset.p === 'n' ? 1 : 0, Math.min(600, x)); all();
  } else if (t.dataset.n != null) {
    push(); b.items[+t.dataset.n].note = t.value.slice(0, 200); out(); save();
  } else if (t.dataset.nm) {
    if (isWarm(b)) return;
    const v = t.value.trim().slice(0, 40);
    if (v === b.nm) return;
    push(); b.nm = v || TYPES[b.type].nm; all();
  }
});
$('copy').onclick = async () => {
  const txt = '木曜トレーニング ' + st.date + '（' + st.ppl + '人）\n'
    + rows().map(r => `■${r.time} ${r.no}${r.nm}［心拍${r.hr}］\n${r.c}`).join('\n')
    + '\n\n【注意】\n' + CAUTIONS.map(c => '・' + c).join('\n');
  try { await navigator.clipboard.writeText(txt); toast('コピーしました'); }
  catch (e) { toast('コピーできませんでした'); }
};

// ---- 設定 ----
const dlg = $('settings');
const closeDlg = () => dlg.close ? dlg.close() : dlg.removeAttribute('open');
$('openSettings').onclick = () => { $('confirmReset').hidden = true; $('json').value = ''; $('ver').textContent = 'データ形式 v' + VERSION; if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); };
$('closeSettings').onclick = closeDlg;
$('askReset').onclick = () => { $('confirmReset').hidden = false; };
$('noReset').onclick = () => { $('confirmReset').hidden = true; };
$('doReset').onclick = () => {
  clearAll();
  st = sanitize(null, INITIAL); st.date = today(); st.back = false;
  rebuild(st.lib);
  hist.length = 0;
  closeDlg(); notice('');
  all(); toast('初期状態に戻しました');
};
// データのバックアップ（JSON）
$('exportJson').onclick = async () => {
  const txt = JSON.stringify(toJSON(st));
  $('json').value = txt;
  try { await navigator.clipboard.writeText(txt); toast('データをコピーしました'); }
  catch (e) { $('json').select(); toast('下の欄の文字を選んでコピーしてください'); }
};
$('importJson').onclick = () => {
  const s = $('json').value.trim();
  if (!s) { toast('欄にデータを貼り付けてください'); return; }
  let raw;
  try { raw = JSON.parse(s); } catch (e) { toast('データの形が正しくありません'); return; }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) { toast('このアプリのデータではないようです'); return; }
  push();
  const next = sanitize(raw, INITIAL);
  st = { ...next, date: st.date, back: st.back };
  rebuild(st.lib);
  closeDlg(); notice('');
  all(); toast('データを読み込みました');
};

// ---- 種目を管理 ----
const mg = $('manage');
let editing = null; // 編集中の種目 ID（新規は ''）
const closeMg = () => mg.close ? mg.close() : mg.removeAttribute('open');
$('mCat').innerHTML = `<option value="">すべて</option>` + CATS.map(c => `<option value="${esc(c[0])}">${esc(c[1])}</option>`).join('');
$('fCat').innerHTML = CATS.map(c => `<option value="${esc(c[0])}">${esc(c[1])}</option>`).join('');
$('fFlags').innerHTML = FLAGS.map(([f, l]) => `<label><input type="checkbox" id="fl-${f}"> ${esc(l)}</label>`).join('');

function mList() {
  const c = $('mCat').value;
  const list = LIST.filter(e => !c || e.cat === c);
  $('mItems').innerHTML = list.map(e => {
    const tags = [!e.builtin ? '自作' : '', e.edited ? '編集済' : '', e.hidden ? '非表示' : ''].filter(Boolean);
    return `<li class="${e.hidden ? 'hid' : ''}"><div><b>${esc(e.nm)}</b><small>${esc(CATNAME[e.cat] || '')} ${stars(e.hr)}</small>${tags.map(t => `<i>${t}</i>`).join('')}</div><button data-ed="${esc(e.id)}">編集</button></li>`;
  }).join('') || '<li class="empty">種目がありません</li>';
}
function mShow(view) { $('mList').hidden = view !== 'list'; $('mForm').hidden = view !== 'form'; $('mConfirm').hidden = true; }
function mOpenForm(id) {
  editing = id;
  const e = id ? getEx(id) : { nm: '', cat: $('mCat').value || (st.cat !== 'all' ? st.cat : blk(st.act).cat) || 'whole', tg: '', tp: '', dose: '', hr: 2 };
  $('mTitle').textContent = id ? '種目を編集' : '新しい種目';
  $('fNm').value = e.nm; $('fCat').value = e.cat; $('fTg').value = e.tg; $('fTp').value = e.tp; $('fDose').value = e.dose; $('fHr').value = String(e.hr || 2);
  for (const [f] of FLAGS) $('fl-' + f).checked = !!e[f];
  const builtin = !!(id && e.builtin);
  $('fHide').hidden = !builtin; $('fHide').textContent = e.hidden ? '表示に戻す' : '非表示にする';
  $('fReset').hidden = !(builtin && e.edited);
  $('fDel').hidden = !(id && !e.builtin);
  $('fNote').textContent = builtin ? '最初から入っている種目です。削除はできませんが、非表示にできます（非表示でもA/B/C週では使われます）。' : '';
  mShow('form');
  $('fNm').focus();
}
function formValues() {
  const v = { nm: $('fNm').value, cat: $('fCat').value, tg: $('fTg').value, tp: $('fTp').value, dose: $('fDose').value, hr: Number($('fHr').value) };
  for (const [f] of FLAGS) v[f] = $('fl-' + f).checked;
  return v;
}
// 種目のデータが変わったあと：作り直して、画面と保存に反映する
function libChanged(msg) { rebuild(st.lib); all(); mList(); mShow('list'); if (msg) toast(msg); }

$('openManage').onclick = () => { $('mCat').value = st.cat === 'all' ? '' : st.cat; mList(); mShow('list'); if (mg.showModal) mg.showModal(); else mg.setAttribute('open', ''); };
$('mClose').onclick = closeMg;
$('mCat').onchange = mList;
$('mNew').onclick = () => {
  if (st.lib.custom.length >= MAX_CUSTOM) { toast('自分で追加できる種目は' + MAX_CUSTOM + '個までです'); return; }
  mOpenForm('');
};
$('mItems').addEventListener('click', e => { const b = e.target.closest('[data-ed]'); if (b) mOpenForm(b.dataset.ed); });
$('fCancel').onclick = () => mShow('list');
$('mForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = formValues();
  if (!v.nm.trim()) { toast('名前を入れてください'); $('fNm').focus(); return; }
  if (!editing) {
    // ID は作るときに1回だけ発行する
    const id = 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    st.lib.custom.push({ id, ...cleanEx(v, { ...v, hr: 2 }) });
    if (v.cat !== st.cat) st.cat = v.cat;
    if ($('mCat').value) $('mCat').value = v.cat; // 追加した種目が一覧に見えるように
    libChanged('「' + v.nm.trim() + '」を追加しました');
  } else if (!getEx(editing).builtin) {
    const i = st.lib.custom.findIndex(c => c.id === editing);
    if (i >= 0) st.lib.custom[i] = { id: editing, ...cleanEx(v, st.lib.custom[i]) };
    libChanged('保存しました');
  } else {
    const base = EX.find(x => x.id === editing);
    const o = cleanEx(v, base);
    // 初期値と同じなら、編集の記録を消す
    const same = Object.keys(o).every(k => o[k] === base[k]);
    if (same) delete st.lib.over[editing]; else st.lib.over[editing] = o;
    libChanged('保存しました');
  }
});
$('fHide').onclick = () => {
  const h = st.lib.hidden, i = h.indexOf(editing);
  if (i >= 0) h.splice(i, 1); else h.push(editing);
  libChanged(i >= 0 ? '表示に戻しました' : '非表示にしました（A/B/C週では使われます）');
};
$('fReset').onclick = () => { delete st.lib.over[editing]; libChanged('初期値に戻しました'); };
$('fDel').onclick = () => { $('mConfirm').hidden = false; };
$('fDelNo').onclick = () => { $('mConfirm').hidden = true; };
$('fDelYes').onclick = () => {
  st.lib.custom = st.lib.custom.filter(c => c.id !== editing);
  libChanged('削除しました（メニューに残っている分は「削除された種目」と出ます）');
};

all();

// ---- オフライン起動のための Service Worker ----
if ('serviceWorker' in navigator) {
  // 新しい版のサービスワーカーに切り替わったら、1回だけ読み直して新しい画面にする
  const had = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || reloaded) return;
    reloaded = true; location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then(r => r.update()).catch(() => {});
}
