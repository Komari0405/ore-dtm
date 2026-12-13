// 再生エンジン(トラックの音声チェーン・スケジューラ・オフライン書き出し)
import { S, emit } from './state.js';
import { secById, secLen, beatOf, td } from './model.js';
import { DRUMS, LONG, playNote, playKit, buildAmp, presetOf, preload } from './instruments.js';

export let ctx = null, master = null;
export let tg = {};
const bpmOfSec = sec => sec.bpm || S.song.bpm;

// ---- マスター
let SC = null;
function softclip() { if (!SC) { SC = new Float32Array(2048); for (let i = 0; i < 2048; i++) { const x = i / 2047 * 2 - 1; SC[i] = Math.tanh(x * 1.3) / Math.tanh(1.3) * .95; } } return SC; }
function impulse(c) { const len = Math.floor(c.sampleRate * 2.6), b = c.createBuffer(2, len, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++)d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); } return b; }
export function chain(c, dest) {
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = .003; comp.release.value = .2;
  const g = c.createGain(); g.gain.value = .89 * (S.song ? S.song.master : .9); const lim = c.createWaveShaper(); lim.curve = softclip();
  comp.connect(g).connect(lim).connect(dest);
  const cv = c.createConvolver(); cv.buffer = impulse(c); const rg = c.createGain(); rg.gain.value = .55; cv.connect(rg).connect(comp);
  let an = null; if (c instanceof AudioContext) { an = c.createAnalyser(); an.fftSize = 1024; lim.connect(an); }
  return { in: comp, rev: cv, out: g, an };
}
export function audio() {
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); master = chain(ctx, ctx.destination); }
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}
export function updateMaster() { if (master) master.out.gain.setTargetAtTime(.89 * S.song.master, ctx.currentTime, .02); }

// ---- トラックの音声チェーン: 入力→(アンプ)→EQ→コンプ→フィルター→サイドチェイン→ディレイ→パン→音量→マスター/リバーブ
const DIV = { '16': .25, '8': .5, '8d': .75, '4': 1, '4d': 1.5 };
function buildChain(c, m) {
  const o = {}, G = () => c.createGain(), F = (type, f, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; };
  o.inp = G(); o.dry = G(); o.wet = G(); o.amp = buildAmp(c);
  o.lo = F('lowshelf', 120); o.mid = F('peaking', 1000, .9); o.hi = F('highshelf', 6000);
  o.comp = c.createDynamicsCompressor(); o.comp.attack.value = .01; o.comp.release.value = .15; o.mk = G();
  o.cut = F('lowpass', 20000, .7); o.duck = G(); o.dDry = G(); o.dl = c.createDelay(4); o.fb = G(); o.dWet = G();
  o.pan = c.createStereoPanner(); o.g = G(); o.sd = G();
  o.inp.connect(o.dry).connect(o.lo); o.inp.connect(o.amp.in); o.amp.out.connect(o.wet).connect(o.lo);
  o.lo.connect(o.mid).connect(o.hi).connect(o.comp).connect(o.mk).connect(o.cut).connect(o.duck);
  o.duck.connect(o.dDry).connect(o.pan); o.duck.connect(o.dl); o.dl.connect(o.dWet).connect(o.pan); o.dl.connect(o.fb).connect(o.dl);
  o.pan.connect(o.g); o.g.connect(m.in); o.g.connect(o.sd).connect(m.rev);
  if (c instanceof AudioContext) { o.an = c.createAnalyser(); o.an.fftSize = 512; o.g.connect(o.an); }
  o.cache = {};
  return o;
}
export const sendOf = t => t.fx && t.fx.rev !== null && t.fx.rev !== undefined ? t.fx.rev : t.type === 'drum' ? .12 : (presetOf(t).rv ?? .15);
function setChain(o, t, bpm) {
  const a = t.amp, ampOn = !!(a && a.on && t.type === 'synth'), fx = t.fx;
  const key = JSON.stringify([ampOn ? a : 0, fx.eq, fx.comp, fx.dly, bpm]);
  if (o.key === key) return; o.key = key;
  o.dry.gain.value = ampOn ? 0 : 1; o.wet.gain.value = ampOn ? 1 : 0; if (ampOn) o.amp.set(a);
  o.lo.gain.value = fx.eq[0]; o.mid.gain.value = fx.eq[1]; o.hi.gain.value = fx.eq[2];
  const ca = fx.comp; o.comp.threshold.value = -ca * 30; o.comp.ratio.value = 1 + ca * 7; o.mk.gain.value = 1 + ca * 1.3;
  const d = fx.dly; o.dl.delayTime.value = Math.min(3.9, DIV[d.div] * 60 / bpm); o.fb.gain.value = d.on ? d.fb : 0; o.dWet.gain.value = d.on ? d.mix : 0;
}
export const audible = t => { const solo = S.song.tracks.some(x => x.solo); return !t.mute && (!solo || t.solo); };
// 自動化(オートメーション)の値: 線形補間
function autoAt(pts, s) {
  if (!pts || !pts.length) return null;
  if (s <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const [s0, v0] = pts[i - 1], [s1, v1] = pts[i]; return s1 === s0 ? v1 : v0 + (v1 - v0) * (s - s0) / (s1 - s0); }
  return pts[pts.length - 1][1];
}
const cutHz = v => 60 * 2 ** (v * 8.3);
function setP(o, k, param, v, t, tc = .012) { if (o.cache[k] === v) return; o.cache[k] = v; param.setTargetAtTime(v, t, tc); }
export function trackOut(c, m, map, t, bpm = S.song.bpm) {
  let o = map[t.id]; if (!o) o = map[t.id] = buildChain(c, m);
  setChain(o, t, bpm);
  if (!('vol' in o.cache)) { o.g.gain.value = audible(t) ? t.vol : 0; o.pan.pan.value = t.pan || 0; o.sd.gain.value = sendOf(t); o.cache.vol = o.g.gain.value; o.cache.pan = t.pan || 0; o.cache.rev = sendOf(t); o.cache.cut = 20000; }
  return o.inp;
}
export function updateGains() {
  if (!ctx) return;
  for (const t of S.song.tracks) { const o = tg[t.id]; if (!o) continue; setChain(o, t, S.song.bpm); setP(o, 'vol', o.g.gain, audible(t) ? t.vol : 0, ctx.currentTime, .01); setP(o, 'pan', o.pan.pan, t.pan || 0, ctx.currentTime); setP(o, 'rev', o.sd.gain, sendOf(t), ctx.currentTime); }
}

// ---- 1ステップ分の音を予約
function scheduleStep(c, m, map, sec, step, t, live) {
  const bpm = bpmOfSec(sec), sps = 15 / bpm, len = secLen(sec), barDur = sps * 16;
  let kickAt = false;
  for (const tr of S.song.tracks) {
    if (tr.type !== 'drum' || !audible(tr)) continue;
    const d = sec.data[tr.id]; if (d && d.steps.kick && d.steps.kick[step]) kickAt = true;
  }
  for (const tr of S.song.tracks) {
    const inp = trackOut(c, m, map, tr, bpm), o = map[tr.id], d = sec.data[tr.id], au = d && d.auto || {};
    // 音量・パン・フィルター・リバーブ(オートメーション優先)
    const av = autoAt(au.vol, step), ap = autoAt(au.pan, step), ac = autoAt(au.cut, step), ar = autoAt(au.rev, step);
    setP(o, 'vol', o.g.gain, audible(tr) ? tr.vol * (av ?? 1) : 0, t);
    setP(o, 'pan', o.pan.pan, ap !== null ? ap * 2 - 1 : (tr.pan || 0), t);
    setP(o, 'cut', o.cut.frequency, ac !== null ? cutHz(ac) : 20000, t, .02);
    setP(o, 'rev', o.sd.gain, ar !== null ? ar : sendOf(tr), t);
    if (kickAt && tr.fx.sc > 0 && tr.type === 'synth') { const g = o.duck.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1 - tr.fx.sc, t, .004); g.setTargetAtTime(1, t + .03, Math.max(.04, sps * .6)); }
    if (!audible(tr) || !d) continue;
    if (tr.type === 'drum') {
      for (const [k] of DRUMS) { const v = d.steps[k] && d.steps[k][step]; if (v) playKit(c, inp, tr, k, t, v > 1 ? 1 : .7, LONG[k] ? barDur : 2); }
    } else {
      const P = presetOf(tr);
      for (const n of d.notes) if (n.s === step) playNote(c, inp, P, n.p, t + (n.o || 0) * sps, Math.min(n.l, len - n.s) * sps, n.v ?? .8);
    }
  }
  if (live && S.metro && step % beatOf(sec) === 0) {
    const o = c.createOscillator(), g = c.createGain(); o.frequency.value = step % (beatOf(sec) * (beatOf(sec) === 6 ? 2 : 4)) === 0 || step === 0 ? 1760 : 1100;
    g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .06);
  }
}

// ---- 再生位置
let pos = null, nextT = 0, timer = 0, marks = [], raf = 0, endAt = 0;
function secOfPos(p) { return p.a < 0 ? secById(p.sec) : secById(S.song.arr[p.a]); }
function advance(p) {
  p.s++;
  let sec = secOfPos(p);
  if (!sec || p.s >= secLen(sec)) {
    p.s = 0;
    if (p.a < 0) { p.sec = S.sec; }
    else { p.a++; if (p.a >= S.song.arr.length) { p.a = 0; if (S.song.loop === 'off') return 'end'; } }
  }
  return null;
}
function tick() {
  while (nextT < ctx.currentTime + .12) {
    let sec = secOfPos(pos);
    if (!sec) { pos = { a: 0, s: 0 }; sec = secOfPos(pos); if (!sec) break; }
    if (pos.s >= secLen(sec)) pos.s = 0;
    const sps = 15 / bpmOfSec(sec), sw = pos.s % 2 ? S.song.swing / 100 * sps * .5 : 0;
    scheduleStep(ctx, master, tg, sec, pos.s, nextT + sw, true);
    marks.push([nextT, sec.id, pos.s, pos.a, sps]);
    nextT += sps;
    if (advance(pos) === 'end') { endAt = nextT; break; }
  }
  if (endAt && ctx.currentTime >= endAt) { stop(); return; }
  timer = setTimeout(tick, 25);
}
export function getPos() {
  if (!S.playing || !ctx) return null;
  const now = ctx.currentTime; while (marks.length > 1 && marks[1][0] <= now) marks.shift();
  if (!marks.length || marks[0][0] > now) return null;
  const [t0, sec, s, a, sps] = marks[0]; return { sec, s: s + Math.min(1, (now - t0) / sps), a, step: s };
}
function frame() { emit('frame', getPos()); raf = requestAnimationFrame(frame); }
export async function play() {
  audio();
  const song = S.song;
  if (song.loop === 'sec') pos = { a: -1, sec: S.sec, s: song.playFrom.sec === S.sec ? song.playFrom.s : 0 };
  else {
    let a = song.playFrom.a; if (!(a >= 0 && a < song.arr.length)) a = 0;
    pos = { a, s: song.arr[a] === song.playFrom.sec ? song.playFrom.s : 0 };
  }
  const sec = secOfPos(pos); if (sec && pos.s >= secLen(sec)) pos.s = 0;
  S.playing = true; endAt = 0; nextT = ctx.currentTime + .06; marks = [];
  tick(); frame(); emit('play', true);
}
export function stop() {
  if (!S.playing) return;
  S.playing = false; clearTimeout(timer); cancelAnimationFrame(raf);
  for (const id in tg) { try { tg[id].g.gain.cancelScheduledValues(0); tg[id].g.gain.setTargetAtTime(0, ctx.currentTime, .02); } catch (e) { } }
  const old = tg; tg = {}; setTimeout(() => { for (const o of Object.values(old)) try { o.g.disconnect(); } catch (e) { } }, 400);
  marks = []; emit('frame', null); emit('play', false);
}
// 試聴(トラックのチェーンを通す)
export function preview(t, midi, dur = .35, vel = .8) { const c = audio(); playNote(c, trackOut(c, master, tg, t), presetOf(t), midi, c.currentTime + .005, dur, vel); }
export function previewDrum(t, k, v = .9) { const c = audio(); playKit(c, trackOut(c, master, tg, t), t, k, c.currentTime + .005, v, LONG[k] ? 1.5 : 2); }
// ---- 試聴(エフェクト調整用): 選択ノート → セクション先頭2小節 → お試しフレーズ
let audStop = null;
export function audition(t) {
  if (S.playing) return;
  const c = audio(); if (audStop) audStop();
  const gate = c.createGain(); gate.connect(trackOut(c, master, tg, t)); audStop = () => { gate.gain.setTargetAtTime(0, c.currentTime, .03); setTimeout(() => { try { gate.disconnect(); } catch (e) { } }, 500); audStop = null; };
  const sec = secById(S.sec) || S.song.sections[0], sps = 15 / bpmOfSec(sec), now = c.currentTime + .04;
  if (t.type === 'drum') {
    const d = sec.data[t.id], pat = [];
    if (d) for (const [k] of DRUMS) (d.steps[k] || []).slice(0, 32).forEach((v, s) => { if (v) pat.push([k, s, v > 1 ? 1 : .7]); });
    const use = pat.length ? pat : [['kick', 0, 1], ['chh', 0, .7], ['chh', 2, .7], ['snare', 4, 1], ['chh', 4, .7], ['chh', 6, .7], ['kick', 8, 1], ['chh', 8, .7], ['kick', 10, .7], ['chh', 10, .7], ['snare', 12, 1], ['chh', 12, .7], ['chh', 14, .7]];
    for (const [k, s, v] of use) playKit(c, gate, t, k, now + s * sps, v, LONG[k] ? sps * 16 : 2);
    return;
  }
  const P = presetOf(t), d = sec.data[t.id];
  let ns = S.selNotes.size ? [...S.selNotes] : (d ? d.notes : []);
  if (ns.length) { const m0 = Math.min(...ns.map(n => n.s)); ns = ns.filter(n => n.s < m0 + 32).map(n => ({ ...n, s: n.s - m0 })); }
  else {
    const bass = /bass|sub|tri|timp/.test(t.preset), guit = P.amp !== undefined || (t.amp && t.amp.on);
    if (bass) ns = [0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => ({ p: [40, 40, 52, 40, 43, 43, 45, 47][i], s, l: 2, v: .8 }));
    else if (guit) { ns = []; for (const [s, l, r] of [[0, 3, 40], [3, 3, 40], [6, 2, 43], [8, 4, 45], [12, 4, 43]]) for (const iv of [0, 7, 12]) ns.push({ p: r + iv, s, l, v: .85, o: iv ? iv / 100 : 0 }); }
    else ns = [[60, 0], [64, 0], [67, 0], [72, 8], [67, 10], [64, 12]].map(([p, s]) => ({ p, s, l: s ? 2 : 8, v: .8 }));
  }
  for (const n of ns) playNote(c, gate, P, n.p, now + (n.s + (n.o || 0)) * sps, n.l * sps, n.v ?? .8);
}
// つまみを動かしたとき用の短い試聴
export function auditionShort(t) {
  if (S.playing) return;
  const c = audio(); if (audStop) audStop();
  const gate = c.createGain(); gate.connect(trackOut(c, master, tg, t)); audStop = () => { gate.gain.setTargetAtTime(0, c.currentTime, .03); setTimeout(() => { try { gate.disconnect(); } catch (e) { } }, 500); audStop = null; };
  const now = c.currentTime + .02;
  if (t.type === 'drum') { playKit(c, gate, t, 'kick', now, 1); playKit(c, gate, t, 'snare', now + .25, 1); playKit(c, gate, t, 'chh', now + .125, .7); return; }
  const P = presetOf(t), bass = /bass|sub|tri|timp/.test(t.preset), guit = P.amp !== undefined || (t.amp && t.amp.on);
  const ps = S.selNotes.size ? [...S.selNotes].slice(0, 6).map(n => n.p) : bass ? [40] : guit ? [40, 47, 52] : [60, 64, 67];
  ps.forEach((p, i) => playNote(c, gate, P, p, now + (guit ? i * .012 : 0), .55, .85));
}

// リアルタイム演奏(録音用): 押している間鳴らす簡易版
export function liveNote(t, midi, vel = .8) { const c = audio(); playNote(c, trackOut(c, master, tg, t), presetOf(t), midi, c.currentTime + .005, .6, vel); }

// ---- オフライン書き出し(曲全体)。onlyTrack を渡すとそのトラックだけ
export async function renderSong({ loop = false, onlyTrack = null, sr = 44100 } = {}) {
  await preload(S.song);
  const song = S.song, seq = song.arr.map(id => secById(id)).filter(Boolean);
  let len = 0; for (const sec of seq) len += secLen(sec) * 15 / bpmOfSec(sec);
  const oc = new OfflineAudioContext(2, Math.ceil((len + 3.5) * sr), sr), m = chain(oc, oc.destination), map = {};
  const saved = song.tracks.map(t => [t, t.solo]);
  if (onlyTrack) song.tracks.forEach(t => { t.solo = t.id === onlyTrack; });
  try {
    let t = 0;
    for (const sec of seq) { const sps = 15 / bpmOfSec(sec), n = secLen(sec); for (let s = 0; s < n; s++) { scheduleStep(oc, m, map, sec, s, t + (s % 2 ? song.swing / 100 * sps * .5 : 0), false); t += sps; } }
  } finally { saved.forEach(([t, v]) => { t.solo = v; }); }
  const buf = await oc.startRendering(), N = Math.ceil(len * sr);
  let L = buf.getChannelData(0), R = buf.getChannelData(1);
  if (loop) { const fold = a => { const o = new Float32Array(N); o.set(a.subarray(0, N)); for (let i = N; i < a.length; i++)o[i - N] += a[i]; return o; }; L = fold(L); R = fold(R); }
  else { const M = Math.min(L.length, Math.ceil((len + 3) * sr)); L = L.subarray(0, M); R = R.subarray(0, M); }
  return { L, R, sr };
}
