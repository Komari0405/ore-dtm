// プラグイン音源: SoundFont(.sf2) / SFZ(フォルダ) / WAVなどの音声ファイルを取り込んで音色にする
import { toast, uid, idbGet, idbPut, idbDel, idbKeys } from './util.js';
import { PRESETS, PLUG, playZones, dec, peakNorm, busyLoad } from './instruments.js';

// ================= SF2 =================
function parseSF2(ab) {
  const dv = new DataView(ab), str = (o, n) => { let s = ''; for (let i = 0; i < n; i++) { const c = dv.getUint8(o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
  if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'sfbk') throw new Error('SoundFont(.sf2)ではありません');
  const ch = {};
  const walk = (o, end) => { while (o + 8 <= end) { const id = str(o, 4), sz = dv.getUint32(o + 4, true), b = o + 8; if (id === 'LIST') walk(b + 4, Math.min(end, b + sz)); else ch[id] = { o: b, sz }; o = b + sz + (sz & 1); } };
  walk(12, Math.min(ab.byteLength, 8 + dv.getUint32(4, true)));
  for (const k of ['smpl', 'phdr', 'pbag', 'pgen', 'inst', 'ibag', 'igen', 'shdr']) if (!ch[k]) throw new Error('SF2の中身が足りません(' + k + ')');
  const rec = (k, size, f) => { const { o, sz } = ch[k], out = []; for (let i = 0; i + size <= sz; i += size) out.push(f(o + i)); return out; };
  const sf = {
    smpl: ch.smpl, dv,
    phdr: rec('phdr', 38, o => ({ name: str(o, 20), prog: dv.getUint16(o + 20, true), bank: dv.getUint16(o + 22, true), bag: dv.getUint16(o + 24, true) })),
    pbag: rec('pbag', 4, o => dv.getUint16(o, true)), ibag: rec('ibag', 4, o => dv.getUint16(o, true)),
    pgen: rec('pgen', 4, o => ({ op: dv.getUint16(o, true), amt: dv.getInt16(o + 2, true), lo: dv.getUint8(o + 2), hi: dv.getUint8(o + 3) })),
    igen: rec('igen', 4, o => ({ op: dv.getUint16(o, true), amt: dv.getInt16(o + 2, true), lo: dv.getUint8(o + 2), hi: dv.getUint8(o + 3) })),
    inst: rec('inst', 22, o => ({ name: str(o, 20), bag: dv.getUint16(o + 20, true) })),
    shdr: rec('shdr', 46, o => ({ name: str(o, 20), start: dv.getUint32(o + 20, true), end: dv.getUint32(o + 24, true), ls: dv.getUint32(o + 28, true), le: dv.getUint32(o + 32, true), rate: dv.getUint32(o + 36, true), orig: dv.getUint8(o + 40), corr: dv.getInt8(o + 41), type: dv.getUint16(o + 44, true) })),
  };
  sf.presets = sf.phdr.slice(0, -1).map((p, i) => ({ i, name: p.name.trim() || 'Preset ' + i, bank: p.bank, prog: p.prog })).sort((a, b) => a.bank - b.bank || a.prog - b.prog);
  sf.bufs = new Map();
  return sf;
}
function gens(bags, gl, b) { const g = {}; const e = b + 1 < bags.length ? bags[b + 1] : gl.length; for (let i = bags[b]; i < e && i < gl.length; i++) g[gl[i].op] = gl[i]; return g; }
const tc = (g, k, add) => 2 ** (((g[k] ? g[k].amt : -12000) + (add && add[k] ? add[k].amt : 0)) / 1200);
function sf2Buf(sf, s, a, b) {
  const key = a + ':' + b; let buf = sf.bufs.get(key); if (buf) return buf;
  const n = Math.max(1, b - a), rate = Math.min(192000, Math.max(3000, s.rate || 44100));
  buf = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: rate }); const d = buf.getChannelData(0), base = sf.smpl.o + a * 2, dv = sf.dv, max = sf.smpl.o + sf.smpl.sz - 2;
  for (let i = 0; i < n; i++) { const o = base + i * 2; d[i] = o <= max ? dv.getInt16(o, true) / 32768 : 0; }
  sf.bufs.set(key, buf); return buf;
}
function sf2Zones(sf, pi) {
  const P = sf.phdr, out = []; if (!P[pi + 1]) return out;
  let pg0 = {};
  for (let b = P[pi].bag; b < P[pi + 1].bag; b++) {
    const pg = gens(sf.pbag, sf.pgen, b);
    if (!pg[41]) { if (b === P[pi].bag) pg0 = pg; continue; }
    const pgz = { ...pg0, ...pg }, ii = pg[41].amt, I = sf.inst[ii], I2 = sf.inst[ii + 1]; if (!I || !I2) continue;
    let ig0 = {};
    for (let ib = I.bag; ib < I2.bag; ib++) {
      const ig = gens(sf.ibag, sf.igen, ib);
      if (!ig[53]) { if (ib === I.bag) ig0 = ig; continue; }
      const z = { ...ig0, ...ig }, s = sf.shdr[z[53].amt]; if (!s) continue;
      const rng = (k, g) => g[k] ? [g[k].lo, g[k].hi] : [0, 127], kr = rng(43, z), pkr = rng(43, pgz), vr = rng(44, z), pvr = rng(44, pgz);
      const lo = Math.max(kr[0], pkr[0]), hi = Math.min(kr[1], pkr[1]), vlo = Math.max(vr[0], pvr[0]), vhi = Math.min(vr[1], pvr[1]); if (lo > hi || vlo > vhi) continue;
      const A = k => (z[k] ? z[k].amt : 0);
      const st = s.start + A(0) + A(4) * 32768, en = s.end + A(1) + A(12) * 32768, ls = s.ls + A(2) + A(45) * 32768, le = s.le + A(3) + A(50) * 32768;
      const mode = z[54] ? z[54].amt & 3 : 0, buf = sf2Buf(sf, s, st, en), rate = buf.sampleRate;
      const root = z[58] && z[58].amt >= 0 ? z[58].amt : (s.orig > 127 ? 60 : s.orig);
      const att = A(48) + (pgz[48] ? pgz[48].amt : 0), sus = z[37] ? z[37].amt : 0;
      out.push({
        lo, hi, vlo, vhi, root, tune: (A(51) + (pgz[51] ? pgz[51].amt : 0)) * 100 + A(52) + (pgz[52] ? pgz[52].amt : 0) + s.corr,
        buf, loop: (mode === 1 || mode === 3) && le > ls ? [(ls - st) / rate, (le - st) / rate] : null,
        gain: 10 ** (-Math.max(0, att) * .4 / 200), a: tc(z, 34, pgz), d: tc(z, 36, pgz), sus: 10 ** (-Math.min(1440, Math.max(0, sus)) / 200), r: tc(z, 38, pgz), pan: z[17] ? z[17].amt / 500 : 0,
      });
    }
  }
  return out;
}

// ================= SFZ =================
const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function sfzNum(v) { if (v === undefined) return undefined; const n = +v; if (Number.isFinite(n)) return n; const m = /^([a-g])(#|b)?(-?\d+)$/i.exec(String(v).trim()); return m ? 12 * (+m[3] + 1) + NOTE[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) : undefined; }
function parseSFZ(text) {
  const defs = {};
  text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/^\s*#define\s+(\$\w+)\s+(\S+)/gm, (m, k, v) => { defs[k] = v; return ''; });
  text = text.replace(/\$\w+/g, m => defs[m] ?? m).replace(/\r?\n/g, ' ');
  const parts = text.split(/<(\w+)>/); let ctl = {}, glob = {}, mast = {}, grp = {}; const regions = [];
  const ops = body => { const o = {}; const re = /([A-Za-z0-9_]+)=(.*?)(?=\s+[A-Za-z0-9_]+=|\s*$)/g; let m; while ((m = re.exec(body.trim()))) o[m[1]] = m[2].trim(); return o; };
  for (let i = 1; i < parts.length; i += 2) {
    const h = parts[i].toLowerCase(), o = ops(parts[i + 1] || '');
    if (h === 'control') ctl = { ...ctl, ...o }; else if (h === 'global') { glob = o; mast = {}; grp = {}; } else if (h === 'master') { mast = o; grp = {}; } else if (h === 'group') grp = o;
    else if (h === 'region') regions.push({ ...glob, ...mast, ...grp, ...o });
  }
  return { ctl, regions };
}
const norm = p => p.replace(/\\/g, '/').replace(/\/\.\//g, '/').split('/').reduce((a, x) => { if (x === '..') a.pop(); else if (x && x !== '.') a.push(x); return a; }, []).join('/').toLowerCase();

// ================= 登録 =================
async function fileOf(id, name) { return idbGet('pfiles', id + '/' + name); }
function makeInst(meta) {
  const I = { id: meta.id, name: meta.name, kind: meta.kind, meta, ready: false, loading: null, zones: {}, norm: .45 };
  I.load = () => {
    if (I.ready) return Promise.resolve(); if (I.loading) return I.loading;
    I.loading = busyLoad((async () => {
      if (meta.kind === 'sf2') { I.sf = parseSF2(await fileOf(meta.id, meta.files[0])); }
      else if (meta.kind === 'wav') { const b = await dec((await fileOf(meta.id, meta.files[0])).slice(0)); I.oneShot = b; I.norm = peakNorm(b, .8); I.zones[0] = [{ lo: 0, hi: 127, vlo: 0, vhi: 127, root: meta.root || 60, buf: b, r: .2 }]; }
      else if (meta.kind === 'sfz') {
        for (const [pi, p] of meta.presets.entries()) {
          const zs = []; const cache = {};
          for (const r of p.regions) {
            if (!cache[r.file]) cache[r.file] = fileOf(meta.id, r.file).then(ab => ab ? dec(ab.slice(0)) : null).catch(() => null);
            const buf = await cache[r.file]; if (!buf) continue;
            zs.push({ ...r.z, buf, loop: r.z.loop ? [r.z.loop[0] / buf.sampleRate, r.z.loop[1] / buf.sampleRate] : null, off: (r.z.off || 0) / buf.sampleRate });
          }
          I.zones[pi] = zs;
        }
        const any = Object.values(I.zones).flat()[0]; I.norm = any ? peakNorm(any.buf, .5) : .5;
      }
      I.ready = true;
    })()).catch(e => { I.loading = null; toast(`${meta.name} を読み込めませんでした`); throw e; });
    return I.loading;
  };
  I.prep = pi => { if (I.kind === 'sf2' && I.sf && !I.zones[pi]) I.zones[pi] = sf2Zones(I.sf, pi); };
  I.play = (c, out, pi, midi, t, dur, vel) => { I.prep(pi); const zs = I.zones[pi] || I.zones[0] || []; playZones(c, out, zs, midi, t, dur, vel, I.norm); };
  return I;
}
function register(meta) {
  const I = makeInst(meta); PLUG[meta.id] = I;
  for (const p of meta.presets) PRESETS[`plug:${meta.id}:${p.i}`] = { n: `${meta.name} / ${p.name}`, plug: meta.id, pi: p.i, gm: p.prog ?? 0, rv: .2, grp: meta.name };
}
function unregister(id) { delete PLUG[id]; for (const k of Object.keys(PRESETS)) if (k.startsWith(`plug:${id}:`)) delete PRESETS[k]; }
export async function initPlugins() { try { for (const id of await idbKeys('plugins')) { const m = await idbGet('plugins', id); if (m) register(m); } } catch (e) { } }
export function listPlugins() { return Object.values(PLUG).map(I => I.meta); }
export async function removePlugin(id) { const m = PLUG[id] && PLUG[id].meta; if (m) for (const f of m.files) await idbDel('pfiles', id + '/' + f); await idbDel('plugins', id); unregister(id); }

// ---- 取り込み
export async function importSF2(file) {
  const ab = await file.arrayBuffer(), sf = parseSF2(ab), id = 'p' + uid();
  const meta = { id, kind: 'sf2', name: file.name.replace(/\.sf2$/i, '').slice(0, 40), files: ['main.sf2'], size: ab.byteLength, presets: sf.presets.map(p => ({ i: p.i, name: p.name, prog: p.prog, bank: p.bank })) };
  await idbPut('pfiles', id + '/main.sf2', ab); await idbPut('plugins', id, meta); register(meta); return meta;
}
export async function importWav(file) {
  const ab = await file.arrayBuffer(); await dec(ab.slice(0)); // 読めるか確認
  const id = 'p' + uid(), meta = { id, kind: 'wav', name: file.name.replace(/\.\w+$/, '').slice(0, 40), files: ['main'], size: ab.byteLength, presets: [{ i: 0, name: 'サンプル', prog: 0 }], root: 60 };
  await idbPut('pfiles', id + '/main', ab); await idbPut('plugins', id, meta); register(meta); return meta;
}
// SFZ: フォルダ(webkitdirectory)の File の配列
export async function importSFZ(files, onProg) {
  const byPath = new Map(); for (const f of files) byPath.set(norm(f.webkitRelativePath || f.name), f);
  const sfzs = [...byPath.entries()].filter(([p]) => p.endsWith('.sfz')); if (!sfzs.length) throw new Error('フォルダに .sfz ファイルがありません');
  const id = 'p' + uid(), used = new Map(), presets = [];
  for (const [path, f] of sfzs) {
    const { ctl, regions } = parseSFZ(await f.text()), dir = path.split('/').slice(0, -1).join('/'), out = [];
    for (const r of regions) {
      if (!r.sample || (r.trigger && r.trigger !== 'attack') || (+r.seq_position > 1)) continue;
      const rel = norm((dir ? dir + '/' : '') + (ctl.default_path || '') + r.sample), file = byPath.get(rel); if (!file) continue;
      const key = sfzNum(r.key), lo = sfzNum(r.lokey) ?? key ?? 0, hi = sfzNum(r.hikey) ?? key ?? 127, root = sfzNum(r.pitch_keycenter) ?? key ?? 60;
      const lm = r.loop_mode || '', loop = (lm === 'loop_continuous' || lm === 'loop_sustain') && r.loop_end ? [+r.loop_start || 0, +r.loop_end] : null;
      const fn = 'f' + (used.has(rel) ? used.get(rel).i : used.size); if (!used.has(rel)) used.set(rel, { i: used.size, file });
      out.push({ file: fn, z: { lo, hi, vlo: +r.lovel || 0, vhi: r.hivel ? +r.hivel : 127, root, tune: (+r.tune || 0) + (+r.transpose || 0) * 100, gain: 10 ** ((+r.volume || 0) / 20), a: +r.ampeg_attack || 0, d: +r.ampeg_decay || 0, sus: r.ampeg_sustain !== undefined ? +r.ampeg_sustain / 100 : 1, r: +r.ampeg_release || .25, pan: (+r.pan || 0) / 100, loop, off: +r.offset || 0 } });
    }
    if (out.length) presets.push({ i: presets.length, name: path.split('/').pop().replace(/\.sfz$/i, ''), prog: 0, regions: out });
  }
  if (!presets.length) throw new Error('使える音(サンプル)が見つかりませんでした');
  let n = 0, size = 0;
  for (const [, { i, file }] of used) { const ab = await file.arrayBuffer(); size += ab.byteLength; await idbPut('pfiles', `${id}/f${i}`, ab); onProg && onProg(++n, used.size); }
  const meta = { id, kind: 'sfz', name: (sfzs[0][0].split('/')[0] || 'SFZ').slice(0, 40), files: [...used.values()].map(u => 'f' + u.i), size, presets };
  await idbPut('plugins', id, meta); register(meta); return meta;
}
