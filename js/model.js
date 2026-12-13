// 曲データ(セクション＋アレンジ)・保存・元に戻す・履歴
import { S, emit } from './state.js';
import { uid, clamp, COLORS, SCALES, idbGet, idbPut, idbDel } from './util.js';
import { DRUMS, PRESETS, KITS, cleanAmp, AMP0 } from './instruments.js';

// 拍子: [1小節のステップ数(16分音符), 拍の区切りステップ]
export const TS = { '4/4': [16, 4], '3/4': [12, 4], '2/4': [8, 4], '5/4': [20, 4], '6/8': [12, 6], '7/8': [14, 2], '12/8': [24, 6] };
export const spb = sec => (TS[sec.ts] || TS['4/4'])[0];
export const beatOf = sec => (TS[sec.ts] || TS['4/4'])[1];
export const secLen = sec => sec.bars * spb(sec);
export const bpmOf = sec => sec.bpm || S.song.bpm;
export const secById = id => S.song.sections.find(s => s.id === id);
export const curSec = () => secById(S.sec) || S.song.sections[0];
export const curTrack = () => S.song.tracks.find(t => t.id === S.sel) || S.song.tracks[0];
export const blankSteps = () => Object.fromEntries(DRUMS.map(([k]) => [k, []]));

// セクション×トラックのデータ(無ければ作る)
export function td(sec, t) {
  let d = sec.data[t.id];
  if (!d) d = sec.data[t.id] = { notes: [], steps: {}, auto: {} };
  d.notes = d.notes || []; d.steps = d.steps || {}; d.auto = d.auto || {};
  if (t.type === 'drum') { const n = secLen(sec); for (const [k] of DRUMS) { const a = d.steps[k] || (d.steps[k] = []); while (a.length < n) a.push(0); } }
  return d;
}

export const FX0 = () => ({ eq: [0, 0, 0], comp: 0, dly: { on: false, div: '8d', fb: .35, mix: .25 }, rev: null, sc: 0 });
export function newTrack(type, name, preset, i) {
  return { id: uid(), name, type, color: COLORS[i % COLORS.length], vol: .75, pan: 0, mute: false, solo: false, preset: type === 'synth' ? preset || 'square' : undefined, kit: type === 'drum' ? preset || 'synth' : undefined, amp: null, fx: FX0(), custom: {} };
}
export const newSection = (name, bars = 4, ts = '4/4') => ({ id: uid(), name, bars, ts, bpm: null, data: {} });

export function newSong() {
  const sec = newSection('A');
  const s = { v: 2, id: uid(), name: '新しい曲', bpm: 120, key: 0, scale: 'major', swing: 0, master: .9, loop: 'song', playFrom: { a: 0, s: 0 }, tracks: [newTrack('synth', 'シンセ1', 'square', 0), newTrack('drum', 'ドラム', 'synth', 3)], sections: [sec], arr: [sec.id] };
  return s;
}

// 1本の長い時間軸で作ったデータを、セクションに切り分ける
function splitFlat(song, flat, parts) {
  let at = 0;
  for (const [name, bars] of parts) {
    const sec = newSection(name, bars); const len = bars * 16;
    for (const t of song.tracks) {
      const f = flat[t.id], d = sec.data[t.id] = { notes: [], steps: blankSteps(), auto: {} };
      if (t.type === 'drum') for (const [k] of DRUMS) d.steps[k] = (f.steps[k] || []).slice(at, at + len);
      else d.notes = f.notes.filter(n => n.s >= at && n.s < at + len).map(n => ({ ...n, s: n.s - at }));
    }
    song.sections.push(sec); song.arr.push(sec.id); at += len;
  }
}
function flatInit(song, n) { const f = {}; for (const t of song.tracks) f[t.id] = { notes: [], steps: Object.fromEntries(DRUMS.map(([k]) => [k, new Array(n).fill(0)])) }; return f; }

export function demo() {
  const s = newSong(); s.name = 'サンプル曲：王道進行チップチューン'; s.bpm = 150; s.sections = []; s.arr = [];
  const m = newTrack('synth', 'メロディ', 'pulse', 0), c = newTrack('synth', 'コード', 'pad', 1), b = newTrack('synth', 'ベース', 'tri', 2), d = newTrack('drum', 'ドラム', 'synth', 3);
  m.vol = .7; c.vol = .45; b.vol = .9; s.tracks = [m, c, b, d];
  const f = flatInit(s, 64);
  [[0, 72, 2], [2, 69, 2], [4, 72, 2], [6, 77, 4], [10, 76, 2], [12, 72, 4], [16, 74, 2], [18, 71, 2], [20, 74, 2], [22, 79, 4], [26, 77, 2], [28, 74, 4],
  [32, 76, 2], [34, 79, 2], [36, 83, 4], [40, 81, 2], [42, 79, 2], [44, 76, 4], [48, 81, 4], [52, 79, 2], [54, 76, 2], [56, 72, 2], [58, 74, 2], [60, 76, 4]].forEach(([st, p, l]) => f[m.id].notes.push({ p, s: st, l, v: .8 }));
  [[53, 57, 60], [55, 59, 62], [52, 55, 59], [57, 60, 64]].forEach((ch, i) => ch.forEach(p => f[c.id].notes.push({ p, s: i * 16, l: 16, v: .6 })));
  [41, 43, 40, 45].forEach((r, i) => { for (let j = 0; j < 8; j++)f[b.id].notes.push({ p: r + (j % 2 ? 12 : 0), s: i * 16 + j * 2, l: 2, v: .8 }); });
  const D = f[d.id].steps;
  for (let i = 0; i < 4; i++) { const o = i * 16; D.kick[o] = 2; D.kick[o + 8] = 1; D.kick[o + 11] = 1; D.snare[o + 4] = 2; D.snare[o + 12] = 2; for (let j = 0; j < 16; j += 2)D.chh[o + j] = j % 4 ? 1 : 2; }
  D.crash[0] = 1; D.chh[62] = 0; D.ohh[62] = 1; D.snare[62] = 1; D.snare[63] = 1;
  splitFlat(s, f, [['サビ', 4]]);
  return s;
}

export function sawano(op = {}) {
  const sh = op.shift || 0, s = newSong(); s.sections = []; s.arr = [];
  s.name = op.name || '澤野風テンプレ(Dm i-VI-III-VII)'; s.bpm = op.bpm || 170; s.key = (14 + sh) % 12; s.scale = 'minor';
  const T = (n, p, i, v) => { const t = newTrack('synth', n, p, i); t.vol = v; return t; };
  const mel = T('メロディ(ここに打ち込む)', op.wa ? 's_shaku' : 's_strings', 0, .7), pno = T(op.wa ? '箏の刻み' : 'ピアノ刻み', op.wa ? 's_koto' : 's_piano', 1, .55), stc = T('ストリングス刻み', 'stac', 2, .45),
    pad = T('ストリングス長音', 's_strings', 3, .4), cho = T('クワイア', 's_choir', 4, .4), brs = T('ブラス', 's_brass', 5, .45), gtr = T('ギター', 's_gt_dist', 6, .5), sub = T('サブベース', 'sub', 7, .8),
    d = newTrack('drum', 'ドラム', 'acoustic', 3);
  d.vol = .9; gtr.amp = { ...AMP0, gain: 6.5, mid: 4 }; sub.fx.sc = .5; pad.fx.sc = .3;
  s.tracks = [mel, pno, stc, pad, cho, brs, gtr, sub, d];
  const f = flatInit(s, 256), N = (t, p, st, l, v) => f[t.id].notes.push({ p: p + sh, s: st, l, v: v || .8 });
  const CH = [{ r: 38, pad: [50, 53, 57, 62], pn: [62, 65, 69] }, { r: 34, pad: [46, 50, 53, 58], pn: [58, 62, 65] }, { r: 41, pad: [48, 53, 57, 60], pn: [60, 65, 69] }, { r: 36, pad: [48, 52, 55, 60], pn: [60, 64, 67] }];
  for (let k = 0; k < 8; k++) {
    const c = CH[k % 4], o = k * 32, full = k >= 4;
    N(sub, c.r, o, 32, .9); c.pad.forEach(p => N(pad, p, o, 32, .6));
    for (let b = 0; b < 2; b++) {
      const bo = o + b * 16;
      [0, 2, 1, 2, 0, 2, 1, 2].forEach((ix, i) => N(pno, c.pn[ix], bo + i * 2, 2, i % 4 ? .6 : .85));
      if (k >= 1) [0, 3, 6, 8, 11, 14].forEach(st => { N(stc, c.r + 12, bo + st, 2, .8); N(stc, c.r + 24, bo + st, 2, .7); });
      if (full) [0, 2, 4, 6, 8, 10, 12, 14].forEach(st => { if (b === 1 && st >= 12) return; [0, 7, 12].forEach(iv => N(gtr, c.r + iv, bo + st, 2, .8)); });
    }
    if (full) { c.pad.forEach(p => N(cho, p + 12, o, 32, .7)); c.pad.slice(0, 3).forEach(p => { N(brs, p, o, 6, .9); N(brs, p, o + 22, 4, .8); }); }
  }
  const D = f[d.id].steps, on = (k, st, v) => { D[k][st] = v === undefined ? 1 : v; };
  for (let bar = 0; bar < 16; bar++) {
    const o = bar * 16;
    if (bar < 8) { [0, 3, 6].forEach(x => on('taiko', o + x, x ? 1 : 2)); if (bar % 2) on('taiko', o + 12); if (bar >= 4) for (let j = 0; j < 16; j += 2)on('shaker', o + j, j % 4 ? 1 : 2); }
    else { on('kick', o, 2); on('kick', o + 7); on('kick', o + 10); on('snare', o + 8, 2); on('clap', o + 8, 2); for (let j = 0; j < 16; j += 2)on('chh', o + j, j % 4 ? 2 : 1); on('taiko', o); on('taiko', o + 12); if (bar % 2) on('ohh', o + 14); }
  }
  for (let j = 112; j < 120; j += 2)on('snare', j); for (let j = 120; j < 128; j++)on('snare', j, j >= 124 ? 2 : 1); for (let j = 248; j < 256; j++)on('snare', j, j >= 252 ? 2 : 1);
  on('impact', 0, 2); on('impact', 128, 2); on('crash', 128); on('crash', 192); on('riser', 112); on('revcym', 112);
  splitFlat(s, f, [['イントロ', 8], ['サビ', 8]]);
  return s;
}

// 外部データ(旧形式・読み込みファイル・同期)を安全な v2 に整える
const num = (v, d, a, b) => clamp(Number.isFinite(+v) ? +v : d, a, b);
function cleanNotes(ns) { return (Array.isArray(ns) ? ns : []).map(n => { const o = { p: num(n.p, 60, 0, 127) | 0, s: Math.max(0, num(n.s, 0, 0, 1e5) | 0), l: Math.max(1, num(n.l, 1, 1, 1e5) | 0), v: num(n.v, .8, 0, 1) }; if (+n.o) o.o = num(n.o, 0, 0, .95); if (n.ly) o.ly = String(n.ly).slice(0, 8); return o; }); }
function cleanAuto(a) { const o = {}; if (a && typeof a === 'object') for (const k of ['vol', 'pan', 'cut', 'rev']) if (Array.isArray(a[k])) o[k] = a[k].filter(p => Array.isArray(p)).map(([s, v]) => [Math.max(0, num(s, 0, 0, 1e5)), num(v, .5, 0, 1)]).sort((x, y) => x[0] - y[0]); return o; }
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks) || !raw.tracks.length) throw new Error('bad');
  let s = raw;
  if (s.v !== 2) { // 旧形式(v1): トラックにノートが直接入っている
    const sec = newSection('A', num(s.bars, 4, 1, 64) | 0); sec.data = {};
    for (const t of s.tracks) { t.id = t.id || uid(); sec.data[t.id] = { notes: t.notes || [], steps: t.steps || {}, auto: {} }; }
    s = { ...s, v: 2, sections: [sec], arr: [sec.id], playFrom: { a: 0, s: num(s.playFrom, 0, 0, 1e5) | 0 }, loop: 'song' };
  }
  const out = {
    v: 2, id: String(s.id || uid()).slice(0, 40), name: String(s.name || '無題').slice(0, 80), bpm: num(s.bpm, 120, 40, 300), key: num(s.key, 0, 0, 11) | 0, scale: SCALES[s.scale] ? s.scale : 'major',
    swing: num(s.swing, 0, 0, 60), master: num(s.master, .9, 0, 1.5), loop: ['song', 'sec', 'off'].includes(s.loop) ? s.loop : 'song', playFrom: { a: num(s.playFrom && s.playFrom.a, 0, 0, 999) | 0, s: num(s.playFrom && s.playFrom.s, 0, 0, 1e5) | 0 },
    updatedAt: +s.updatedAt || 0, tracks: [], sections: [], arr: [],
  };
  const ids = new Set();
  s.tracks.forEach((t, i) => {
    const type = t.type === 'drum' ? 'drum' : 'synth', id = String(t.id || uid()).slice(0, 40); if (ids.has(id)) return; ids.add(id);
    const fx = FX0(), f = t.fx || {};
    if (Array.isArray(f.eq)) fx.eq = [0, 1, 2].map(i => num(f.eq[i], 0, -12, 12));
    fx.comp = num(f.comp, 0, 0, 1); fx.sc = num(f.sc, 0, 0, 1); fx.rev = f.rev === null || f.rev === undefined ? null : num(f.rev, .2, 0, 1);
    if (f.dly) fx.dly = { on: !!f.dly.on, div: ['16', '8', '8d', '4', '4d'].includes(f.dly.div) ? f.dly.div : '8d', fb: num(f.dly.fb, .35, 0, .9), mix: num(f.dly.mix, .25, 0, 1) };
    const o = { id, name: String(t.name || 'トラック').slice(0, 40), type, color: COLORS.includes(t.color) ? t.color : COLORS[i % COLORS.length], vol: num(t.vol, .75, 0, 1), pan: num(t.pan, 0, -1, 1), mute: !!t.mute, solo: !!t.solo, fx, custom: {} };
    if (type === 'drum') { o.kit = KITS[t.kit] ? t.kit : 'synth'; if (t.custom && typeof t.custom === 'object') for (const [k, v] of Object.entries(t.custom)) if (DRUMS.some(d => d[0] === k)) o.custom[k] = String(v).slice(0, 60); }
    else { o.preset = typeof t.preset === 'string' && (PRESETS[t.preset] || t.preset.startsWith('plug:')) ? t.preset : 'square'; o.amp = t.amp ? cleanAmp(t.amp) : null; }
    out.tracks.push(o);
  });
  for (const sec of (Array.isArray(s.sections) ? s.sections : [])) {
    const ns = { id: String(sec.id || uid()).slice(0, 40), name: String(sec.name || 'セクション').slice(0, 30), bars: num(sec.bars, 4, 1, 64) | 0, ts: TS[sec.ts] ? sec.ts : '4/4', bpm: sec.bpm ? num(sec.bpm, 120, 40, 300) : null, data: {} };
    for (const t of out.tracks) {
      const d = sec.data && sec.data[t.id]; if (!d) continue;
      const nd = { notes: cleanNotes(d.notes), steps: {}, auto: cleanAuto(d.auto) };
      for (const [k] of DRUMS) nd.steps[k] = Array.isArray(d.steps && d.steps[k]) ? d.steps[k].map(v => num(v, 0, 0, 2) | 0) : [];
      ns.data[t.id] = nd;
    }
    out.sections.push(ns);
  }
  if (!out.sections.length) out.sections.push(newSection('A'));
  const sids = new Set(out.sections.map(x => x.id));
  out.arr = (Array.isArray(s.arr) ? s.arr : []).map(String).filter(id => sids.has(id));
  if (!out.arr.length) out.arr = [out.sections[0].id];
  return out;
}

// ---- 保存(localStorage)
const LS = 'oreDTM.v1';
export function loadStore() {
  let st = null;
  try { st = JSON.parse(localStorage.getItem(LS)); } catch (e) { }
  const songs = {};
  if (st && st.songs) for (const raw of Object.values(st.songs)) { try { const s = sanitize(raw); songs[s.id] = s; } catch (e) { } }
  if (!Object.keys(songs).length) { const d = demo(); songs[d.id] = d; }
  const cur = st && songs[st.cur] ? st.cur : Object.keys(songs)[0];
  return { cur, songs };
}
let saveT = 0;
export function persist(touch = true) {
  if (touch) S.song.updatedAt = Date.now();
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { S.store.cur = S.song.id; localStorage.setItem(LS, JSON.stringify(S.store)); } catch (e) { } emit('saved', S.song); }, 300);
}

// ---- 元に戻す/やり直す
let undo = [], redo = [];
export function snap() { undo.push(JSON.stringify(S.song)); if (undo.length > 150) undo.shift(); redo.length = 0; }
export function pushUndo(json) { undo.push(json); if (undo.length > 150) undo.shift(); redo.length = 0; }
export function clearUndo() { undo = []; redo = []; }
function replace(s) { S.song = s; S.store.songs[s.id] = s; S.selNotes.clear(); if (!s.tracks.some(t => t.id === S.sel)) S.sel = s.tracks[0].id; if (!s.sections.some(x => x.id === S.sec)) S.sec = s.sections[0].id; persist(); emit('changed', true); }
export function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(S.song)); replace(JSON.parse(undo.pop())); }
export function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(S.song)); replace(JSON.parse(redo.pop())); }

// ---- 履歴(自動バックアップ、IndexedDB)
const lastHist = {};
export async function saveHistory(force) {
  const s = S.song; if (!s) return; const j = JSON.stringify(s);
  if (!force && lastHist[s.id] === j) return; lastHist[s.id] = j;
  try { const h = (await idbGet('hist', s.id)) || []; h.unshift({ t: Date.now(), j }); h.length = Math.min(h.length, 40); await idbPut('hist', s.id, h); } catch (e) { }
}
export async function getHistory(id) { try { return (await idbGet('hist', id)) || []; } catch (e) { return []; } }
export const dropHistory = id => idbDel('hist', id).catch(() => { });

// 曲を切り替える
export function openSong(s) {
  S.song = s; S.store.songs[s.id] = s; S.sel = s.tracks[0].id; S.sec = s.arr[0] || s.sections[0].id; S.selNotes.clear(); clearUndo(); persist(false); emit('changed', true);
}
