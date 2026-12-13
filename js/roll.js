// ピアノロールと、その下のベロシティ/オートメーションのレーン
import { S, emit, on } from './state.js';
import { $, clamp, NAMES, FL, SCALES } from './util.js';
import { curSec, curTrack, td, secLen, spb, beatOf, snap, pushUndo, persist } from './model.js';
import { preview, getPos } from './engine.js';
import { presetOf } from './instruments.js';

export const HI = 96, LO = 24, ROWS = HI - LO + 1, RH = 16, RUL = 24, KW = 52;
const roll = $('#roll'), spacer = $('#spacer'), cv = $('#cv'), cx = cv.getContext('2d');
const lane = $('#lane'), lx = lane.getContext('2d');
let C = {};
const probe = document.createElement('i'); probe.style.display = 'none'; document.body.append(probe);
export function readC() { const cs = getComputedStyle(probe); for (const k of ['rowW', 'rowB', 'line', 'beat', 'bar', 'scale', 'root', 'panel', 'keyW', 'keyB', 'out', 'ink', 'mut', 'acc', 'sel']) { probe.style.color = `var(--c-${k})`; C[k] = cs.color; } }
const useFlat = () => S.song.scale === 'minor' ? [0, 2, 3, 5, 7, 8, 10].includes(S.song.key) : [1, 3, 5, 6, 8, 10].includes(S.song.key);
export const noteName = p => (useFlat() ? FL : NAMES)[p % 12] + (Math.floor(p / 12) - 1);
const notesOf = () => td(curSec(), curTrack()).notes;

export function sizeRoll() {
  const sec = curSec(); spacer.style.width = KW + secLen(sec) * S.cw + 'px'; spacer.style.height = RUL + ROWS * RH + 'px';
  const w = roll.clientWidth, h = roll.clientHeight, d = devicePixelRatio || 1;
  cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.width = w + 'px'; cv.style.height = h + 'px'; cx.setTransform(d, 0, 0, d, 0, 0);
  const lw = lane.clientWidth, lh = lane.clientHeight; lane.width = Math.round(lw * d); lane.height = Math.round(lh * d); lx.setTransform(d, 0, 0, d, 0, 0);
  draw();
}
function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
let ph = -1;
on('frame', p => { const sec = curSec(); ph = p && p.sec === sec.id ? p.s : -1; if (S.view === 'edit' && curTrack().type === 'synth') { if (S.follow && ph >= 0) { const vw = roll.clientWidth - KW, x = ph * S.cw; if (x < roll.scrollLeft || x > roll.scrollLeft + vw - 30) roll.scrollLeft = x - 20; } draw(); } });

export function draw() {
  if (S.view !== 'edit' || curTrack().type !== 'synth' || !cv.width) return;
  const sec = curSec(), w = roll.clientWidth, h = roll.clientHeight, sx = roll.scrollLeft, sy = roll.scrollTop, tot = secLen(sec), sc = SCALES[S.song.scale], cw = S.cw, bt = beatOf(sec), bar = spb(sec);
  cx.clearRect(0, 0, w, h);
  const r0 = Math.max(0, Math.floor(sy / RH)), r1 = Math.min(ROWS - 1, Math.ceil((sy + h) / RH));
  for (let r = r0; r <= r1; r++) {
    const p = HI - r, y = RUL + r * RH - sy, pc = p % 12, blk = [1, 3, 6, 8, 10].includes(pc), rel = (pc - S.song.key + 12) % 12;
    cx.fillStyle = blk ? C.rowB : C.rowW; cx.fillRect(KW, y, w - KW, RH);
    if (S.song.scale !== 'none' && sc.includes(rel)) { cx.fillStyle = rel === 0 ? C.root : C.scale; cx.fillRect(KW, y, w - KW, RH); }
    cx.fillStyle = pc === 0 ? C.beat : C.line; cx.fillRect(KW, y + RH - 1, w - KW, 1);
  }
  const s0 = Math.max(0, Math.floor(sx / cw)), s1 = Math.min(tot, Math.ceil((sx + w) / cw));
  for (let s = s0; s <= s1; s++) { const x = KW + s * cw - sx; cx.fillStyle = s % bar === 0 ? C.bar : s % bt === 0 ? C.beat : C.line; cx.fillRect(x, RUL, s % bar === 0 ? 2 : 1, h); }
  const endX = KW + tot * cw - sx; if (endX < w) { cx.fillStyle = C.out; cx.fillRect(endX, RUL, w - endX, h); }
  const cur = curTrack();
  const drawNotes = (t, al, main) => {
    const ns = td(sec, t).notes; cx.globalAlpha = al; cx.textBaseline = 'middle';
    for (const n of ns) {
      const x = KW + (n.s + (n.o || 0)) * cw - sx, y = RUL + (HI - n.p) * RH - sy, W = n.l * cw;
      if (x + W < KW || x > w || y + RH < RUL || y > h || n.p > HI || n.p < LO) continue;
      cx.fillStyle = t.color; rr(cx, x + 1, y + 1, W - 2, RH - 2, 3); cx.fill();
      if (main) {
        if (S.selNotes.has(n)) { cx.strokeStyle = C.ink; cx.lineWidth = 2; cx.stroke(); }
        const vh = Math.max(2, (RH - 6) * (n.v ?? .8)); cx.fillStyle = 'rgba(27,24,32,.28)'; cx.fillRect(x + 2, y + RH - 2 - vh, 2, vh);
        const label = S.lyric ? (n.ly || '') : (W > 30 ? noteName(n.p) : '');
        if (label) { cx.font = S.lyric ? '700 11px "Zen Kaku Gothic New",sans-serif' : '700 10px "Zen Kaku Gothic New",sans-serif'; cx.fillStyle = '#1b1820'; cx.fillText(label, x + 7, y + RH / 2 + .5, Math.max(10, W - 10)); }
        cx.fillStyle = 'rgba(27,24,32,.35)'; cx.fillRect(x + W - 5, y + 4, 2, RH - 8);
      }
    }
    cx.globalAlpha = 1;
  };
  for (const t of S.song.tracks) if (t.type === 'synth' && t.id !== cur.id && !t.mute) drawNotes(t, .18, false);
  drawNotes(cur, 1, true);
  if (box) { cx.fillStyle = 'rgba(255,106,77,.12)'; cx.strokeStyle = C.acc; cx.lineWidth = 1; const x = Math.min(box.x0, box.x1) - sx + KW, y = Math.min(box.y0, box.y1) - sy + RUL; cx.fillRect(x, y, Math.abs(box.x1 - box.x0), Math.abs(box.y1 - box.y0)); cx.strokeRect(x + .5, y + .5, Math.abs(box.x1 - box.x0), Math.abs(box.y1 - box.y0)); }
  if (ph >= 0) { const x = KW + ph * cw - sx; if (x >= KW) { cx.fillStyle = C.acc; cx.fillRect(x - 1, RUL, 2, h); } }
  // 鍵盤
  cx.fillStyle = C.panel; cx.fillRect(0, RUL, KW, h); cx.font = '700 10px "Zen Kaku Gothic New",sans-serif';
  for (let r = r0; r <= r1; r++) {
    const p = HI - r, y = RUL + r * RH - sy, pc = p % 12, blk = [1, 3, 6, 8, 10].includes(pc);
    cx.fillStyle = held.has(p) ? C.acc : blk ? C.keyB : C.keyW; cx.fillRect(0, y, blk ? KW * .62 : KW - 2, RH - 1);
    if (pc === 0) { cx.fillStyle = '#4a4352'; cx.fillText('C' + (p / 12 - 1), KW - 24, y + RH / 2 + .5); }
  }
  // ルーラー
  cx.fillStyle = C.panel; cx.fillRect(0, 0, w, RUL); cx.fillStyle = C.line; cx.fillRect(0, RUL - 1, w, 1);
  cx.font = '700 12px "Zen Kaku Gothic New",sans-serif'; cx.textBaseline = 'middle';
  for (let s = Math.floor(s0 / bt) * bt; s <= s1; s += bt) {
    const x = KW + s * cw - sx; if (x < KW) continue;
    if (s % bar === 0 && s < tot) { cx.fillStyle = C.ink; cx.fillText(String(s / bar + 1), x + 4, RUL / 2 + 1); cx.fillStyle = C.bar; cx.fillRect(x, 6, 2, RUL - 6); } else { cx.fillStyle = C.beat; cx.fillRect(x, RUL - 7, 1, 6); }
  }
  const pf = S.song.playFrom; if (pf.sec === sec.id) { const x = KW + pf.s * cw - sx; if (x >= KW) { cx.fillStyle = C.acc; cx.beginPath(); cx.moveTo(x, RUL - 1); cx.lineTo(x - 6, RUL - 10); cx.lineTo(x + 6, RUL - 10); cx.fill(); } }
  cx.fillStyle = C.panel; cx.fillRect(0, 0, KW, RUL);
  drawLane();
}

// ---- 鍵盤を押している表示(録音・演奏用)
export const held = new Set();

// ---- 和音・ストローク
const CH = { one: [0], maj: [0, 4, 7], min: [0, 3, 7], sev: [0, 4, 7, 10], m7: [0, 3, 7, 10], pow: [0, 7, 12], sus4: [0, 5, 7], add9: [0, 4, 7, 14] };
export function chordPitches(p) {
  if (S.chord !== 'dia') return (CH[S.chord] || [0]).map(i => p + i);
  const sc = SCALES[S.song.scale === 'minor' ? 'minor' : 'major'], pc = (p - S.song.key + 120) % 12, i = sc.indexOf(pc); if (i < 0) return [p];
  const base = p - pc; return [0, 2, 4].map(k => { const j = i + k; return base + sc[j % 7] + 12 * Math.floor(j / 7); });
}
export function applyStrum(ns, dir) {
  if (dir === 'none') return;
  const by = new Map(); for (const n of ns) { if (!by.has(n.s)) by.set(n.s, []); by.get(n.s).push(n); }
  for (const g of by.values()) { g.sort((a, b) => a.p - b.p); if (dir === 'up') g.reverse(); g.forEach((n, i) => { n.o = Math.min(.95, i * .12); if (!i) delete n.o; }); }
}

// ---- マウス操作
function hit(p, st) { const ns = notesOf(); for (let i = ns.length - 1; i >= 0; i--) { const n = ns[i], s0 = n.s + (n.o || 0); if (n.p === p && st >= s0 && st < s0 + n.l) return n; } return null; }
function rpos(e) { const r = roll.getBoundingClientRect(), vx = e.clientX - r.left, vy = e.clientY - r.top; return { vx, vy, gx: vx - KW + roll.scrollLeft, gy: vy - RUL + roll.scrollTop, st: (vx - KW + roll.scrollLeft) / S.cw, p: HI - Math.floor((vy - RUL + roll.scrollTop) / RH) }; }
let drag = null, box = null;
roll.addEventListener('contextmenu', e => e.preventDefault());
roll.addEventListener('pointerdown', e => {
  const { vx, vy, gx, gy, st, p } = rpos(e); if (vx > roll.clientWidth || vy > roll.clientHeight) return;
  const sec = curSec(), t = curTrack(), tot = secLen(sec);
  if (vy < RUL) { if (vx > KW) { const s = clamp(Math.floor(st / beatOf(sec)) * beatOf(sec), 0, tot - 1), a = S.song.arr.indexOf(sec.id); S.song.playFrom = { a, s, sec: sec.id }; persist(false); emit('playfrom'); draw(); } return; }
  if (vx < KW) { preview(t, p, .4); return; }
  if (t.type !== 'synth' || p < LO || p > HI) return;
  e.preventDefault(); roll.setPointerCapture(e.pointerId); closeLyric();
  const before = JSON.stringify(S.song), h = hit(p, st), ns = notesOf();
  if (e.button === 2 || S.tool === 'erase') { if (h) { ns.splice(ns.indexOf(h), 1); S.selNotes.delete(h); } drag = { mode: 'erase', before }; draw(); return; }
  if ((S.tool === 'select' || e.shiftKey || e.ctrlKey || e.metaKey) && !h) { if (!e.shiftKey) S.selNotes.clear(); box = { x0: gx, y0: gy, x1: gx, y1: gy }; drag = { mode: 'box', before, base: new Set(S.selNotes) }; draw(); emit('sel'); return; }
  if (h) {
    if (e.shiftKey) { S.selNotes.has(h) ? S.selNotes.delete(h) : S.selNotes.add(h); }
    else if (!S.selNotes.has(h)) { S.selNotes.clear(); S.selNotes.add(h); }
    const nearEnd = st * S.cw > (h.s + (h.o || 0) + h.l) * S.cw - 7 && h.l * S.cw > 14;
    let group = [...S.selNotes]; if (!group.includes(h)) group = [h];
    if (e.altKey && !nearEnd) { const cp = group.map(n => ({ ...n })); ns.push(...cp); S.selNotes = new Set(cp); group = cp; }
    drag = { mode: nearEnd ? 'resize' : 'move', notes: group, orig: group.map(n => ({ ...n })), st0: st, p0: p, before, ref: h };
    preview(t, h.p);
  } else {
    if (S.lyric) return;
    const s = Math.floor(st / S.snap) * S.snap; if (s < 0 || s >= tot) return;
    const nn = chordPitches(p).filter(q => q >= LO && q <= HI).map(q => ({ p: q, s, l: Math.max(1, Math.min(S.lastLen, tot - s)), v: .8 }));
    applyStrum(nn, S.strum); ns.push(...nn); S.selNotes = new Set(nn);
    drag = { mode: 'resize', notes: nn, orig: nn.map(n => ({ ...n })), st0: st, p0: p, before, isNew: true, x0: vx };
    nn.forEach(n => preview(t, n.p, .3, .7));
  }
  emit('sel'); draw();
});
roll.addEventListener('pointermove', e => {
  const { vx, vy, gx, gy, st, p } = rpos(e), t = curTrack(), tot = secLen(curSec());
  if (!drag) { if (t.type !== 'synth') return; const h = vx > KW && vy > RUL ? hit(p, st) : null; roll.style.cursor = S.tool === 'erase' ? 'crosshair' : h && st * S.cw > (h.s + (h.o || 0) + h.l) * S.cw - 7 ? 'ew-resize' : h ? 'grab' : vy < RUL ? 'pointer' : S.tool === 'select' ? 'crosshair' : 'default'; return; }
  if (drag.mode === 'erase') { const h = hit(p, st); if (h) { const ns = notesOf(); ns.splice(ns.indexOf(h), 1); S.selNotes.delete(h); draw(); } return; }
  if (drag.mode === 'box') {
    box.x1 = gx; box.y1 = gy;
    const s0 = Math.min(box.x0, box.x1) / S.cw, s1 = Math.max(box.x0, box.x1) / S.cw, p0 = HI - Math.floor(Math.max(box.y0, box.y1) / RH), p1 = HI - Math.floor(Math.min(box.y0, box.y1) / RH);
    S.selNotes = new Set(drag.base); for (const n of notesOf()) if (n.s + n.l > s0 && n.s < s1 && n.p >= p0 && n.p <= p1) S.selNotes.add(n);
    draw(); return;
  }
  if (drag.mode === 'move') {
    const minS = Math.min(...drag.orig.map(o => o.s)), maxE = Math.max(...drag.orig.map(o => o.s + o.l)), minP = Math.min(...drag.orig.map(o => o.p)), maxP = Math.max(...drag.orig.map(o => o.p));
    const ds = clamp(Math.round((st - drag.st0) / S.snap) * S.snap, -minS, tot - maxE), dp = clamp(p - drag.p0, LO - minP, HI - maxP);
    drag.notes.forEach((n, i) => { const o = drag.orig[i]; n.s = o.s + ds; n.p = o.p + dp; });
    if (dp !== (drag.ldp || 0)) { drag.ldp = dp; preview(t, drag.ref.p); }
  } else {
    if (drag.isNew && Math.abs(vx - drag.x0) < 5) return; drag.isNew = false;
    drag.notes.forEach((n, i) => { const o = drag.orig[i]; n.l = clamp(Math.ceil((st - o.s) / S.snap) * S.snap, S.snap, tot - o.s); });
  }
  draw();
});
function endDrag() {
  if (!drag) return;
  if (drag.notes && drag.mode !== 'erase') S.lastLen = drag.notes[0].l;
  box = null;
  if (JSON.stringify(S.song) !== drag.before) { pushUndo(drag.before); persist(); }
  drag = null; emit('sel'); draw();
}
roll.addEventListener('pointerup', endDrag); roll.addEventListener('pointercancel', endDrag);
roll.addEventListener('scroll', () => { if (!S.playing) requestAnimationFrame(draw); });
roll.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX); }, { passive: false });
roll.addEventListener('dblclick', e => { if (!S.lyric) return; const { st, p } = rpos(e), h = hit(p, st); if (h) openLyric(h); });
export function zoom(f, clientX) { const r = roll.getBoundingClientRect(), vx = (clientX ?? r.left + KW + (roll.clientWidth - KW) / 2) - r.left - KW, step = (vx + roll.scrollLeft) / S.cw; S.cw = clamp(S.cw * f, 6, 90); sizeRoll(); roll.scrollLeft = step * S.cw - vx; draw(); }
export function scrollToPitch(p) { roll.scrollTop = (HI - p) * RH - 60; }

// ---- 選択ノートの操作
export const selOrAll = () => S.selNotes.size ? [...S.selNotes] : notesOf();
function edit(fn) { const before = JSON.stringify(S.song); fn(); if (JSON.stringify(S.song) !== before) { pushUndo(before); persist(); } draw(); emit('sel'); }
export const selectAll = () => { S.selNotes = new Set(notesOf()); draw(); emit('sel'); };
export function copySel() { const ns = [...S.selNotes]; if (!ns.length) return false; const m = Math.min(...ns.map(n => n.s)); S.clip = ns.map(n => ({ ...n, s: n.s - m })); return true; }
export function pasteAt(s) {
  if (!S.clip || !S.clip.length) return; const tot = secLen(curSec());
  edit(() => { const nn = S.clip.map(n => ({ ...n, s: n.s + s })).filter(n => n.s < tot).map(n => ({ ...n, l: Math.min(n.l, tot - n.s) })); notesOf().push(...nn); S.selNotes = new Set(nn); });
}
export function pastePos() { const pf = S.song.playFrom; return pf.sec === curSec().id ? pf.s : 0; }
export function duplicateSel() { const ns = [...S.selNotes]; if (!ns.length) return; const m = Math.min(...ns.map(n => n.s)), e = Math.max(...ns.map(n => n.s + n.l)); copySel(); pasteAt(m + Math.ceil((e - m) / S.snap) * S.snap); }
export function deleteSel() { if (!S.selNotes.size) return; edit(() => { const ns = notesOf(); for (const n of S.selNotes) { const i = ns.indexOf(n); if (i >= 0) ns.splice(i, 1); } S.selNotes.clear(); }); }
export function moveSel(ds, dp) {
  const ns = [...S.selNotes]; if (!ns.length) return; const tot = secLen(curSec());
  edit(() => { const minS = Math.min(...ns.map(n => n.s)), maxE = Math.max(...ns.map(n => n.s + n.l)), minP = Math.min(...ns.map(n => n.p)), maxP = Math.max(...ns.map(n => n.p)); ds = clamp(ds, -minS, tot - maxE); dp = clamp(dp, LO - minP, HI - maxP); ns.forEach(n => { n.s += ds; n.p += dp; }); });
  if (dp) preview(curTrack(), ns[0].p);
}
export function quantize() { edit(() => { const tot = secLen(curSec()); for (const n of selOrAll()) { delete n.o; n.s = clamp(Math.round(n.s / S.snap) * S.snap, 0, tot - 1); n.l = Math.max(S.snap, Math.round(n.l / S.snap) * S.snap); } }); }
export function humanize() { edit(() => { for (const n of selOrAll()) { const o = Math.random() * .16; if (o > .02) n.o = +o.toFixed(3); else delete n.o; n.v = clamp((n.v ?? .8) + (Math.random() - .5) * .18, .2, 1); } }); }
export function strumSel(dir) { edit(() => applyStrum(selOrAll(), dir)); }
export function setVelSel(v) { edit(() => { for (const n of selOrAll()) n.v = v; }); }

// ---- 歌詞の入力欄
let lyIn = null;
function closeLyric() { if (lyIn) { lyIn.remove(); lyIn = null; } }
export function openLyric(n) {
  closeLyric();
  const sx = roll.scrollLeft, sy = roll.scrollTop, x = KW + (n.s + (n.o || 0)) * S.cw - sx, y = RUL + (HI - n.p) * RH - sy;
  lyIn = document.createElement('input'); lyIn.className = 'lyin'; lyIn.value = n.ly || ''; lyIn.style.left = Math.max(KW, x) + 'px'; lyIn.style.top = y - 4 + 'px'; lyIn.setAttribute('aria-label', '歌詞');
  $('#rollwrap').append(lyIn); lyIn.focus(); lyIn.select();
  const before = JSON.stringify(S.song);
  const commit = () => { const v = lyIn.value.trim().slice(0, 8); if (v) n.ly = v; else delete n.ly; if (JSON.stringify(S.song) !== before) { pushUndo(before); persist(); } };
  lyIn.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); commit(); const ord = [...notesOf()].sort((a, b) => a.s - b.s || b.p - a.p), i = ord.indexOf(n), nx = ord.slice(i + 1).find(m => m.s > n.s) || ord[i + 1]; closeLyric(); draw(); if (nx) { if ((nx.s + 2) * S.cw > roll.scrollLeft + roll.clientWidth - KW) roll.scrollLeft = nx.s * S.cw - 40; requestAnimationFrame(() => openLyric(nx)); } }
    else if (e.key === 'Escape') { closeLyric(); draw(); }
  });
  lyIn.addEventListener('blur', () => { if (lyIn) { commit(); closeLyric(); draw(); } });
}

// ---- 下のレーン(ベロシティ/音量/パン/フィルター/リバーブ)
const LH = () => lane.clientHeight;
function drawLane() {
  if (!lane.width) return;
  const w = lane.clientWidth, h = LH(), sx = roll.scrollLeft, sec = curSec(), tot = secLen(sec), cw = S.cw, bar = spb(sec), bt = beatOf(sec);
  lx.clearRect(0, 0, w, h); lx.fillStyle = C.rowW; lx.fillRect(KW, 0, w - KW, h);
  for (let s = Math.max(0, Math.floor(sx / cw)); s <= Math.min(tot, Math.ceil((sx + w) / cw)); s++) { if (s % bt) continue; const x = KW + s * cw - sx; lx.fillStyle = s % bar === 0 ? C.bar : C.line; lx.fillRect(x, 0, 1, h); }
  lx.fillStyle = C.line; lx.fillRect(KW, h / 2, w - KW, 1);
  const endX = KW + tot * cw - sx; if (endX < w) { lx.fillStyle = C.out; lx.fillRect(endX, 0, w - endX, h); }
  const t = curTrack(), d = td(sec, t), yOf = v => 6 + (1 - v) * (h - 12);
  if (S.lane === 'vel') {
    for (const n of d.notes) { const x = KW + (n.s + (n.o || 0)) * cw - sx; if (x < KW - 4 || x > w) continue; const v = n.v ?? .8; lx.fillStyle = S.selNotes.has(n) ? C.ink : t.color; lx.fillRect(x, yOf(v), Math.max(3, Math.min(8, cw * .4)), h - 6 - yOf(v)); lx.beginPath(); lx.arc(x + 2, yOf(v), 3, 0, 7); lx.fill(); }
  } else {
    const pts = d.auto[S.lane] || [];
    lx.strokeStyle = t.color; lx.lineWidth = 2; lx.beginPath();
    if (pts.length) { lx.moveTo(KW, yOf(pts[0][1])); for (const [s, v] of pts) lx.lineTo(KW + s * cw - sx, yOf(v)); lx.lineTo(w, yOf(pts[pts.length - 1][1])); lx.stroke(); }
    lx.fillStyle = C.ink; for (const [s, v] of pts) { const x = KW + s * cw - sx; lx.beginPath(); lx.arc(x, yOf(v), 4, 0, 7); lx.fill(); }
    if (!pts.length) { lx.fillStyle = C.mut; lx.font = '12px "Zen Kaku Gothic New",sans-serif'; lx.textBaseline = 'middle'; lx.fillText('クリックで点を追加(右クリックで削除)。点が無い間はミキサーの値で鳴る', KW + 10, h / 2 - 10); }
  }
  lx.fillStyle = C.panel; lx.fillRect(0, 0, KW, h);
  lx.fillStyle = C.mut; lx.font = '10px "Zen Kaku Gothic New",sans-serif'; lx.textBaseline = 'top'; lx.fillText({ vel: '強さ', vol: '音量', pan: 'R', cut: '明るい', rev: '響き' }[S.lane], 4, 4); lx.textBaseline = 'bottom'; lx.fillText({ vel: '弱', vol: '0', pan: 'L', cut: 'こもる', rev: '0' }[S.lane], 4, h - 3);
}
let ldrag = null;
lane.addEventListener('contextmenu', e => e.preventDefault());
lane.addEventListener('pointerdown', e => {
  const r = lane.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (x < KW) return;
  lane.setPointerCapture(e.pointerId);
  const before = JSON.stringify(S.song), d = td(curSec(), curTrack()), st = (x - KW + roll.scrollLeft) / S.cw, v = clamp(1 - (y - 6) / (LH() - 12), 0, 1);
  if (S.lane === 'vel') { ldrag = { before }; velAt(st, v); return; }
  const pts = d.auto[S.lane] || (d.auto[S.lane] = []);
  const near = pts.findIndex(([s, pv]) => Math.abs(KW + s * S.cw - roll.scrollLeft - x) < 7 && Math.abs(6 + (1 - pv) * (LH() - 12) - y) < 9);
  if (e.button === 2) { if (near >= 0) pts.splice(near, 1); if (!pts.length) delete d.auto[S.lane]; ldrag = { before }; drawLane(); return; }
  let pt; if (near >= 0) pt = pts[near]; else { pt = [Math.round(st / S.snap) * S.snap, v]; pts.push(pt); }
  ldrag = { before, pt, pts }; ptMove(st, v);
});
function velAt(st, v) { const ns = curTrack() && td(curSec(), curTrack()).notes; const pool = S.selNotes.size ? [...S.selNotes] : ns; for (const n of pool) if (Math.abs(n.s + (n.o || 0) + .3 - st) < .7) n.v = +v.toFixed(2); draw(); }
function ptMove(st, v) { const tot = secLen(curSec()); ldrag.pt[0] = clamp(Math.round(st / S.snap) * S.snap, 0, tot); ldrag.pt[1] = +v.toFixed(3); ldrag.pts.sort((a, b) => a[0] - b[0]); drawLane(); }
lane.addEventListener('pointermove', e => {
  if (!ldrag) return; const r = lane.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, st = (x - KW + roll.scrollLeft) / S.cw, v = clamp(1 - (y - 6) / (LH() - 12), 0, 1);
  if (S.lane === 'vel') velAt(st, v); else if (ldrag.pt) ptMove(st, v);
});
const lend = () => { if (!ldrag) return; if (JSON.stringify(S.song) !== ldrag.before) { pushUndo(ldrag.before); persist(); } ldrag = null; draw(); };
lane.addEventListener('pointerup', lend); lane.addEventListener('pointercancel', lend);
export function clearLane() { const d = td(curSec(), curTrack()); if (S.lane === 'vel') return setVelSel(.8); if (!d.auto[S.lane]) return; edit(() => { delete d.auto[S.lane]; }); }
