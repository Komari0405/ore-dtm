// PCキーボード / MIDIキーボードでの演奏と録音
import { S, emit, on } from './state.js';
import { toast, clamp, isTyping } from './util.js';
import { curSec, curTrack, td, secLen, pushUndo, persist } from './model.js';
import { audio, master, tg, trackOut, getPos, previewDrum } from './engine.js';
import { playNote, presetOf, DRUMS } from './instruments.js';
import { held, draw } from './roll.js';
import { renderDrum } from './drum.js';

const LOW = 'zsxdcvgbhnjm,', UP = 'q2w3er5t6y7ui';
const voices = new Map();   // key -> {gate, p, start, track}
let recBefore = null;

function noteOn(id, midi, vel = .8) {
  const t = curTrack(); if (voices.has(id)) return;
  const c = audio(), pos = getPos(), inRec = S.rec && pos && pos.sec === curSec().id;
  if (t.type === 'drum') {
    const k = DRUMS[clamp(midi - 36, 0, DRUMS.length - 1)][0]; previewDrum(t, k, vel);
    if (inRec) { const d = td(curSec(), t), s = Math.round(pos.s) % secLen(curSec()); d.steps[k][s] = vel > .9 ? 2 : 1; renderDrum(); }
    voices.set(id, { drum: true }); return;
  }
  const gate = c.createGain(); gate.connect(trackOut(c, master, tg, t));
  playNote(c, gate, presetOf(t), midi, c.currentTime + .003, 8, vel);
  voices.set(id, { gate, p: midi, v: vel, start: inRec ? pos.s : null, track: t, sec: curSec() });
  held.add(midi); draw();
}
function noteOff(id) {
  const v = voices.get(id); if (!v) return; voices.delete(id);
  if (v.drum) return;
  const c = audio(), P = presetOf(v.track); v.gate.gain.setTargetAtTime(0, c.currentTime, Math.max(.02, (P.r || .1) / 3));
  setTimeout(() => { try { v.gate.disconnect(); } catch (e) { } }, 3000);
  held.delete(v.p);
  if (v.start !== null) {
    const pos = getPos(), len = secLen(v.sec); let end = pos && pos.sec === v.sec.id ? pos.s : len; if (end < v.start) end = len;
    let s, l, o = 0;
    if (S.recQ) { s = Math.round(v.start / S.snap) * S.snap % len; l = Math.max(S.snap, Math.round((end - v.start) / S.snap) * S.snap); }
    else { s = Math.floor(v.start); o = +(v.start - s).toFixed(3); l = Math.max(1, Math.round(end - v.start)); }
    l = Math.min(l, len - s);
    const n = { p: v.p, s, l, v: +v.v.toFixed(2) }; if (o > .02) n.o = Math.min(.95, o);
    td(v.sec, v.track).notes.push(n);
  }
  draw();
}

document.addEventListener('keydown', e => {
  if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey || e.repeat || S.view !== 'edit') return;
  const k = e.key.toLowerCase();
  if (k === '[' || k === ']') { S.octave = clamp(S.octave + (k === ']' ? 1 : -1), 1, 7); emit('octave'); toast(`キーボードのオクターブ: C${S.octave}`, 1200); return; }
  let i = LOW.indexOf(k), base = (S.octave + 1) * 12;
  if (i < 0) { i = UP.indexOf(k); base += 12; }
  if (i < 0) return;
  e.preventDefault(); noteOn('k' + k, base + i, .8);
});
document.addEventListener('keyup', e => { const k = e.key.toLowerCase(); noteOff('k' + k); });
window.addEventListener('blur', () => { for (const id of [...voices.keys()]) noteOff(id); });

// 録音の開始/終了(再生と連動)
on('play', playing => {
  if (playing && S.rec) recBefore = JSON.stringify(S.song);
  if (!playing) { for (const id of [...voices.keys()]) noteOff(id); if (recBefore && recBefore !== JSON.stringify(S.song)) { pushUndo(recBefore); persist(); } recBefore = null; }
});

// MIDIキーボード
let midiOn = false;
export async function connectMidi() {
  if (!navigator.requestMIDIAccess) { toast('このブラウザはMIDI機器に対応していません(ChromeかEdgeで開いてね)'); return; }
  try {
    const acc = await navigator.requestMIDIAccess();
    const bind = () => { let n = 0; for (const inp of acc.inputs.values()) { inp.onmidimessage = onMsg; n++; } return n; };
    const n = bind(); acc.onstatechange = bind; midiOn = true;
    toast(n ? `MIDI機器を${n}台つなぎました` : 'MIDI機器が見つかりません(接続してからもう一度押してね)');
    emit('midi', n);
  } catch (e) { toast('MIDI機器の使用が許可されませんでした'); }
}
function onMsg(m) {
  const [st, d1, d2] = m.data, cmd = st & 0xf0;
  if (cmd === 0x90 && d2 > 0) noteOn('m' + d1, d1, clamp(d2 / 127, .05, 1));
  else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) noteOff('m' + d1);
}
