// 音色(シンセ・サンプル・ドラムキット・アンプ)
import { clamp, toast } from './util.js';

// ---- シンセ音色。o: [波形, セント, 音量]
export const PRESETS = {
  square: { n: '8bit スクエア', o: [['square', 0, 1]], a: .003, d: .08, s: .7, r: .04, g: .45, rv: .1, gm: 80 },
  pulse: { n: '8bit パルス25%', o: [['pulse', 0, 1]], a: .003, d: .08, s: .7, r: .04, g: .55, rv: .1, gm: 80 },
  tri: { n: '8bit 三角(ベース向き)', o: [['triangle', 0, 1]], a: .002, d: .05, s: .95, r: .03, g: 1.1, rv: 0, gm: 38 },
  guide: { n: 'ガイドメロ(歌メロ用)', o: [['sine', 0, .8], ['triangle', 0, .35]], a: .012, d: .2, s: .85, r: .08, g: .85, rv: .1, gm: 73 },
  bass: { n: 'シンセベース', o: [['sawtooth', 0, .6], ['square', -1200, .5]], a: .004, d: .2, s: .6, r: .06, g: .7, f: [700, 3], fe: [2400, .12], rv: 0, gm: 38 },
  saw: { n: 'ソウリード', o: [['sawtooth', -7, .6], ['sawtooth', 7, .6]], a: .01, d: .2, s: .7, r: .12, g: .45, f: [3400, 1.5], gm: 81 },
  ssaw: { n: 'スーパーソウ', o: [['sawtooth', -16, .4], ['sawtooth', 0, .4], ['sawtooth', 16, .4], ['sawtooth', -1200, .25]], a: .02, d: .3, s: .75, r: .3, g: .4, f: [5200, .7], rv: .3, gm: 81 },
  pad: { n: 'パッド', o: [['triangle', -6, .6], ['sawtooth', 6, .3]], a: .35, d: .5, s: .85, r: .8, g: .5, f: [1700, .7], rv: .4, gm: 89 },
  pluck: { n: 'プラック', o: [['sawtooth', 0, .7], ['square', 0, .25]], a: .002, d: .28, s: 0, r: .12, g: .7, f: [500, 4], fe: [5200, .12], gm: 46 },
  epiano: { n: 'エレピ(シンセ)', o: [['sine', 0, 1], ['sine', 1200, .25], ['triangle', 0, .2]], a: .004, d: .9, s: .25, r: .35, g: .75, gm: 4 },
  bell: { n: 'ベル', o: [['sine', 0, 1], ['sine', 2169, .35], ['sine', 1200, .2]], a: .002, d: 1.2, s: 0, r: .5, g: .6, rv: .4, gm: 14 },
  organ: { n: 'オルガン', o: [['sine', 0, 1], ['sine', 1200, .5], ['sine', 1902, .3]], a: .01, d: .1, s: 1, r: .08, g: .42, gm: 16 },
  piano: { n: 'ピアノ(シンセ)', o: [['triangle', 0, .8], ['sine', 1200, .35], ['sine', 1902, .08]], a: .002, d: 1.6, s: 0, r: .4, g: .85, f: [4200, .5], rv: .3, gm: 0 },
  strings: { n: 'ストリングス(シンセ)', o: [['sawtooth', -9, .4], ['sawtooth', 0, .4], ['sawtooth', 9, .4]], a: .12, d: .4, s: .85, r: .45, g: .42, f: [2400, .6], rv: .4, gm: 48 },
  stac: { n: 'ストリングス(刻み)', o: [['sawtooth', -8, .45], ['sawtooth', 8, .45]], a: .006, d: .12, s: .25, r: .08, g: .6, f: [3000, .8], rv: .25, gm: 48 },
  brass: { n: 'ブラス(シンセ)', o: [['sawtooth', -5, .5], ['sawtooth', 5, .5], ['square', -1200, .2]], a: .05, d: .3, s: .8, r: .2, g: .5, f: [2600, 1.2], fe: [500, .4], rv: .3, gm: 61 },
  choir: { n: 'クワイア(シンセ)', o: [['sine', 0, .7], ['triangle', -10, .35], ['triangle', 10, .35], ['sine', 1200, .12]], a: .3, d: .5, s: .9, r: .7, g: .6, f: [1500, .8], rv: .55, gm: 52 },
  guitar: { n: 'ディストーションギター(シンセ)', o: [['sawtooth', -6, .5], ['sawtooth', 6, .5]], a: .004, d: .4, s: .7, r: .08, g: .35, ws: 60, f: [3200, 1], rv: .1, gm: 30 },
  koto: { n: '箏(シンセ)', o: [['triangle', 0, .7], ['sawtooth', 0, .25], ['sine', 1200, .2]], a: .001, d: .6, s: 0, r: .25, g: .8, f: [2200, 2], fe: [6000, .08], rv: .35, gm: 107 },
  shami: { n: '三味線(シンセ)', o: [['sawtooth', 0, .6], ['square', 0, .2]], a: .001, d: .25, s: 0, r: .1, g: .7, f: [1800, 5], fe: [7000, .05], rv: .2, gm: 106 },
  shaku: { n: '尺八(シンセ)', o: [['sine', 0, .8], ['triangle', 0, .25]], a: .09, d: .3, s: .85, r: .2, g: .75, f: [2200, .7], vib: [5.2, 18], rv: .45, gm: 77 },
  sub: { n: 'サブベース(808)', o: [['sine', 0, 1], ['triangle', 0, .15]], a: .004, d: .7, s: .75, r: .12, g: 1.1, rv: 0, gm: 38 },
};
const SP = (n, smp, gm, fb, o) => Object.assign({ n, smp, gm, fb, a: .004, r: .12, g: 1, rv: .2 }, o || {});
Object.assign(PRESETS, {
  s_piano: SP('グランドピアノ', 'salamander', 0, 'piano', { r: .35, rv: .3 }),
  s_epiano: SP('エレピ', 'gm:electric_piano_1', 4, 'epiano', { r: .3, rv: .25 }),
  s_bass_f: SP('エレキベース(指弾き)', 'gm:electric_bass_finger', 33, 'bass', { r: .08, rv: 0 }),
  s_bass_p: SP('エレキベース(ピック)', 'gm:electric_bass_pick', 34, 'bass', { r: .08, rv: 0 }),
  s_slap: SP('スラップベース', 'gm:slap_bass_1', 36, 'bass', { r: .08, rv: 0 }),
  s_abass: SP('ウッドベース', 'gm:acoustic_bass', 32, 'bass', { r: .1, rv: .05 }),
  s_gt_clean: SP('エレキギター(クリーン)', 'gm:electric_guitar_clean', 27, 'pluck', { r: .12, rv: .2, amp: 2 }),
  s_gt_od: SP('エレキギター(オーバードライブ)', 'gm:overdriven_guitar', 29, 'guitar', { r: .1, rv: .15, amp: 4 }),
  s_gt_dist: SP('エレキギター(ディストーション)', 'gm:distortion_guitar', 30, 'guitar', { r: .1, rv: .12, amp: 6 }),
  s_gt_mute: SP('エレキギター(ミュート刻み)', 'gm:electric_guitar_muted', 28, 'guitar', { r: .05, rv: .1, amp: 6 }),
  s_gt_ac: SP('アコースティックギター', 'gm:acoustic_guitar_steel', 25, 'pluck', { r: .2, rv: .25 }),
  s_strings: SP('ストリングス', 'gm:string_ensemble_1', 48, 'strings', { a: .06, r: .4, rv: .4 }),
  s_cello: SP('チェロ', 'gm:cello', 42, 'strings', { a: .04, r: .3, rv: .35 }),
  s_brass: SP('ブラスセクション', 'gm:brass_section', 61, 'brass', { a: .02, r: .25, rv: .3 }),
  s_horn: SP('ホルン', 'gm:french_horn', 60, 'brass', { a: .03, r: .3, rv: .4 }),
  s_choir: SP('クワイア', 'gm:choir_aahs', 52, 'choir', { a: .08, r: .5, rv: .5 }),
  s_flute: SP('フルート', 'gm:flute', 73, 'shaku', { a: .03, r: .2, rv: .35 }),
  s_harp: SP('ハープ', 'gm:orchestral_harp', 46, 'koto', { r: .4, rv: .35 }),
  s_timp: SP('ティンパニ', 'gm:timpani', 47, 'tri', { r: .5, rv: .3 }),
  s_koto: SP('箏', 'gm:koto', 107, 'koto', { r: .3, rv: .35 }),
  s_shami: SP('三味線', 'gm:shamisen', 106, 'shami', { r: .12, rv: .2 }),
  s_shaku: SP('尺八', 'gm:shakuhachi', 77, 'shaku', { a: .03, r: .25, rv: .45 }),
});
export const presetOf = t => PRESETS[t.preset] || PRESETS.square;

// ---- ドラムの行
export const DRUMS = [['kick', 'キック'], ['snare', 'スネア'], ['clap', 'クラップ'], ['chh', 'ハイハット'], ['ohh', 'オープンHH'], ['ride', 'ライド'], ['tomh', 'ハイタム'], ['tom', 'ロータム'],
  ['rim', 'リム'], ['crash', 'クラッシュ'], ['taiko', 'タイコ'], ['impact', 'インパクト'], ['shaker', 'シェイカー'], ['riser', 'ライザー(1小節)'], ['revcym', '逆シンバル(1小節)']];
export const GM = { kick: 36, snare: 38, clap: 39, chh: 42, ohh: 46, ride: 51, tomh: 48, tom: 45, rim: 37, crash: 49, taiko: 41, impact: 35, shaker: 70, revcym: 57 };
export const LONG = { riser: 1, revcym: 1 };   // 1小節かけて鳴る行

// ---- 共通の音処理
const PW = new WeakMap(), NB = new WeakMap(), RV = new WeakMap();
function pulseWave(c) { let w = PW.get(c); if (!w) { const N = 64, re = new Float32Array(N), im = new Float32Array(N); for (let n = 1; n < N; n++)re[n] = 2 / (n * Math.PI) * Math.sin(n * Math.PI * .25); w = c.createPeriodicWave(re, im); PW.set(c, w); } return w; }
function noise(c) { let b = NB.get(c); if (!b) { b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++)d[i] = Math.random() * 2 - 1; NB.set(c, b); } const s = c.createBufferSource(); s.buffer = b; return s; }
const SH = {}; function shape(k) { if (!SH[k]) { const n = 1024, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; a[i] = (1 + k) * x / (1 + k * Math.abs(x)); } SH[k] = a; } return SH[k]; }
function reversed(b) { let r = RV.get(b); if (!r) { r = new AudioBuffer({ length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate }); for (let ch = 0; ch < b.numberOfChannels; ch++) { const s = b.getChannelData(ch), d = r.getChannelData(ch); for (let i = 0, n = s.length; i < n; i++)d[i] = s[n - 1 - i]; } RV.set(b, r); } return r; }

// ---- 音を鳴らす(シンセ/サンプル/プラグインの入口)
export const PLUG = {};   // プラグイン音源(plugins.js が登録)
export function playNote(c, out, P, midi, t, dur, vel) {
  if (P.plug) { const I = PLUG[P.plug]; if (I && I.ready) return I.play(c, out, P.pi, midi, t, dur, vel); if (I && !I.loading) I.load(); return playNote(c, out, PRESETS.piano, midi, t, dur, vel); }
  if (P.smp) return playSample(c, out, P, midi, t, dur, vel);
  const f = 440 * 2 ** ((midi - 69) / 12), g = c.createGain(), pk = vel * (P.g || 1) * .3;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + P.a); g.gain.setTargetAtTime(pk * P.s, t + P.a, P.d / 3 + .001);
  const end = Math.max(t + dur, t + P.a); g.gain.setTargetAtTime(0, end, P.r / 3 + .001);
  let node = g;
  if (P.f) {
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = P.f[1];
    if (P.fe) { fl.frequency.setValueAtTime(P.fe[0], t); fl.frequency.setTargetAtTime(P.f[0], t, P.fe[1] / 3); } else fl.frequency.value = P.f[0];
    g.connect(fl); node = fl;
  }
  node.connect(out);
  const stop = end + P.r * 2.5 + .05;
  let lg = null; if (P.vib) { const lfo = c.createOscillator(); lfo.frequency.value = P.vib[0]; lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(P.vib[1], t + .35); lfo.connect(lg); lfo.start(t); lfo.stop(stop); }
  let src = g; if (P.ws) { const sh = c.createWaveShaper(); sh.curve = shape(P.ws); sh.oversample = '2x'; const pre = c.createGain(); pre.connect(sh); sh.connect(g); src = pre; }
  for (const [type, cent, gain] of P.o) {
    const o = c.createOscillator();
    if (type === 'pulse') o.setPeriodicWave(pulseWave(c)); else o.type = type;
    o.frequency.value = f; o.detune.value = cent; const og = c.createGain(); og.gain.value = gain; o.connect(og); og.connect(src); if (lg) lg.connect(o.detune); o.start(t); o.stop(stop);
  }
}

// ---- 読み込み状態の表示
export let loadingN = 0;
const ldL = [];
export const onLoading = f => ldL.push(f);
export function busyLoad(p) { loadingN++; ldL.forEach(f => f(loadingN)); return p.finally(() => { loadingN--; ldL.forEach(f => f(loadingN)); }); }
let DEC = null;
export const dec = ab => (DEC || (DEC = new OfflineAudioContext(1, 1, 44100))).decodeAudioData(ab);
export function peakNorm(b, target) { let p = 0; const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 3) { const a = Math.abs(d[i]); if (a > p) p = a; } return p > 0 ? Math.min(8, target / p) : 1; }

// ---- 生楽器サンプル(Salamander / FluidR3_GM)
export const SMP = {};
function noteNum(n) { const m = /^([A-G])(b?)(-?\d)$/.exec(n); return m ? 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] - (m[2] ? 1 : 0) : -1; }
export function loadSmp(key) {
  if (SMP[key]) return SMP[key].p;
  const o = { m: new Map(), keys: [], ready: false }; SMP[key] = o;
  o.p = busyLoad((async () => {
    if (key === 'salamander') {
      const N = [['C', 0], ['Ds', 3], ['Fs', 6], ['A', 9]], jobs = [];
      for (let oc = 0; oc <= 8; oc++)for (const [nm, off] of N) {
        const m = 12 * (oc + 1) + off; if (m < 21 || m > 108) continue;
        jobs.push(fetch(`https://tonejs.github.io/audio/salamander/${nm}${oc}.mp3`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(dec).then(b => o.m.set(m, b)));
      }
      await Promise.all(jobs);
    } else {
      const txt = await (await fetch(`https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/${key.slice(3)}-mp3.js`)).text(), re = /"([A-G]b?-?\d)":\s*"data:audio\/mp3;base64,([^"]+)"/g, jobs = []; let mm;
      while ((mm = re.exec(txt))) { const n = noteNum(mm[1]), b64 = mm[2]; if (n < 0) continue; jobs.push(dec(Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)).buffer).then(b => o.m.set(n, b)).catch(() => { })); }
      await Promise.all(jobs);
    }
    o.keys = [...o.m.keys()].sort((a, b) => a - b); if (!o.keys.length) throw 0;
    const ref = o.m.get(o.keys.reduce((a, b) => Math.abs(b - 60) < Math.abs(a - 60) ? b : a)); o.norm = peakNorm(ref, .55); o.ready = true;
  })()).catch(() => { delete SMP[key]; toast('音源を読み込めませんでした(ネット接続を確認してね)'); });
  return o.p;
}
function playSample(c, out, P, midi, t, dur, vel) {
  const o = SMP[P.smp];
  if (!o || !o.ready) { if (!o) loadSmp(P.smp); return playNote(c, out, PRESETS[P.fb] || PRESETS.square, midi, t, dur, vel); }
  let n0 = o.keys[0]; for (const k of o.keys) if (Math.abs(k - midi) < Math.abs(n0 - midi)) n0 = k;
  const s = c.createBufferSource(); s.buffer = o.m.get(n0); s.playbackRate.value = 2 ** ((midi - n0) / 12);
  const g = c.createGain(), pk = vel ** 1.3 * o.norm * (P.g || 1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + P.a);
  const end = Math.max(t + dur, t + P.a); g.gain.setTargetAtTime(0, end, P.r / 3 + .001); s.connect(g).connect(out); s.start(t); s.stop(end + P.r * 3 + .05);
}

// ---- ゾーン型サンプラー(SF2 / SFZ / WAV プラグイン共通)
export function playZones(c, out, zones, midi, t, dur, vel, norm = 1) {
  const v127 = Math.round(vel * 127);
  let zs = zones.filter(z => midi >= z.lo && midi <= z.hi && v127 >= z.vlo && v127 <= z.vhi);
  if (!zs.length) zs = zones.filter(z => midi >= z.lo && midi <= z.hi);
  if (!zs.length && zones.length) { let best = zones[0]; for (const z of zones) if (Math.abs(z.root - midi) < Math.abs(best.root - midi)) best = z; zs = [best]; }
  for (const z of zs) {
    if (!z.buf) continue;
    const s = c.createBufferSource(); s.buffer = z.buf;
    s.playbackRate.value = 2 ** (((midi - z.root) * 100 + (z.tune || 0)) / 1200);
    if (z.loop) { s.loop = true; s.loopStart = z.loop[0]; s.loopEnd = z.loop[1]; }
    const g = c.createGain(), pk = norm * (z.gain ?? 1) * vel ** 1.4, a = Math.max(.002, z.a || 0), sus = z.loop ? (z.sus ?? 1) : (z.sus ?? 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + a);
    if (z.d) g.gain.setTargetAtTime(pk * sus, t + a, z.d / 3);
    const end = Math.max(t + dur, t + a), r = Math.max(.03, Math.min(z.r || .15, 4));
    g.gain.setTargetAtTime(0, end, r / 3);
    let node = g; if (z.pan) { const p = c.createStereoPanner(); p.pan.value = clamp(z.pan, -1, 1); g.connect(p); node = p; }
    s.connect(g); node.connect(out); s.start(t, z.off || 0); s.stop(end + r * 3 + .05);
  }
}

// ---- ドラムキット
const VC = 'https://smpldsnds.github.io/sgossner-vcsl/', DMU = 'https://smpldsnds.github.io/drum-machines/';
const MS = 'Membranophones/Struck Membranophones/', IS = 'Idiophones/Struck Idiophones/';
export const KITS = {
  synth: { n: 'シンセドラム' },
  acoustic: {
    n: '生ドラム', m: {
      kick: [VC + MS + 'Bass Drum 1/BDrumNew_hit_v5_rr1_Sum', VC + MS + 'Bass Drum 1/BDrumNew_hit_v7_rr1_Sum'], snare: [VC + MS + 'Snare Drum, Modern 1/Snare2_HitSN_v7_rr1_Mid', VC + MS + 'Snare Drum, Modern 1/Snare2_HitSN_v9_rr1_Mid'],
      chh: [VC + IS + 'Hi-Hat Cymbal/HiHat_HitC_v3_rr1_Mid', VC + IS + 'Hi-Hat Cymbal/HiHat_HitC_v4_rr1_Mid'], ohh: [VC + IS + 'Hi-Hat Cymbal/HiHat_HitO_rr1_Mid'],
      ride: [VC + IS + 'Suspended Cymbal 1/susCymb1_hit_stick_mp1', VC + IS + 'Suspended Cymbal 1/susCymb1_hit_stick_f1'],
      tomh: [VC + MS + 'Tom 1/Stick/TomH_HitS_v3_rr1_Mid', VC + MS + 'Tom 1/Stick/TomH_HitS_v4_rr1_Mid'], tom: [VC + MS + 'Tom 2/Stick/TomL_HitS_v3_rr1_Mid', VC + MS + 'Tom 2/Stick/TomL_HitS_v4_rr1_Mid'],
      rim: [VC + MS + 'Snare Drum, Modern 2/Snare3M_Xstick_v2_rr1_Mid'], crash: [VC + IS + 'Clash Cymbals 1/cymbal_crash1_mf1', VC + IS + 'Clash Cymbals 1/cymbal_crash1_ff2'],
      taiko: [VC + MS + 'Bass Drum 2/bassdrum_hit_f', VC + MS + 'Bass Drum 2/bassdrum_hit_ff'],
    }, lv: { chh: .5, ohh: .6, rim: .6, crash: .8, tom: .85, tomh: .85, ride: .55 },
  },
  tr808: {
    n: 'TR-808', m: {
      kick: [DMU + 'TR-808/kick/bd0025', DMU + 'TR-808/kick/bd0050'], snare: [DMU + 'TR-808/snare/sd2525'], clap: [DMU + 'TR-808/clap/cp'], chh: [DMU + 'TR-808/hihat-close/ch'], ohh: [DMU + 'TR-808/hihat-open/oh25'],
      tomh: [DMU + 'TR-808/tom-hi/ht50'], tom: [DMU + 'TR-808/tom-low/lt50'], rim: [DMU + 'TR-808/rimshot/rs'], crash: [DMU + 'TR-808/cymbal/cy5050'], shaker: [DMU + 'TR-808/maraca/ma'],
    }, lv: { chh: .55, ohh: .6, shaker: .5, rim: .7, crash: .7 },
  },
  lm2: {
    n: 'LM-2', m: {
      kick: [DMU + 'LM-2/kick'], snare: [DMU + 'LM-2/snare-m', DMU + 'LM-2/snare-h'], clap: [DMU + 'LM-2/clap'], chh: [DMU + 'LM-2/hhclosed'], ohh: [DMU + 'LM-2/hhopen'], ride: [DMU + 'LM-2/ride'],
      tomh: [DMU + 'LM-2/tom-h'], tom: [DMU + 'LM-2/tom-l'], rim: [DMU + 'LM-2/stick-m'], crash: [DMU + 'LM-2/crash'], shaker: [DMU + 'LM-2/cabasa'],
    }, lv: { chh: .55, ohh: .6, shaker: .5, crash: .7, ride: .6 },
  },
};
export const KB = {};
export function loadKit(kit) {
  const K = KITS[kit]; if (!K || !K.m) return Promise.resolve();
  if (KB[kit]) return KB[kit].p;
  const o = { b: {}, ready: false }; KB[kit] = o;
  o.p = busyLoad(Promise.all(Object.entries(K.m).map(([k, us]) => Promise.all(us.map(u => fetch(encodeURI(u) + '.m4a').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(dec).then(b => ({ b, n: peakNorm(b, .8) })))).then(arr => { o.b[k] = arr; })))
    .then(() => { o.ready = true; })).catch(() => { delete KB[kit]; toast('ドラムキットを読み込めませんでした'); });
  return o.p;
}
function playBuf(c, out, b, t, gain, rev, maxDur) {
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = rev ? reversed(b) : b; g.gain.value = gain; s.connect(g).connect(out);
  if (rev && maxDur) { const off = Math.max(0, b.duration - maxDur); s.start(t + Math.max(0, maxDur - b.duration), off); } else s.start(t);
}
// 1音のドラム。track.custom にWAVプラグインが割り当てられていればそれを使う
export function playKit(c, out, tr, k, t, v, barDur = 2) {
  const cu = tr.custom && tr.custom[k];
  if (cu && PLUG[cu]) { const I = PLUG[cu]; if (I.ready && I.oneShot) { playBuf(c, out, I.oneShot, t, v * I.norm); return; } if (!I.loading) I.load(); }
  const kit = tr.kit || 'synth', o = KB[kit], K = KITS[kit];
  if (K && K.m && !o) loadKit(kit);
  if (k === 'revcym') {
    const cr = o && o.ready && o.b.crash; if (cr) { playBuf(c, out, cr[cr.length - 1].b, t, v * cr[cr.length - 1].n * .8, true, barDur); return; }
    return synthDrum(c, out, k, t, v, barDur);
  }
  const arr = o && o.ready && o.b[k];
  if (!arr) return synthDrum(c, out, k, t, v, barDur);
  const x = v >= 1 && arr[1] ? arr[1] : arr[0];
  playBuf(c, out, x.b, t, v * x.n * ((K.lv && K.lv[k]) || 1));
}

// ---- シンセドラム
function env(c, t, pk, dec) { const g = c.createGain(); g.gain.setValueAtTime(pk, t); g.gain.exponentialRampToValueAtTime(.001, t + dec); return g; }
function nz(c, out, t, type, freq, q, pk, dec) { const n = noise(c), fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q; n.connect(fl).connect(env(c, t, pk, dec)).connect(out); n.start(t); n.stop(t + dec + .02); }
function tone(c, out, t, type, f0, f1, sweep, pk, dec) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + sweep); o.connect(env(c, t, pk, dec)).connect(out); o.start(t); o.stop(t + dec + .02); }
export function synthDrum(c, out, k, t, v, barDur = 2) {
  if (k === 'kick') { tone(c, out, t, 'sine', 165, 42, .12, v * 1.15, .38); tone(c, out, t, 'square', 900, 200, .01, v * .12, .012); }
  else if (k === 'snare') { nz(c, out, t, 'highpass', 1200, .7, v * .6, .18); tone(c, out, t, 'triangle', 230, 160, .08, v * .5, .1); }
  else if (k === 'clap') {
    const n = noise(c), b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 1400; b.Q.value = 1.2; const g = c.createGain(); g.gain.setValueAtTime(0, t);
    for (const d of [0, .012, .024]) { g.gain.setValueAtTime(v * .8, t + d); g.gain.exponentialRampToValueAtTime(.05, t + d + .01); }
    g.gain.setValueAtTime(v * .7, t + .035); g.gain.exponentialRampToValueAtTime(.001, t + .22); n.connect(b).connect(g).connect(out); n.start(t); n.stop(t + .25);
  }
  else if (k === 'chh') nz(c, out, t, 'highpass', 7500, .7, v * .32, .05);
  else if (k === 'ohh') nz(c, out, t, 'highpass', 7000, .7, v * .28, .32);
  else if (k === 'ride') { nz(c, out, t, 'bandpass', 8500, .8, v * .22, .9); tone(c, out, t, 'square', 3300, 3200, .1, v * .03, .5); }
  else if (k === 'tomh') tone(c, out, t, 'sine', 320, 150, .2, v * .8, .28);
  else if (k === 'tom') tone(c, out, t, 'sine', 210, 95, .25, v * .85, .32);
  else if (k === 'rim') { tone(c, out, t, 'triangle', 1700, 1500, .02, v * .45, .035); nz(c, out, t, 'bandpass', 3200, 2, v * .3, .03); }
  else if (k === 'crash') nz(c, out, t, 'highpass', 4500, .5, v * .34, 1.3);
  else if (k === 'taiko') { tone(c, out, t, 'sine', 130, 55, .22, v * 1.1, .5); nz(c, out, t, 'lowpass', 900, .8, v * .5, .25); }
  else if (k === 'impact') { tone(c, out, t, 'sine', 90, 28, .8, v * .9, 1.8); nz(c, out, t, 'lowpass', 1400, .6, v * .6, 1.4); nz(c, out, t, 'highpass', 3000, .5, v * .2, 1.6); }
  else if (k === 'shaker') nz(c, out, t, 'bandpass', 6500, 1.2, v * .3, .06);
  else if (k === 'riser' || k === 'revcym') {
    const D = barDur, n = noise(c), f = c.createBiquadFilter(), g = c.createGain();
    f.type = k === 'riser' ? 'bandpass' : 'highpass'; f.Q.value = k === 'riser' ? 2.5 : .5;
    f.frequency.setValueAtTime(k === 'riser' ? 300 : 3000, t); f.frequency.exponentialRampToValueAtTime(k === 'riser' ? 9000 : 6000, t + D);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v * (k === 'riser' ? .4 : .35), t + D * .98); g.gain.linearRampToValueAtTime(0, t + D);
    n.loop = true; n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + D + .02);
    if (k === 'riser') { const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + D); og.gain.setValueAtTime(.0001, t); og.gain.exponentialRampToValueAtTime(v * .06, t + D * .98); og.gain.linearRampToValueAtTime(0, t + D); o.connect(og).connect(out); o.start(t); o.stop(t + D + .02); }
  }
}

// ---- ギターアンプ
export const AMP0 = { on: true, gain: 5, bass: 6, mid: 5, treble: 6, pres: 5, level: 7 };
let AC = null;
function ampCurve() { if (!AC) { AC = new Float32Array(4096); for (let i = 0; i < 4096; i++) { const x = i / 4095 * 2 - 1; AC[i] = Math.tanh(2.2 * x + .15 * x * x) / Math.tanh(2.2); } } return AC; }
export function buildAmp(c) {
  const pre = c.createGain(), hp = c.createBiquadFilter(), sh = c.createWaveShaper(), b = c.createBiquadFilter(), m = c.createBiquadFilter(), tr = c.createBiquadFilter(), pr = c.createBiquadFilter(), cab = c.createBiquadFilter(), cab2 = c.createBiquadFilter(), post = c.createGain();
  hp.type = 'highpass'; hp.frequency.value = 90; sh.curve = ampCurve(); sh.oversample = '4x'; b.type = 'lowshelf'; b.frequency.value = 140; m.type = 'peaking'; m.frequency.value = 750; m.Q.value = .8; tr.type = 'highshelf'; tr.frequency.value = 2600;
  pr.type = 'peaking'; pr.frequency.value = 4800; pr.Q.value = 1.1; cab.type = 'lowpass'; cab.frequency.value = 5400; cab.Q.value = .9; cab2.type = 'highpass'; cab2.frequency.value = 75;
  pre.connect(hp).connect(sh).connect(b).connect(m).connect(tr).connect(pr).connect(cab).connect(cab2).connect(post);
  return { in: pre, out: post, set(a) { const gn = clamp(+a.gain || 0, 0, 10); pre.gain.value = .6 * 10 ** (gn / 4); b.gain.value = (a.bass - 5) * 2.4; m.gain.value = (a.mid - 5) * 2.4; tr.gain.value = (a.treble - 5) * 2.4; pr.gain.value = (a.pres - 5) * 2; post.gain.value = (a.level / 10) * 1.4 / (1 + gn * .3); } };
}
export function cleanAmp(a) { const o = { ...AMP0 }; if (a && typeof a === 'object') { o.on = !!a.on; for (const k of ['gain', 'bass', 'mid', 'treble', 'pres', 'level']) o[k] = clamp(Number.isFinite(+a[k]) ? +a[k] : AMP0[k], 0, 10); } return o; }
export function presetDefaults(t) { const P = PRESETS[t.preset]; if (P && P.amp !== undefined && !(t.amp && t.amp.on)) t.amp = { ...AMP0, gain: P.amp }; }

// 曲で使う音源を先に読み込む
export function preload(song) {
  const ps = [];
  for (const t of song.tracks) {
    if (t.type === 'drum') {
      if (t.kit && t.kit !== 'synth') ps.push(loadKit(t.kit));
      for (const id of Object.values(t.custom || {})) { const I = PLUG[id]; if (I && !I.ready) ps.push(I.load()); }
    } else {
      const P = PRESETS[t.preset]; if (!P) continue;
      if (P.smp) ps.push(loadSmp(P.smp));
      if (P.plug && PLUG[P.plug]) { const I = PLUG[P.plug]; ps.push(I.load().then(() => I.prep(P.pi))); }
    }
  }
  return Promise.all(ps.map(p => p && p.catch ? p.catch(() => { }) : p));
}
export function isLoading(t) {
  if (t.type === 'drum') { const K = KITS[t.kit]; return !!(K && K.m && !(KB[t.kit] && KB[t.kit].ready)); }
  const P = PRESETS[t.preset]; if (!P) return false;
  if (P.smp) return !(SMP[P.smp] && SMP[P.smp].ready);
  if (P.plug) return !(PLUG[P.plug] && PLUG[P.plug].ready);
  return false;
}
