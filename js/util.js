// 共通ユーティリティ
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Math.random().toString(36).slice(2, 10);
export const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], penta: [0, 2, 4, 7, 9], none: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
export const COLORS = ['#ff7a59', '#b69cff', '#4fc4b0', '#ffc24a', '#6fa8ff', '#ff8fc6', '#9bd16b', '#e9a26b'];

let toastT = 0;
export function toast(m, ms = 2400) {
  const el = $('#toast'); if (!el) return;
  el.textContent = m; el.classList.add('on'); clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), ms);
}

// モーダルダイアログ。body は HTML 文字列(呼び出し側でエスケープ済み)
export function dialog(title, body, { wide = false, onOpen } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'dlg-wrap';
  wrap.innerHTML = `<div class="dlg${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="dlg-h"><h3>${esc(title)}</h3><button class="dlg-x" aria-label="閉じる">×</button></div>
    <div class="dlg-b">${body}</div></div>`;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
  wrap.querySelector('.dlg-x').onclick = close;
  document.addEventListener('keydown', key);
  document.body.append(wrap);
  const api = { el: wrap.querySelector('.dlg-b'), close };
  onOpen && onOpen(api);
  const f = wrap.querySelector('input,select,textarea,button:not(.dlg-x)'); f && f.focus();
  return api;
}

// ファイル保存(Claude の artifact 内なら downloads 機能、通常は <a download>)
const dlP = (async () => { try { if (window.claude && claude.use) return await claude.use('downloads'); } catch (e) { } return null; })();
export async function give(name, ext, data) {
  if (window.claude) {
    const dl = await dlP;
    if (!dl) { toast('この表示ではファイルを保存できません'); return; }
    const { zip } = await import('./export.js');
    const direct = ['json', 'mp3'].includes(ext);
    const fn = direct ? `${name}.${ext}` : `${name}_${ext}.zip`;
    const payload = direct ? data : zip([{ name: `${name}.${ext}`, data: typeof data === 'string' ? new TextEncoder().encode(data) : data }]);
    try { await dl.save({ filename: fn, data: payload }); toast('保存しました'); } catch (e) { toast(e && e.code === 'declined' ? 'キャンセルしました' : '保存できませんでした'); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
  a.download = `${name}.${ext}`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}

// IndexedDB(履歴・プラグイン保存用)
let dbP = null;
function db() {
  if (!dbP) dbP = new Promise((res, rej) => {
    const r = indexedDB.open('oreDTM', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('hist'); d.createObjectStore('plugins'); d.createObjectStore('pfiles'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbP;
}
export async function idb(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode), st = tx.objectStore(store); let out;
    const r = fn(st); if (r) r.onsuccess = () => { out = r.result; };
    tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  });
}
export const idbGet = (s, k) => idb(s, 'readonly', st => st.get(k));
export const idbPut = (s, k, v) => idb(s, 'readwrite', st => st.put(v, k));
export const idbDel = (s, k) => idb(s, 'readwrite', st => st.delete(k));
export const idbKeys = s => idb(s, 'readonly', st => st.getAllKeys());

export const fname = n => (String(n).replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'song').slice(0, 60);
export const isTyping = e => e.target.closest && e.target.closest('input,select,textarea,[contenteditable]');
