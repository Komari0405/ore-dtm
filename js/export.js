// 書き出し(WAV / MP3 / MIDI / UST / MusicXML / zip)
import { S } from './state.js';
import { clamp, toast } from './util.js';
import { secById, secLen, spb, TS } from './model.js';
import { DRUMS, GM, presetOf } from './instruments.js';

// ---- zip(無圧縮)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++)c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc(d) { let c = ~0; for (let i = 0; i < d.length; i++)c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
export function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), c = crc(f.data), sz = f.data.length, h = new DataView(new ArrayBuffer(30)), ce = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true); h.setUint32(14, c, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true); h.setUint16(26, nm.length, true);
    ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint16(8, 0x0800, true); ce.setUint16(14, 0x21, true); ce.setUint32(16, c, true); ce.setUint32(20, sz, true); ce.setUint32(24, sz, true); ce.setUint16(28, nm.length, true); ce.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data); cen.push(new Uint8Array(ce.buffer), nm); off += 30 + nm.length + sz;
  }
  const cs = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)]);
}

// ---- WAV
export function wav({ L, R, sr }) {
  const n = L.length, b = new ArrayBuffer(44 + n * 4), v = new DataView(b), ws = (o, s) => { for (let i = 0; i < s.length; i++)v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0, o = 44; i < n; i++, o += 4) { const l = clamp(L[i], -1, 1), r = clamp(R[i], -1, 1); v.setInt16(o, l < 0 ? l * 32768 : l * 32767, true); v.setInt16(o + 2, r < 0 ? r * 32768 : r * 32767, true); }
  return new Uint8Array(b);
}

// ---- MP3(lamejs を必要なときだけ読み込む)
function loadLame() {
  if (window.lamejs) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js'; s.onload = res; s.onerror = () => rej(new Error('lame')); document.head.append(s); });
}
export async function mp3({ L, R, sr }, kbps = 192) {
  await loadLame();
  const enc = new lamejs.Mp3Encoder(2, sr, kbps), out = [], N = 1152, l16 = new Int16Array(N), r16 = new Int16Array(N);
  for (let i = 0; i < L.length; i += N) {
    const n = Math.min(N, L.length - i);
    for (let j = 0; j < n; j++) { l16[j] = clamp(L[i + j], -1, 1) * 32767; r16[j] = clamp(R[i + j], -1, 1) * 32767; }
    const b = enc.encodeBuffer(n === N ? l16 : l16.subarray(0, n), n === N ? r16 : r16.subarray(0, n)); if (b.length) out.push(new Uint8Array(b));
    if (i % (N * 200) === 0) await new Promise(r => setTimeout(r));
  }
  const f = enc.flush(); if (f.length) out.push(new Uint8Array(f));
  return new Blob(out, { type: 'audio/mpeg' });
}

// ---- 曲を1本の時間軸に並べる(セクションのテンポ・拍子つき)
export function flatten() {
  const segs = []; let at = 0;
  for (const id of S.song.arr) { const sec = secById(id); if (!sec) continue; segs.push({ sec, at, len: secLen(sec), bpm: sec.bpm || S.song.bpm }); at += secLen(sec); }
  return { segs, total: at };
}

// ---- MIDI(歌詞・テンポ変更・拍子つき)
export function midiFile() {
  const tps = 120, vlq = n => { n = Math.max(0, Math.round(n)); const a = [n & 127]; while (n >>= 7) a.unshift((n & 127) | 128); return a; }, u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  const trk = evs => { evs.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let last = 0; const d = []; for (const [t, , by] of evs) { d.push(...vlq(t - last), ...by); last = t; } d.push(0, 0xff, 0x2f, 0); return [0x4d, 0x54, 0x72, 0x6b, ...u32(d.length), ...d]; };
  const enc = s => [...new TextEncoder().encode(s)], { segs } = flatten();
  const head = []; let lastBpm = 0, lastTs = '';
  for (const g of segs) {
    if (g.bpm !== lastBpm) { const us = Math.round(60e6 / g.bpm); head.push([g.at * tps, 0, [0xff, 0x51, 3, us >> 16 & 255, us >> 8 & 255, us & 255]]); lastBpm = g.bpm; }
    if (g.sec.ts !== lastTs) { const [nu, de] = g.sec.ts.split('/').map(Number); head.push([g.at * tps, 0, [0xff, 0x58, 4, nu, Math.log2(de), 24, 8]]); lastTs = g.sec.ts; }
  }
  const nm = enc(S.song.name); head.push([0, 0, [0xff, 3, ...vlq(nm.length), ...nm]]);
  const out = [trk(head)]; let ch = 0;
  for (const t of S.song.tracks) {
    const tn = enc(t.name), ev = [[0, 0, [0xff, 3, ...vlq(tn.length), ...tn]]];
    if (t.type === 'drum') {
      for (const g of segs) { const d = g.sec.data[t.id]; if (!d) continue; for (const [k] of DRUMS) { const n = GM[k]; if (!n || !d.steps[k]) continue; d.steps[k].slice(0, g.len).forEach((v, s) => { if (v) ev.push([(g.at + s) * tps, 1, [0x99, n, v > 1 ? 118 : 88]], [(g.at + s) * tps + 60, 0, [0x89, n, 0]]); }); } }
    } else {
      if (ch === 9) ch++; const c = ch++ % 16; ev.push([0, 0, [0xC0 | c, (presetOf(t).gm || 0) & 127]]);
      for (const g of segs) {
        const d = g.sec.data[t.id]; if (!d) continue;
        for (const n of d.notes) {
          if (n.s >= g.len) continue; const st = Math.round((g.at + n.s + (n.o || 0)) * tps), en = Math.round((g.at + Math.min(n.s + n.l, g.len)) * tps);
          if (n.ly) { const ly = enc(n.ly); ev.push([st, 1, [0xff, 5, ...vlq(ly.length), ...ly]]); }
          ev.push([st, 2, [0x90 | c, n.p, clamp(Math.round((n.v ?? .8) * 127), 1, 127)]], [en, 0, [0x80 | c, n.p, 0]]);
        }
      }
    }
    out.push(trk(ev));
  }
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, out.length >> 8, out.length & 255, 1, 224, ...out.flat()]);
}

// ---- 歌メロ(1声)を取り出す: 重なりは上の音を優先
function monoLine(t) {
  const { segs, total } = flatten(), ns = [];
  for (const g of segs) { const d = g.sec.data[t.id]; if (!d) continue; for (const n of d.notes) if (n.s < g.len) ns.push({ s: g.at + n.s, l: Math.min(n.l, g.len - n.s), p: n.p, ly: n.ly || '' }); }
  ns.sort((a, b) => a.s - b.s || b.p - a.p);
  const line = []; for (const n of ns) { const last = line[line.length - 1]; if (last && n.s < last.s + last.l) { if (n.s === last.s) continue; last.l = n.s - last.s; } line.push({ ...n }); }
  return { line, segs, total };
}

// ---- UST(UTAU / OpenUtau)
export function ust(t) {
  const { line, segs } = monoLine(t), bpmAt = s => { let b = S.song.bpm; for (const g of segs) if (g.at <= s) b = g.bpm; return b; };
  let out = `[#VERSION]\r\nUST Version1.2\r\nCharset=UTF-8\r\n[#SETTING]\r\nTempo=${(segs[0] ? segs[0].bpm : S.song.bpm).toFixed(2)}\r\nTracks=1\r\nProjectName=${S.song.name}\r\nMode2=True\r\n`;
  let i = 0, at = 0, lastBpm = segs[0] ? segs[0].bpm : S.song.bpm;
  const push = (len, ly, p, s) => { const b = bpmAt(s); out += `[#${String(i++).padStart(4, '0')}]\r\nLength=${len * 120}\r\nLyric=${ly}\r\nNoteNum=${p}\r\nPreUtterance=\r\n${b !== lastBpm ? `Tempo=${b.toFixed(2)}\r\n` : ''}`; lastBpm = b; };
  for (const n of line) { if (n.s > at) push(n.s - at, 'R', 60, at); push(n.l, n.ly || 'ら', n.p, n.s); at = n.s + n.l; }
  return out + '[#TRACKEND]\r\n';
}

// ---- MusicXML(VOICEVOX / Synthesizer V / NEUTRINO などで読める)
const STEP = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
const TYPES = [[16, 'whole', 0], [12, 'half', 1], [8, 'half', 0], [6, 'quarter', 1], [4, 'quarter', 0], [3, 'eighth', 1], [2, 'eighth', 0], [1, '16th', 0]];
const xe = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function musicXml(t) {
  const { line, segs } = monoLine(t);
  // 小節の区切りを作る
  const bars = []; for (const g of segs) { const L = spb(g.sec); for (let b = 0; b < g.sec.bars; b++) bars.push({ at: g.at + b * L, len: L, sec: g.sec, first: b === 0, bpm: g.bpm }); }
  const parts = (dur) => { const r = []; while (dur > 0) { const tp = TYPES.find(x => x[0] <= dur); r.push(tp); dur -= tp[0]; } return r; };
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="3.1"><work><work-title>${xe(S.song.name)}</work-title></work><part-list><score-part id="P1"><part-name>${xe(t.name)}</part-name></score-part></part-list><part id="P1">`;
  let lastTs = '', lastBpm = 0, ni = 0;
  bars.forEach((bar, bi) => {
    xml += `<measure number="${bi + 1}">`;
    if (bar.sec.ts !== lastTs) { const [nu, de] = bar.sec.ts.split('/'); xml += `<attributes>${bi === 0 ? '<divisions>4</divisions><key><fifths>0</fifths></key>' : ''}<time><beats>${nu}</beats><beat-type>${de}</beat-type></time>${bi === 0 ? '<clef><sign>G</sign><line>2</line></clef>' : ''}</attributes>`; lastTs = bar.sec.ts; }
    if (bar.bpm !== lastBpm) { xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bar.bpm}</per-minute></metronome></direction-type><sound tempo="${bar.bpm}"/></direction>`; lastBpm = bar.bpm; }
    let at = bar.at; const end = bar.at + bar.len;
    const emit = (dur, n, tieStart, tieStop, lyric) => {
      for (const [k, [d, type, dot]] of parts(dur).entries()) {
        const ts = tieStart || k < parts(dur).length - 1, tp = tieStop || k > 0;
        if (!n) { xml += `<note><rest/><duration>${d}</duration><type>${type}</type>${dot ? '<dot/>' : ''}</note>`; continue; }
        const [st, al] = STEP[n.p % 12], oc = Math.floor(n.p / 12) - 1;
        xml += `<note><pitch><step>${st}</step>${al ? `<alter>${al}</alter>` : ''}<octave>${oc}</octave></pitch><duration>${d}</duration>${tp ? '<tie type="stop"/>' : ''}${ts ? '<tie type="start"/>' : ''}<type>${type}</type>${dot ? '<dot/>' : ''}`;
        if (tp || ts) xml += `<notations>${tp ? '<tied type="stop"/>' : ''}${ts ? '<tied type="start"/>' : ''}</notations>`;
        if (lyric && k === 0 && n.ly) xml += `<lyric number="1"><syllabic>single</syllabic><text>${xe(n.ly)}</text></lyric>`;
        xml += '</note>';
      }
    };
    while (at < end) {
      while (ni < line.length && line[ni].s + line[ni].l <= at) ni++;
      const n = line[ni];
      if (!n || n.s >= end) { emit(end - at, null); at = end; break; }
      if (n.s > at) { emit(n.s - at, null); at = n.s; continue; }
      const stop = Math.min(n.s + n.l, end); emit(stop - at, n, n.s + n.l > end, at > n.s, at === n.s); at = stop;
    }
    xml += '</measure>';
  });
  return xml + '</part></score-partwise>';
}
