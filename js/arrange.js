// アレンジ画面(セクションを並べて曲の流れを作る)
import { S, emit, on } from './state.js';
import { $, esc, uid, toast, clamp } from './util.js';
import { TS, secById, secLen, newSection, snap, persist, curSec } from './model.js';

const el = $('#arrange');
const SC = ['#ff7a59', '#b69cff', '#4fc4b0', '#ffc24a', '#6fa8ff', '#ff8fc6', '#9bd16b', '#e9a26b'];
const colOf = sec => SC[S.song.sections.indexOf(sec) % SC.length];
let armDel = null;

export function renderArrange() {
  if (S.view !== 'arrange') return;
  const song = S.song, cur = curSec(), PX = 30;
  let bar = 1;
  const blocks = song.arr.map((id, i) => {
    const sec = secById(id); if (!sec) return '';
    const w = sec.bars * PX * (TS[sec.ts][0] / 16), start = bar; bar += sec.bars;
    return `<div class="blk${id === cur.id ? ' cur' : ''}" draggable="true" data-i="${i}" style="--bc:${colOf(sec)};width:${Math.max(64, w)}px">
      <span class="bn">${esc(sec.name)}</span><span class="bm">${start}小節目〜 / ${sec.bars}小節${sec.ts !== '4/4' ? ' · ' + sec.ts : ''}${sec.bpm ? ' · BPM' + sec.bpm : ''}</span>
      <button class="bx" data-i="${i}" aria-label="並びから外す">×</button></div>`;
  }).join('');
  el.innerHTML = `
  <div class="ar-lib"><h3>セクション</h3><div class="chips">${song.sections.map(sec => `<div class="chip${sec.id === cur.id ? ' cur' : ''}" style="--bc:${colOf(sec)}"><button class="cn" data-id="${sec.id}">${esc(sec.name)}</button><button class="ca" data-id="${sec.id}" title="曲の最後に並べる">＋並べる</button></div>`).join('')}
    <button id="secNew">＋ 新しいセクション</button></div></div>
  <div class="ar-prop">
    <label>名前<input id="sName" type="text" value="${esc(cur.name)}"></label>
    <label>小節数<input id="sBars" type="number" min="1" max="64" value="${cur.bars}"></label>
    <label>拍子<select id="sTs">${Object.keys(TS).map(k => `<option${k === cur.ts ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
    <label>テンポ<input id="sBpm" type="number" min="40" max="300" placeholder="曲と同じ(${song.bpm})" value="${cur.bpm || ''}"></label>
    <button id="secDup">複製</button><button id="secDel">${armDel === cur.id ? '本当に削除?' : '削除'}</button>
    <button id="secEdit" class="pri">このセクションを編集</button>
  </div>
  <div class="ar-tl"><h3>曲の流れ<span>ドラッグで並べ替え・クリックでそこから再生</span></h3><div class="blks" id="blks">${blocks || '<p class="empty">上の「＋並べる」でセクションを並べてね</p>'}</div></div>`;
}

function setCur(id) { S.sec = id; S.selNotes.clear(); emit('changed', false); renderArrange(); }
el.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const song = S.song;
  if (b.classList.contains('cn')) return setCur(b.dataset.id);
  if (b.classList.contains('ca')) { snap(); song.arr.push(b.dataset.id); persist(); renderArrange(); return; }
  if (b.classList.contains('bx')) { if (song.arr.length < 2) { toast('最後の1つは外せません'); return; } snap(); song.arr.splice(+b.dataset.i, 1); persist(); renderArrange(); return; }
  if (b.id === 'secNew') { snap(); const sec = newSection(String.fromCharCode(65 + song.sections.length % 26), 4, curSec().ts); song.sections.push(sec); song.arr.push(sec.id); persist(); setCur(sec.id); return; }
  if (b.id === 'secDup') { snap(); const src = curSec(), sec = JSON.parse(JSON.stringify(src)); sec.id = uid(); sec.name = src.name + "'"; song.sections.splice(song.sections.indexOf(src) + 1, 0, sec); song.arr.push(sec.id); persist(); setCur(sec.id); return; }
  if (b.id === 'secDel') {
    const cur = curSec(); if (song.sections.length < 2) { toast('最後のセクションは消せません'); return; }
    if (armDel !== cur.id) { armDel = cur.id; renderArrange(); setTimeout(() => { if (armDel === cur.id) { armDel = null; renderArrange(); } }, 2500); return; }
    armDel = null; snap(); song.sections = song.sections.filter(x => x !== cur); song.arr = song.arr.filter(id => id !== cur.id); if (!song.arr.length) song.arr = [song.sections[0].id]; persist(); setCur(song.sections[0].id); return;
  }
  if (b.id === 'secEdit') { emit('view', 'edit'); return; }
});
el.addEventListener('click', e => {
  const blk = e.target.closest('.blk'); if (!blk || e.target.closest('button')) return;
  const i = +blk.dataset.i, id = S.song.arr[i]; S.song.playFrom = { a: i, s: 0, sec: id }; persist(false); setCur(id); emit('playfrom');
});
el.addEventListener('change', e => {
  const cur = curSec(), id = e.target.id; if (!['sName', 'sBars', 'sTs', 'sBpm'].includes(id)) return;
  snap();
  if (id === 'sName') cur.name = e.target.value.trim().slice(0, 30) || cur.name;
  if (id === 'sBars') cur.bars = clamp(Math.round(+e.target.value) || cur.bars, 1, 64);
  if (id === 'sTs') cur.ts = e.target.value;
  if (id === 'sBpm') cur.bpm = +e.target.value ? clamp(+e.target.value, 40, 300) : null;
  if (S.song.playFrom.sec === cur.id && S.song.playFrom.s >= secLen(cur)) S.song.playFrom.s = 0;
  persist(); emit('changed', false); renderArrange();
});
// ドラッグで並べ替え
let dragI = -1;
el.addEventListener('dragstart', e => { const b = e.target.closest('.blk'); if (!b) return; dragI = +b.dataset.i; e.dataTransfer.effectAllowed = 'move'; b.classList.add('drag'); });
el.addEventListener('dragover', e => { if (dragI < 0) return; e.preventDefault(); });
el.addEventListener('drop', e => {
  if (dragI < 0) return; e.preventDefault();
  const blks = [...el.querySelectorAll('.blk')]; let to = blks.length;
  for (const b of blks) { const r = b.getBoundingClientRect(); if (e.clientX < r.left + r.width / 2 && e.clientY < r.bottom + 4) { to = +b.dataset.i; break; } }
  const arr = S.song.arr; if (to === dragI || to === dragI + 1) { dragI = -1; renderArrange(); return; }
  snap(); const [id] = arr.splice(dragI, 1); arr.splice(to > dragI ? to - 1 : to, 0, id); dragI = -1; persist(); renderArrange();
});
el.addEventListener('dragend', () => { dragI = -1; el.querySelectorAll('.blk.drag').forEach(b => b.classList.remove('drag')); });
let lastA = null;
on('frame', p => { if (S.view !== 'arrange') return; const a = p ? p.a : null; if (a === lastA) return; lastA = a; el.querySelectorAll('.blk').forEach(b => b.classList.toggle('now', a !== null && +b.dataset.i === a)); });
