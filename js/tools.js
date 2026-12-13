// コード進行の自動入力・歌詞の流し込み
import { S, emit } from './state.js';
import { dialog, esc, toast, FL } from './util.js';
import { curSec, curTrack, td, secLen, spb, snap, persist } from './model.js';
import { applyStrum, draw, selOrAll } from './roll.js';

const Q = { M: [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10] };
export const PROG = {
  ohdo: { n: '王道進行 (IV→V→iii→vi)', c: [[5, 'M7'], [7, '7'], [4, 'm7'], [9, 'm']] },
  pop: { n: 'ポップス定番 (I→V→vi→IV)', c: [[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M']] },
  canon: { n: 'カノン進行 (8コード)', c: [[0, 'M'], [7, 'M'], [9, 'm'], [4, 'm'], [5, 'M'], [0, 'M'], [5, 'M'], [7, 'M']] },
  komuro: { n: '小室進行 (vi→IV→V→I)', c: [[9, 'm'], [5, 'M'], [7, 'M'], [0, 'M']] },
  marusa: { n: '丸サ進行 (IVM7→III7→vim7→I7)', c: [[5, 'M7'], [4, '7'], [9, 'm7'], [0, '7']] },
  jazz: { n: 'ツーファイブワン (ii7→V7→IM7)', c: [[2, 'm7'], [7, '7'], [0, 'M7'], [0, 'M7']] },
  epic: { n: 'マイナー壮大系 (i→VI→III→VII)', minor: true, c: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']] },
  sawano: { n: '澤野風 (i→VI→VII→i)', minor: true, c: [[0, 'm'], [8, 'M'], [10, 'M'], [0, 'm']] },
  dark: { n: 'マイナー定番 (i→iv→v→i)', minor: true, c: [[0, 'm'], [5, 'm'], [7, 'm'], [0, 'm']] },
  andalus: { n: 'アンダルシア進行 (i→VII→VI→V)', minor: true, c: [[0, 'm'], [10, 'M'], [8, 'M'], [7, 'M']] },
};
const RHY = { whole: 'のばす', half: '2分で刻む', eighth: '8分で刻む', arp: 'アルペジオ', strum: 'ギターストローク' };

export function chordDialog() {
  const t = curTrack(); if (t.type !== 'synth') { toast('音色トラックを選んでね'); return; }
  const others = S.song.tracks.filter(x => x.type === 'synth' && x.id !== t.id);
  dialog('コード進行を入れる', `
    <p class="hint">「${esc(t.name)}」の、このセクション(${esc(curSec().name)})に入ります。キーは今の設定(${FL[S.song.key]} ${S.song.scale === 'minor' ? 'マイナー' : 'メジャー'})に合わせます。</p>
    <label class="row">進行<select id="cpP">${Object.entries(PROG).map(([k, p]) => `<option value="${k}">${p.n}</option>`).join('')}</select></label>
    <label class="row">弾き方<select id="cpR">${Object.entries(RHY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label class="row">1コードの長さ<select id="cpL"><option value=".5">半小節</option><option value="1" selected>1小節</option><option value="2">2小節</option></select></label>
    <label class="row">高さ<select id="cpO"><option value="48">低め</option><option value="55" selected>ふつう</option><option value="62">高め</option></select></label>
    <label class="row">ベースも入れる<select id="cpB"><option value="">入れない</option>${others.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="cpC" checked> 今入っている音を消してから入れる</label>
    <div class="dlg-f"><button class="pri" id="cpGo">入れる</button></div>`, {
    onOpen: api => {
      const bass = others.find(x => /ベース|bass/i.test(x.name + x.preset)); if (bass) api.el.querySelector('#cpB').value = bass.id;
      if (S.song.scale === 'minor') api.el.querySelector('#cpP').value = 'epic';
      api.el.querySelector('#cpGo').onclick = () => {
        const g = id => api.el.querySelector(id).value;
        insertProg(PROG[g('#cpP')], g('#cpR'), +g('#cpL'), +g('#cpO'), g('#cpB'), api.el.querySelector('#cpC').checked); api.close();
      };
    },
  });
}
function insertProg(P, rhy, barsPer, low, bassId, clear) {
  const sec = curSec(), t = curTrack(), len = secLen(sec), span = Math.max(4, Math.round(spb(sec) * barsPer));
  snap();
  const d = td(sec, t); if (clear) d.notes = [];
  let tonic = S.song.key; if (S.song.scale === 'minor' && !P.minor) tonic += 3; if (S.song.scale !== 'minor' && P.minor) tonic += 9;
  const bt = S.song.tracks.find(x => x.id === bassId), bd = bt && td(sec, bt); if (bd && clear) bd.notes = [];
  for (let at = 0, i = 0; at < len; at += span, i++) {
    const [deg, q] = P.c[i % P.c.length], rootPc = (tonic + deg) % 12;
    let root = low; while (root % 12 !== rootPc) root++;
    const tones = Q[q].map(x => root + x), L = Math.min(span, len - at), add = (p, s, l, v = .75) => { if (s < len) d.notes.push({ p, s, l: Math.min(l, len - s), v }); };
    if (rhy === 'whole') tones.forEach(p => add(p, at, L));
    else if (rhy === 'half') for (let s = 0; s < L; s += 8) tones.forEach(p => add(p, at + s, Math.min(8, L - s)));
    else if (rhy === 'eighth') for (let s = 0; s < L; s += 2) tones.forEach(p => add(p, at + s, 2, s % 4 ? .6 : .8));
    else if (rhy === 'arp') { const arp = [...tones, tones[0] + 12]; for (let s = 0, k = 0; s < L; s += 2, k++) add(arp[[0, 1, 2, 3, 2, 1][k % 6] % arp.length], at + s, 2, k % 4 ? .62 : .8); }
    else if (rhy === 'strum') {
      const pat = [[0, 4, 'down'], [4, 2, 'down'], [6, 4, 'up'], [10, 2, 'up'], [12, 2, 'down'], [14, 2, 'up']];
      for (let base = 0; base < L; base += 16) for (const [s, l, dir] of pat) { if (base + s >= L) continue; const ns = [...tones, tones[0] + 12].map(p => ({ p, s: at + base + s, l, v: dir === 'down' ? .8 : .6 })); applyStrum(ns, dir); ns.forEach(n => n.s < len && d.notes.push(n)); }
    }
    if (bd) { let b = 36; while (b % 12 !== rootPc) b++; for (let s = 0; s < L; s += 2) bd.notes.push({ p: b, s: at + s, l: 2, v: s % 4 ? .7 : .85 }); }
  }
  persist(); emit('changed', false); toast('コード進行を入れました');
}

// ---- 歌詞を流し込む
const SMALL = 'ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ';
export function splitMora(text) { const out = []; for (const ch of text.replace(/\s+/g, '')) { if (SMALL.includes(ch) && out.length) out[out.length - 1] += ch; else out.push(ch); } return out; }
export function lyricDialog() {
  const t = curTrack(); if (t.type !== 'synth') { toast('音色トラックを選んでね'); return; }
  dialog('歌詞を流し込む', `
    <p class="hint">ひらがな・カタカナで入力すると、1音ずつ自動で割り当てます(「きゃ」などの小さい字は1音にまとめます)。${S.selNotes.size ? '選択中のノート' : 'このセクションのノートすべて'}に、時間順で入ります。</p>
    <textarea id="lyT" rows="5" placeholder="例: さくらひとひら ゆびでつまみ"></textarea>
    <label class="chk"><input type="checkbox" id="lyE"> 歌詞が空いているノートだけに入れる</label>
    <div class="dlg-f"><button class="pri" id="lyGo">流し込む</button></div>`, {
    onOpen: api => api.el.querySelector('#lyGo').onclick = () => {
      const mora = splitMora(api.el.querySelector('#lyT').value), only = api.el.querySelector('#lyE').checked;
      const ns = [...selOrAll()].sort((a, b) => a.s - b.s || b.p - a.p).filter((n, i, a) => !i || n.s !== a[i - 1].s).filter(n => !only || !n.ly);
      if (!mora.length || !ns.length) { toast('歌詞かノートがありません'); return; }
      snap(); ns.forEach((n, i) => { if (i < mora.length) n.ly = mora[i]; }); persist(); S.lyric = true; emit('changed', false); draw(); api.close();
      toast(mora.length > ns.length ? `ノートが${mora.length - ns.length}音分足りませんでした` : '歌詞を入れました');
    },
  });
}
