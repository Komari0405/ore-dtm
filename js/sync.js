// GitHub のリポジトリに曲を保存して、PC間で同期する
import { S, emit, on } from './state.js';
import { toast } from './util.js';
import { sanitize } from './model.js';

const KEY = 'oreDTM.sync';
export function cfg() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
export function setCfg(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { } }
const shas = {};
let status = '';
const setStatus = s => { status = s; emit('sync', s); };
export const syncStatus = () => status;

function b64(str) { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { const bin = atob(s.replace(/\n/g, '')), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++)b[i] = bin.charCodeAt(i); return new TextDecoder().decode(b); }
async function api(path, opt = {}) {
  const c = cfg(); if (!c.token || !c.repo) throw new Error('未設定');
  const r = await fetch(`https://api.github.com/repos/${c.repo}${path}`, { ...opt, cache: 'no-store', headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
  return r;
}
export async function testConn() {
  const r = await api(''); if (r.status === 401) throw new Error('トークンが正しくありません'); if (r.status === 404) throw new Error('リポジトリが見つかりません(名前と、トークンの対象リポジトリを確認してね)'); if (!r.ok) throw new Error('接続できませんでした(' + r.status + ')');
  const j = await r.json(); return j.full_name;
}
async function list() { const r = await api('/contents/songs'); if (r.status === 404) return []; if (!r.ok) throw new Error('一覧の取得に失敗(' + r.status + ')'); return (await r.json()).filter(f => f.name.endsWith('.json')); }
async function getSong(name) { const r = await api('/contents/songs/' + encodeURIComponent(name)); if (!r.ok) throw new Error('取得に失敗'); const j = await r.json(); shas[name] = j.sha; return sanitize(JSON.parse(unb64(j.content))); }
async function put(song, retry = true) {
  const name = song.id + '.json';
  if (!(name in shas)) { const r = await api('/contents/songs/' + name); shas[name] = r.ok ? (await r.json()).sha : null; }
  const body = { message: `${song.name} を保存`, content: b64(JSON.stringify(song)) }; if (shas[name]) body.sha = shas[name];
  const r = await api('/contents/songs/' + name, { method: 'PUT', body: JSON.stringify(body) });
  if ((r.status === 409 || r.status === 422) && retry) { delete shas[name]; return put(song, false); }
  if (!r.ok) throw new Error('保存に失敗(' + r.status + ')');
  shas[name] = (await r.json()).content.sha;
}
export async function removeRemote(id) { const c = cfg(); if (!c.on) return; try { const name = id + '.json'; if (!(name in shas)) { const r = await api('/contents/songs/' + name); if (!r.ok) return; shas[name] = (await r.json()).sha; } if (shas[name]) await api('/contents/songs/' + name, { method: 'DELETE', body: JSON.stringify({ message: '曲を削除', sha: shas[name] }) }); delete shas[name]; } catch (e) { } }

// 全曲を突き合わせる(新しい方を残す)
let busy = false;
export async function syncAll(quiet) {
  const c = cfg(); if (!c.on || busy) return; busy = true; setStatus('同期中…');
  try {
    const files = await list(), remoteIds = new Set(), rUpd = {}; let pulled = 0, pushed = 0;
    for (const f of files) {
      shas[f.name] = f.sha; const id = f.name.replace(/\.json$/, ''); remoteIds.add(id);
      const local = S.store.songs[id];
      const rs = await getSong(f.name); rUpd[id] = rs.updatedAt || 0;
      if (!local || (rs.updatedAt || 0) > (local.updatedAt || 0)) { S.store.songs[rs.id] = rs; if (S.song.id === rs.id) { S.song = rs; emit('changed', true); } pulled++; }
    }
    for (const s of Object.values(S.store.songs)) {
      const remote = remoteIds.has(s.id);
      if (!remote || (s.updatedAt || 0) > rUpd[s.id]) { await put(s); pushed++; }
    }
    emit('songs'); setStatus('同期済み'); if (!quiet) toast(`同期しました(受信${pulled}曲・送信${pushed}曲)`);
  } catch (e) { setStatus('同期エラー'); if (!quiet) toast('同期できませんでした: ' + e.message, 4000); }
  busy = false;
}

// 保存のたびに(少し待ってから)今の曲を送る
let t = 0;
on('saved', song => {
  const c = cfg(); if (!c.on) return; clearTimeout(t);
  t = setTimeout(async () => { if (busy) return; try { setStatus('同期中…'); await put(song); setStatus('同期済み'); } catch (e) { setStatus('同期エラー'); } }, 4000);
});
