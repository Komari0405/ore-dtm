// ドラムのステップ入力
import { S, on } from './state.js';
import { $, esc } from './util.js';
import { curSec, curTrack, td, secLen, spb, beatOf, pushUndo, persist } from './model.js';
import { DRUMS, LONG, PLUG } from './instruments.js';
import { previewDrum } from './engine.js';

const el = $('#drum');
const cls = (v, s, bt) => (v ? (v > 1 ? 'on ac' : 'on') : '') + (s % bt === 0 ? ' b' : '');
export function renderDrum() {
  const t = curTrack(); if (t.type !== 'drum') return;
  const sec = curSec(), d = td(sec, t), n = secLen(sec), bar = spb(sec), bt = beatOf(sec);
  const wavs = Object.entries(PLUG).filter(([, I]) => I.kind === 'wav');
  let h = '';
  for (const [k, lab] of DRUMS) {
    const cu = t.custom && t.custom[k];
    h += `<div class="dr"><div class="dlw"><button class="dl" data-k="${k}" title="試聴">${lab}${LONG[k] ? '' : ''}</button>${wavs.length ? `<select class="dcs" data-k="${k}" aria-label="${esc(lab)}の音"><option value="">キット</option>${wavs.map(([id, I]) => `<option value="${esc(id)}"${cu === id ? ' selected' : ''}>${esc(I.name)}</option>`).join('')}</select>` : ''}</div><div class="cells">`;
    for (let s = 0; s < n; s++) { if (s % bar === 0) h += '<div class="bg" style="--bn:' + bar + '">'; h += `<i data-k="${k}" data-s="${s}" class="${cls(d.steps[k][s], s, bt)}"></i>`; if (s % bar === bar - 1) h += '</div>'; }
    h += '</div></div>';
  }
  el.innerHTML = h; el.style.setProperty('--tc', t.color);
}
let paint = null, nowCells = [];
function apply(c) {
  const t = curTrack(), d = td(curSec(), t), k = c.dataset.k, s = +c.dataset.s;
  if (d.steps[k][s] === paint.val) return; d.steps[k][s] = paint.val; c.className = cls(paint.val, s, beatOf(curSec()));
  if (paint.val && !S.playing) previewDrum(t, k, paint.val > 1 ? 1 : .7);
}
el.addEventListener('pointerdown', e => {
  const l = e.target.closest('.dl'); if (l) { previewDrum(curTrack(), l.dataset.k); return; }
  const c = e.target.closest('i[data-s]'); if (!c) return; e.preventDefault();
  const d = td(curSec(), curTrack()), v = d.steps[c.dataset.k][+c.dataset.s];
  const val = S.tool === 'erase' || e.button === 2 ? 0 : e.shiftKey ? (v === 2 ? 0 : 2) : (v ? 0 : 1);
  paint = { val, before: JSON.stringify(S.song), k: c.dataset.k }; apply(c);
});
el.addEventListener('contextmenu', e => e.preventDefault());
el.addEventListener('change', e => {
  const s = e.target.closest('.dcs'); if (!s) return; const t = curTrack(); const before = JSON.stringify(S.song);
  t.custom = t.custom || {}; if (s.value) t.custom[s.dataset.k] = s.value; else delete t.custom[s.dataset.k];
  pushUndo(before); persist(); previewDrum(t, s.dataset.k);
});
document.addEventListener('pointermove', e => { if (!paint) return; const x = document.elementFromPoint(e.clientX, e.clientY), c = x && x.closest && x.closest('#drum i[data-s]'); if (c && c.dataset.k === paint.k) apply(c); });
document.addEventListener('pointerup', () => { if (!paint) return; if (JSON.stringify(S.song) !== paint.before) { pushUndo(paint.before); persist(); } paint = null; });
let lastS = -1;
on('frame', p => {
  if (S.view !== 'edit' || curTrack().type !== 'drum') return;
  const s = p && p.sec === curSec().id ? p.step : -1; if (s === lastS) return; lastS = s;
  nowCells.forEach(c => c.classList.remove('now')); nowCells = [];
  if (s < 0) return;
  nowCells = [...el.querySelectorAll(`i[data-s="${s}"]`)]; nowCells.forEach(c => c.classList.add('now'));
  if (S.follow && nowCells[0]) { const c = nowCells[0], r = c.getBoundingClientRect(), er = el.getBoundingClientRect(); if (r.left < er.left + 130 || r.right > er.right - 20) el.scrollLeft += r.left - er.left - 140; }
});
