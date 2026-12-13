// ミキサー画面とトラックのエフェクト
import { S, emit, on } from './state.js';
import { $, esc, clamp } from './util.js';
import { curTrack, snap, persist, pushUndo } from './model.js';
import { AMP0, presetOf } from './instruments.js';
import { tg, master, updateGains, updateMaster, sendOf, audition, auditionShort, play, stop } from './engine.js';

const el = $('#mixer');
const AMPK = [['gain', 'ゲイン'], ['bass', 'ベース'], ['mid', 'ミドル'], ['treble', 'トレブル'], ['pres', 'プレゼンス'], ['level', 'マスター']];
const DIVS = [['16', '16分'], ['8', '8分'], ['8d', '付点8分'], ['4', '4分'], ['4d', '付点4分']];
const sl = (k, lab, v, min, max, step, fmt) => `<label class="fxr"><span>${lab}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-fx="${k}"><b>${fmt(v)}</b></label>`;
const db = v => (v > 0 ? '+' : '') + (+v).toFixed(1) + 'dB', pct = v => Math.round(v * 100) + '%', one = v => (+v).toFixed(1);

export function fxPanel(t, dock) {
  const f = t.fx, a = t.amp || { ...AMP0, on: false }, syn = t.type === 'synth';
  return `<div class="fxp" style="--tc:${t.color}">
  <div class="fxh"><h3>${esc(t.name)} のエフェクト</h3>${dock ? '<button class="dlg-x" data-fx="close" aria-label="閉じる">×</button>' : ''}</div>
  <div class="aud"><button class="pri" data-fx="aud">▶ 試聴</button><button data-fx="loop">${S.playing ? '■ 止める' : '↻ セクションをループ再生'}</button>
    <label class="chk"><input type="checkbox" data-fx="auto"${S.autoAud ? ' checked' : ''}> つまみを動かしたら自動で鳴らす</label>
    <p class="hint">${S.selNotes.size ? '選択中のノートを鳴らします。' : 'このセクションの最初の2小節を鳴らします(音が無ければお試しフレーズ)。'}ループ再生中は、つまみを動かした瞬間に音が変わります。</p></div>
  ${syn ? `<section><h4><label><input type="checkbox" data-fx="amp.on"${a.on ? ' checked' : ''}> ギターアンプ</label></h4>${AMPK.map(([k, l]) => sl('amp.' + k, l, a[k], 0, 10, .1, one)).join('')}</section>` : ''}
  <section><h4>EQ(音域ごとの音量)</h4>${sl('eq.0', '低音', f.eq[0], -12, 12, .5, db)}${sl('eq.1', '中音', f.eq[1], -12, 12, .5, db)}${sl('eq.2', '高音', f.eq[2], -12, 12, .5, db)}</section>
  <section><h4>コンプ(音の粒をそろえる)</h4>${sl('comp', 'かかり具合', f.comp, 0, 1, .01, pct)}</section>
  <section><h4><label><input type="checkbox" data-fx="dly.on"${f.dly.on ? ' checked' : ''}> ディレイ(やまびこ)</label></h4>
    <label class="fxr"><span>間隔</span><select data-fx="dly.div">${DIVS.map(([k, l]) => `<option value="${k}"${k === f.dly.div ? ' selected' : ''}>${l}</option>`).join('')}</select><b></b></label>
    ${sl('dly.fb', '繰り返し', f.dly.fb, 0, .9, .01, pct)}${sl('dly.mix', '音量', f.dly.mix, 0, 1, .01, pct)}</section>
  <section><h4>リバーブ(響き)</h4>${sl('rev', '量', sendOf(t), 0, 1, .01, pct)}<button class="mini" data-fx="revReset"${f.rev === null ? ' disabled' : ''}>音色の標準に戻す</button></section>
  ${syn ? `<section><h4>サイドチェイン</h4>${sl('sc', 'キックで沈める深さ', f.sc, 0, 1, .01, pct)}<p class="hint">ドラムのキックに合わせて音量が一瞬下がり、うねりが出る</p></section>` : ''}
  </div>`;
}
// FXパネル(ミキサー内・エディタ横の両方)の操作
let autoT = 0;
function bindFx(root, rerender) {
  root.addEventListener('click', e => {
    const b = e.target.closest('button[data-fx]'); if (!b) return; const k = b.dataset.fx;
    if (k === 'revReset') { snap(); curTrack().fx.rev = null; updateGains(); persist(); rerender(); }
    if (k === 'aud') audition(curTrack());
    if (k === 'loop') { if (S.playing) stop(); else { S.song.loop = 'sec'; const l = document.getElementById('loop'); if (l) l.value = 'sec'; play(); } }
    if (k === 'close') { S.fxOpen = false; emit('changed', false); }
  });
  root.addEventListener('input', e => {
    const k = e.target.dataset.fx; if (!k) return;
    if (k === 'auto') { S.autoAud = e.target.checked; return; }
    const t = curTrack(), v = e.target.type === 'checkbox' ? e.target.checked : e.target.tagName === 'SELECT' ? e.target.value : +e.target.value;
    if (k.startsWith('amp.')) { t.amp = t.amp || { ...AMP0, on: false }; t.amp[k.slice(4)] = v; }
    else if (k.startsWith('eq.')) t.fx.eq[+k[3]] = v;
    else if (k.startsWith('dly.')) t.fx.dly[k.slice(4)] = v;
    else t.fx[k] = v;
    const b = e.target.nextElementSibling; if (b && b.tagName === 'B' && e.target.type === 'range') b.textContent = k.startsWith('eq') ? db(v) : k.startsWith('amp') ? one(v) : pct(v);
    if (k === 'rev') { const r = root.querySelector('[data-fx=revReset]'); if (r) r.disabled = false; }
    updateGains(); persist();
    if (S.autoAud && !S.playing) { clearTimeout(autoT); autoT = setTimeout(() => auditionShort(t), 140); }
    if (k === 'amp.on') emit('changed', true);
  });
  let before = null;
  const remember = e => { if (e.target.matches('input,select')) before = JSON.stringify(S.song); };
  root.addEventListener('pointerdown', remember, true); root.addEventListener('focusin', remember);
  root.addEventListener('change', () => { if (before && before !== JSON.stringify(S.song)) { pushUndo(before); before = JSON.stringify(S.song); } });
}
on('play', pl => document.querySelectorAll('[data-fx=loop]').forEach(b => { b.textContent = pl ? '■ 止める' : '↻ セクションをループ再生'; }));
bindFx(el, () => renderMixer());
const dock = $('#fxDock');
bindFx(dock, () => renderDock());
export function renderDock() {
  const show = S.view === 'edit' && S.fxOpen; dock.hidden = !show;
  if (show) dock.innerHTML = fxPanel(curTrack(), true);
}

export function renderMixer() {
  if (S.view !== 'mixer') return;
  const t = curTrack();
  el.innerHTML = `<div class="mx-strips">${S.song.tracks.map(x => `<div class="strip${x.id === t.id ? ' sel' : ''}" data-id="${x.id}" style="--tc:${x.color}">
    <div class="sn" title="${esc(x.name)}">${esc(x.name)}</div><div class="sp">${esc(x.type === 'drum' ? 'ドラム' : presetOf(x).n)}</div>
    <div class="fz"><canvas class="mt" width="12" height="160"></canvas><input class="vf" type="range" min="0" max="1" step=".01" value="${x.vol}" data-m="vol" aria-label="${esc(x.name)}の音量"></div>
    <div class="vv">${Math.round(x.vol * 100)}</div>
    <label class="pn">パン<input type="range" min="-1" max="1" step=".05" value="${x.pan || 0}" data-m="pan"></label>
    <div class="ms2"><button class="ms${x.mute ? ' on' : ''}" data-m="mute">M</button><button class="ms${x.solo ? ' on' : ''}" data-m="solo">S</button></div>
    <button class="fxb${x.id === t.id ? ' on' : ''}" data-m="fx">FX</button></div>`).join('')}
    <div class="strip master"><div class="sn">マスター</div><div class="sp">全体</div>
    <div class="fz"><canvas class="mt" id="mmt" width="12" height="160"></canvas><input class="vf" type="range" min="0" max="1.2" step=".01" value="${S.song.master}" data-m="master" aria-label="マスター音量"></div>
    <div class="vv">${Math.round(S.song.master * 100)}</div></div></div>
    ${fxPanel(t)}`;
  meters();
}
el.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const st = b.closest('.strip'), m = b.dataset.m;
  if (st && st.dataset.id) {
    const t = S.song.tracks.find(x => x.id === st.dataset.id);
    if (m === 'mute' || m === 'solo') { t[m] = !t[m]; updateGains(); persist(); emit('changed', true); return; }
    if (m === 'fx') { S.sel = t.id; emit('changed', true); return; }
  }
});
el.addEventListener('pointerdown', e => { const st = e.target.closest('.strip'); if (st && st.dataset.id && !e.target.closest('input,button') && S.sel !== st.dataset.id) { S.sel = st.dataset.id; emit('changed', true); } });
el.addEventListener('input', e => {
  const m = e.target.dataset.m, st = e.target.closest('.strip');
  if (m === 'master') { S.song.master = +e.target.value; st.querySelector('.vv').textContent = Math.round(S.song.master * 100); updateMaster(); persist(); const tv = document.getElementById('mvol'); if (tv) { tv.value = S.song.master; document.getElementById('mvolV').textContent = Math.round(S.song.master * 100); } return; }
  if (m && st) { const t = S.song.tracks.find(x => x.id === st.dataset.id); t[m] = +e.target.value; if (m === 'vol') st.querySelector('.vv').textContent = Math.round(t.vol * 100); updateGains(); persist(); return; }
});
// ストリップの操作も元に戻せるように
let sBefore = null;
el.addEventListener('pointerdown', e => { if (e.target.matches('.strip input')) sBefore = JSON.stringify(S.song); }, true);
el.addEventListener('change', e => { if (e.target.matches('.strip input') && sBefore && sBefore !== JSON.stringify(S.song)) { pushUndo(sBefore); sBefore = null; } });

// レベルメーター
let raf = 0; const pk = {}; const buf = new Float32Array(512);
function level(an) { if (!an) return 0; an.getFloatTimeDomainData(buf); let p = 0; for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > p) p = a; } return p; }
function meters() {
  cancelAnimationFrame(raf);
  const step = () => {
    if (S.view !== 'mixer') return;
    el.querySelectorAll('.strip').forEach(st => {
      const id = st.dataset.id || 'master', o = id === 'master' ? master : tg[id], an = o && o.an, c = st.querySelector('.mt'); if (!c) return;
      const v = Math.max(level(an), (pk[id] || 0) * .92); pk[id] = v;
      const x = c.getContext('2d'), h = c.height, lv = clamp(v / 1.1, 0, 1) * h;
      x.clearRect(0, 0, 12, h); x.fillStyle = 'rgba(128,120,140,.25)'; x.fillRect(0, 0, 12, h);
      x.fillStyle = v > .95 ? '#ff4d3d' : v > .6 ? '#ffc24a' : '#4fc4b0'; x.fillRect(0, h - lv, 12, lv);
    });
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
