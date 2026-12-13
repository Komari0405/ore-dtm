// 画面全体の組み立てと操作
import { S, on, emit } from './state.js';
import { $, $$, esc, clamp, toast, dialog, give, fname, isTyping, NAMES, SCALES, uid } from './util.js';
import { loadStore, persist, snap, pushUndo, doUndo, doRedo, newSong, demo, sawano, sanitize, openSong, curSec, curTrack, td, secLen, spb, newTrack, saveHistory, getHistory, dropHistory, clearUndo } from './model.js';
import { PRESETS, KITS, DRUMS, presetDefaults, preload, isLoading, onLoading, PLUG } from './instruments.js';
import { play, stop, updateGains, updateMaster, preview, renderSong } from './engine.js';
import { sizeRoll, draw, readC, zoom, scrollToPitch, selectAll, copySel, pasteAt, pastePos, duplicateSel, deleteSel, moveSel, quantize, humanize, strumSel, clearLane } from './roll.js';
import { renderDrum } from './drum.js';
import { renderArrange } from './arrange.js';
import { renderMixer, renderDock } from './mixer.js';
import { connectMidi } from './record.js';
import { chordDialog, lyricDialog } from './tools.js';
import { wav, mp3, midiFile, ust, musicXml } from './export.js';
import { initPlugins, listPlugins, removePlugin, importSF2, importSFZ, importWav } from './plugins.js';
import { cfg, setCfg, syncAll, testConn, removeRemote, syncStatus } from './sync.js';

// ---------- 上部バー
function renderTop() {
  const song = S.song;
  $('#songSel').innerHTML = Object.values(S.store.songs).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map(s => `<option value="${esc(s.id)}"${s.id === song.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  $('#songName').value = song.name; $('#bpm').value = song.bpm; $('#swing').value = song.swing; $('#loop').value = song.loop;
  $('#key').value = song.key; $('#scale').value = song.scale;
  $('#mvol').value = song.master; $('#mvolV').textContent = Math.round(song.master * 100);
  $('#metro').classList.toggle('on', S.metro); $('#recBtn').classList.toggle('on', S.rec);
  showPos();
}
function showPos(p) {
  const sec = p ? S.song.sections.find(x => x.id === p.sec) : curSec(), s = p ? p.step : (S.song.playFrom.sec === curSec().id ? S.song.playFrom.s : 0);
  if (!sec) return; const bar = spb(sec);
  $('#pos').textContent = `${sec.name} ${Math.floor(s / bar) + 1}.${Math.floor(s % bar / 4) + 1}`;
}
on('frame', p => { if (p) showPos(p); });
on('playfrom', () => showPos());
on('play', pl => { $('#playBtn').textContent = pl ? '■ 停止' : '▶ 再生'; $('#playBtn').classList.toggle('on', pl); if (!pl) showPos(); });
onLoading(n => { $('#ld').textContent = n ? `音源を読み込み中…(${n})` : ''; if (!n && S.song) renderTracks(); });

// ---------- トラック一覧
const tracksEl = $('#tracks');
function presetOpts(cur) {
  const groups = { smp: [], syn: [] }, plug = {};
  for (const [k, p] of Object.entries(PRESETS)) { const o = `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(p.plug ? p.n.split(' / ').slice(1).join(' / ') : p.n)}</option>`; if (p.plug) (plug[p.grp] || (plug[p.grp] = [])).push(o); else (p.smp ? groups.smp : groups.syn).push(o); }
  let h = `<optgroup label="生楽器(サンプル)">${groups.smp.join('')}</optgroup><optgroup label="シンセ">${groups.syn.join('')}</optgroup>`;
  for (const [g, os] of Object.entries(plug)) h += `<optgroup label="プラグイン: ${esc(g)}">${os.join('')}</optgroup>`;
  if (cur && !PRESETS[cur]) h += `<option value="${esc(cur)}" selected>(このPCに無いプラグイン)</option>`;
  return h;
}
function renderTracks() {
  tracksEl.innerHTML = S.song.tracks.map(t => `<div class="tk${t.id === S.sel ? ' sel' : ''}" data-id="${t.id}" style="--tc:${t.color}">
    <div class="tk1"><input class="tn" type="text" value="${esc(t.name)}" aria-label="トラック名"><button class="ms${t.mute ? ' on' : ''}" data-a="mute" title="ミュート">M</button><button class="ms${t.solo ? ' on' : ''}" data-a="solo" title="ソロ">S</button></div>
    <div class="tk2">${t.type === 'synth' ? `<select data-a="preset" aria-label="音色">${presetOpts(t.preset)}</select>` : `<select data-a="kit" aria-label="ドラムキット">${Object.entries(KITS).map(([k, K]) => `<option value="${k}"${k === t.kit ? ' selected' : ''}>${K.n}</option>`).join('')}</select>`}
    <input type="range" min="0" max="1" step=".01" value="${t.vol}" data-a="vol" aria-label="音量"></div>
    <div class="tk3"><button class="ab${t.amp && t.amp.on ? ' on' : ''}" data-a="fx">FX${t.amp && t.amp.on ? '・アンプ' : ''}</button>${isLoading(t) ? '<span class="ldm">読み込み中…</span>' : ''}<button class="x" data-a="del" title="トラック削除">×</button></div></div>`).join('');
}
let armT = null;
tracksEl.addEventListener('click', e => {
  const tk = e.target.closest('.tk'); if (!tk) return; const t = S.song.tracks.find(x => x.id === tk.dataset.id), a = e.target.closest('[data-a]')?.dataset.a;
  if (a === 'mute' || a === 'solo') { t[a] = !t[a]; updateGains(); renderTracks(); draw(); persist(); if (S.view === 'mixer') renderMixer(); return; }
  if (a === 'fx') { S.sel = t.id; S.selNotes.clear(); if (S.view === 'arrange') S.view = 'edit'; if (S.view === 'edit') S.fxOpen = true; setView(S.view); renderTracks(); return; }
  if (a === 'del') {
    const b = e.target.closest('button'); if (S.song.tracks.length < 2) { toast('最後のトラックは消せません'); return; }
    if (armT !== t.id) { armT = t.id; b.classList.add('arm'); b.textContent = '消す?'; setTimeout(() => { if (armT === t.id) { armT = null; renderTracks(); } }, 2500); return; }
    armT = null; snap(); S.song.tracks = S.song.tracks.filter(x => x !== t); for (const sec of S.song.sections) delete sec.data[t.id]; if (S.sel === t.id) S.sel = S.song.tracks[0].id; persist(); emit('changed', true); return;
  }
  if (e.target.closest('input,select')) return;
  if (S.sel !== t.id) { S.sel = t.id; S.selNotes.clear(); renderTracks(); renderView(); }
});
tracksEl.addEventListener('focusin', e => { const tk = e.target.closest('.tk'); if (tk && S.sel !== tk.dataset.id && e.target.matches('.tn,select')) { S.sel = tk.dataset.id; S.selNotes.clear(); renderView(); $$('.tk').forEach(x => x.classList.toggle('sel', x.dataset.id === S.sel)); } });
let volBefore = null;
tracksEl.addEventListener('pointerdown', e => { if (e.target.dataset.a === 'vol') volBefore = JSON.stringify(S.song); });
tracksEl.addEventListener('input', e => {
  const tk = e.target.closest('.tk'), t = S.song.tracks.find(x => x.id === tk.dataset.id);
  if (e.target.dataset.a === 'vol') { t.vol = +e.target.value; updateGains(); }
  else if (e.target.classList.contains('tn')) { t.name = e.target.value.slice(0, 40); $('#curName').textContent = curTrack().name; }
  persist();
});
tracksEl.addEventListener('change', e => {
  const tk = e.target.closest('.tk'); if (!tk) return; const t = S.song.tracks.find(x => x.id === tk.dataset.id), a = e.target.dataset.a;
  if (a === 'vol' && volBefore) { pushUndo(volBefore); volBefore = null; return; }
  if (a === 'preset') { snap(); t.preset = e.target.value; presetDefaults(t); persist(); updateGains(); renderTracks(); preload(S.song).then(() => { renderTracks(); preview(t, /bass|timp|sub/.test(t.preset) ? 40 : 60, .6); }); }
  if (a === 'kit') { snap(); t.kit = e.target.value; persist(); renderTracks(); preload(S.song).then(() => { renderTracks(); import('./engine.js').then(m => { m.previewDrum(t, 'kick'); setTimeout(() => m.previewDrum(t, 'snare'), 280); }); }); }
});
$('#addSyn').onclick = () => { snap(); const n = S.song.tracks.filter(t => t.type === 'synth').length + 1, t = newTrack('synth', 'シンセ' + n, 'square', S.song.tracks.length); S.song.tracks.push(t); S.sel = t.id; persist(); emit('changed', true); };
$('#addDrum').onclick = () => { snap(); const t = newTrack('drum', 'ドラム' + (S.song.tracks.filter(x => x.type === 'drum').length + 1), 'synth', S.song.tracks.length); S.song.tracks.push(t); S.sel = t.id; persist(); emit('changed', true); };

// ---------- 画面の切り替え
function setView(v) { S.view = v; $$('.vt').forEach(b => b.classList.toggle('on', b.dataset.v === v)); renderView(); }
on('view', setView);
function renderView() {
  const t = curTrack(), syn = t.type === 'synth', ed = S.view === 'edit';
  $('#editView').hidden = !ed; $('#arrange').hidden = S.view !== 'arrange'; $('#mixer').hidden = S.view !== 'mixer';
  if (ed) {
    $('#curName').textContent = t.name; $('#curName').style.setProperty('--tc', t.color);
    $('#rollwrap').hidden = !syn; $('#lanewrap').hidden = !syn; $('#drum').hidden = syn; $$('.synOnly').forEach(x => x.hidden = !syn);
    $('#secSel').innerHTML = S.song.sections.map(s => `<option value="${s.id}"${s.id === curSec().id ? ' selected' : ''}>${esc(s.name)}(${s.bars}小節${s.ts !== '4/4' ? ' ' + s.ts : ''})</option>`).join('');
    const bars = curSec().bars, opts = Array.from({ length: bars }, (_, i) => `<option value="${i}">${i + 1}</option>`).join(''), f = $('#bFrom').value, to = $('#bTo').value;
    $('#bFrom').innerHTML = opts; $('#bTo').innerHTML = opts; $('#bFrom').value = f && +f < bars ? f : 0; $('#bTo').value = to && +to < bars ? to : Math.min(1, bars - 1);
    $('#lyBtn').classList.toggle('on', S.lyric);
    $('#hint').textContent = syn ? 'クリックで入力・ドラッグで長さ／移動・Shift+ドラッグで範囲選択・右クリックで削除・Altドラッグで複製・Ctrl+C/V/D でコピー/貼り付け(ルーラーの▼の位置)/複製・キーボードZ〜Mで演奏'
      : 'クリック／ドラッグで打ち込み・Shift+クリックで強く(アクセント)・右クリックで消去・楽器名クリックで試聴・ライザーと逆シンバルは置いた所から1小節かけて鳴ります';
    if (syn) sizeRoll(); else renderDrum();
  }
  $('#fxTog').classList.toggle('on', S.fxOpen); renderDock();
  renderArrange(); renderMixer(); if (!S.playing) showPos();
}
on('changed', all => { if (all) { renderTop(); renderTracks(); } renderView(); preload(S.song).then(() => renderTracks()); });
on('sel', () => { $('#selInfo').textContent = S.selNotes.size ? `${S.selNotes.size}音を選択中` : ''; });
on('octave', () => { $('#oct').textContent = 'C' + S.octave; });
$$('.vt').forEach(b => b.onclick = () => setView(b.dataset.v));

// ---------- 再生まわり
$('#playBtn').onclick = () => S.playing ? stop() : play();
$('#recBtn').onclick = () => { S.rec = !S.rec; $('#recBtn').classList.toggle('on', S.rec); toast(S.rec ? '録音待機中。再生すると、キーボード/MIDIで弾いた音が今のトラックに入ります' : '録音をやめました', 3200); };
$('#metro').onclick = () => { S.metro = !S.metro; $('#metro').classList.toggle('on', S.metro); };
$('#bpm').onchange = e => { snap(); S.song.bpm = clamp(+e.target.value || 120, 40, 300); e.target.value = S.song.bpm; persist(); updateGains(); };
$('#mvol').oninput = e => { S.song.master = +e.target.value; $('#mvolV').textContent = Math.round(S.song.master * 100); updateMaster(); persist(); const mf = document.querySelector('.strip.master .vf'); if (mf) { mf.value = S.song.master; mf.closest('.strip').querySelector('.vv').textContent = Math.round(S.song.master * 100); } };
$('#swing').oninput = e => { S.song.swing = +e.target.value; persist(); };
$('#loop').onchange = e => { S.song.loop = e.target.value; persist(); };
$('#key').innerHTML = NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
$('#key').onchange = e => { S.song.key = +e.target.value; persist(); draw(); };
$('#scale').onchange = e => { S.song.scale = e.target.value; persist(); draw(); };
$('#secSel').onchange = e => { S.sec = e.target.value; S.selNotes.clear(); renderView(); showPos(); };
$('#snap').onchange = e => { S.snap = +e.target.value; S.lastLen = S.snap; };
$('#chord').onchange = e => { S.chord = e.target.value; };
$('#strum').onchange = e => { S.strum = e.target.value; };
$('#follow').onchange = e => { S.follow = e.target.checked; };
$('#zIn').onclick = () => zoom(1.25); $('#zOut').onclick = () => zoom(.8);
$('#undo').onclick = doUndo; $('#redo').onclick = doRedo;
$$('[data-tool]').forEach(b => b.onclick = () => { S.tool = b.dataset.tool; $$('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); });
$('#fxTog').onclick = () => { S.fxOpen = !S.fxOpen; renderView(); };
$('#qBtn').onclick = quantize; $('#hBtn').onclick = humanize; $('#sdBtn').onclick = () => strumSel('down'); $('#suBtn').onclick = () => strumSel('up');
$('#cpBtn').onclick = chordDialog; $('#lfBtn').onclick = lyricDialog;
$('#lyBtn').onclick = () => { S.lyric = !S.lyric; $('#lyBtn').classList.toggle('on', S.lyric); draw(); toast(S.lyric ? '歌詞モード: ノートをダブルクリックで歌詞を入力(Enterで次の音へ)' : '歌詞モードを終了', 3000); };
$('#laneSel').onchange = e => { S.lane = e.target.value; draw(); };
$('#laneClr').onclick = clearLane;
$('#midiBtn').onclick = connectMidi;
$('#bCopy').onclick = () => {
  const sec = curSec(), L = spb(sec), f = +$('#bFrom').value * L, to = +$('#bTo').value * L, t = curTrack(); if (f === to) return; snap(); const d = td(sec, t);
  if (t.type === 'drum') { for (const [k] of DRUMS) for (let i = 0; i < L; i++) d.steps[k][to + i] = d.steps[k][f + i]; }
  else { d.notes = d.notes.filter(n => n.s < to || n.s >= to + L); d.notes.push(...d.notes.filter(n => n.s >= f && n.s < f + L).map(n => ({ ...n, s: n.s - f + to, l: Math.min(n.l, L - (n.s - f)) }))); }
  persist(); renderView(); toast(`${f / L + 1}小節目 → ${to / L + 1}小節目にコピーしました`);
};
$('#bClear').onclick = () => { const sec = curSec(), L = spb(sec), f = +$('#bFrom').value * L, t = curTrack(), d = td(sec, t); snap(); if (t.type === 'drum') { for (const [k] of DRUMS) for (let i = 0; i < L; i++) d.steps[k][f + i] = 0; } else d.notes = d.notes.filter(n => n.s < f || n.s >= f + L); S.selNotes.clear(); persist(); renderView(); toast(`${f / L + 1}小節目を消去しました`); };

// ---------- 曲の管理
$('#songSel').onchange = e => { if (S.playing) stop(); saveHistory(); openSong(S.store.songs[e.target.value]); };
$('#songName').oninput = e => { S.song.name = e.target.value.slice(0, 80) || '無題'; persist(); const o = $('#songSel').selectedOptions[0]; if (o) o.textContent = S.song.name; };
$('#newSong').onclick = () => { if (S.playing) stop(); saveHistory(); openSong(newSong()); toast('新しい曲を作りました'); };
$('#dupSong').onclick = () => { const s = JSON.parse(JSON.stringify(S.song)); s.id = uid(); s.name += ' のコピー'; openSong(s); toast('複製しました'); };
$('#tplSel').onchange = e => { const v = e.target.value; e.target.value = ''; if (!v) return; if (S.playing) stop(); saveHistory(); openSong(v === 'wa' ? sawano({ shift: -2, bpm: 160, wa: true, name: '砕月アレンジ(澤野風×和・Cm)' }) : v === 'demo' ? demo() : sawano()); toast('テンプレから曲を作りました'); };
let armSong = false;
$('#delSong').onclick = e => {
  const b = e.currentTarget; if (!armSong) { armSong = true; b.textContent = '本当に削除?'; setTimeout(() => { armSong = false; b.textContent = '削除'; }, 2500); return; }
  armSong = false; b.textContent = '削除'; if (S.playing) stop(); saveHistory(true); const id = S.song.id; delete S.store.songs[id]; removeRemote(id);
  if (!Object.keys(S.store.songs).length) { const s = newSong(); S.store.songs[s.id] = s; }
  openSong(Object.values(S.store.songs)[0]); toast('曲を削除しました(履歴からは戻せます)');
};
on('songs', () => { persist(false); renderTop(); });

// ---------- キーボードショートカット
document.addEventListener('keydown', e => {
  if (isTyping(e) || document.querySelector('.dlg-wrap')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.code === 'Space') { e.preventDefault(); S.playing ? stop() : play(); return; }
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
  if (mod && k === 'y') { e.preventDefault(); doRedo(); return; }
  if (mod && k === 's') { e.preventDefault(); persist(); saveHistory(true); toast('保存しました'); return; }
  if (S.view !== 'edit' || curTrack().type !== 'synth') return;
  if (mod && k === 'a') { e.preventDefault(); selectAll(); return; }
  if (mod && k === 'c') { if (copySel()) toast(`${S.clip.length}音をコピー`, 1200); return; }
  if (mod && k === 'x') { if (copySel()) deleteSel(); return; }
  if (mod && k === 'v') { e.preventDefault(); pasteAt(pastePos()); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { deleteSel(); return; }
  if (e.key === 'Escape') { S.selNotes.clear(); draw(); emit('sel'); return; }
  const mv = { ArrowUp: [0, e.shiftKey ? 12 : 1], ArrowDown: [0, e.shiftKey ? -12 : -1], ArrowLeft: [-S.snap, 0], ArrowRight: [S.snap, 0] }[e.key];
  if (mv && S.selNotes.size) { e.preventDefault(); moveSel(mv[0], mv[1]); }
});

// ---------- 書き出し
async function busy(label, fn) { $$('.io button').forEach(b => b.disabled = true); toast(label + '…', 60000); try { await fn(); } catch (err) { console.error(err); toast('うまくいきませんでした: ' + (err.message || err)); } $$('.io button').forEach(b => b.disabled = false); }
$('#exBtn').onclick = () => {
  const syn = S.song.tracks.filter(t => t.type === 'synth'), lyr = syn.find(t => S.song.sections.some(sec => (sec.data[t.id]?.notes || []).some(n => n.ly))) || curTrack();
  dialog('書き出し', `
    <div class="exg"><h4>音声</h4><button data-x="wav">WAV(高音質)</button><button data-x="mp3">MP3(軽い・共有向け)</button><button data-x="loop">ループWAV(つなぎ目なし)</button></div>
    <div class="exg"><h4>データ</h4><button data-x="mid">MIDI(歌詞・テンポ変更つき)</button><button data-x="json">曲データ(.json)</button></div>
    <div class="exg"><h4>歌声合成ソフト向け</h4><label class="row">歌メロのトラック<select id="exT">${syn.map(t => `<option value="${t.id}"${t === lyr ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <button data-x="xml">MusicXML(VOICEVOX・Synthesizer V など)</button><button data-x="ust">UST(UTAU・OpenUtau)</button>
      <p class="hint">USTは文字コードUTF-8です。古いUTAUで文字化けする場合はOpenUtauで開いてね。</p></div>`, {
    wide: true, onOpen: api => api.el.addEventListener('click', async ev => {
      const x = ev.target.dataset.x; if (!x) return; const nm = fname(S.song.name), tr = S.song.tracks.find(t => t.id === api.el.querySelector('#exT')?.value) || curTrack(); api.close();
      if (x === 'wav') busy('WAVを作成中', async () => give(nm, 'wav', wav(await renderSong())));
      if (x === 'loop') busy('ループWAVを作成中', async () => give(nm + '_loop', 'wav', wav(await renderSong({ loop: true }))));
      if (x === 'mp3') busy('MP3を作成中', async () => give(nm, 'mp3', await mp3(await renderSong())));
      if (x === 'mid') give(nm, 'mid', midiFile());
      if (x === 'json') give(nm, 'json', JSON.stringify(S.song));
      if (x === 'xml') give(nm + '_' + fname(tr.name), 'musicxml', musicXml(tr));
      if (x === 'ust') give(nm + '_' + fname(tr.name), 'ust', ust(tr));
    }),
  });
};
$('#imJson').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const s = sanitize(JSON.parse(await f.text())); s.id = uid(); if (S.playing) stop(); saveHistory(); openSong(s); toast('読み込みました'); }
  catch (err) { toast('読み込めないファイルでした'); }
};

// ---------- 履歴
$('#histBtn').onclick = async () => {
  await saveHistory(); const h = await getHistory(S.song.id);
  dialog('履歴(自動バックアップ)', h.length ? `<p class="hint">数分ごと・曲を切り替えたときに自動で残ります(この曲の最新40件)。</p><ul class="hist">${h.map((x, i) => { const d = new Date(x.t); return `<li><span>${d.toLocaleString('ja-JP')}</span><button data-i="${i}">この状態に戻す</button></li>`; }).join('')}</ul>` : '<p>まだ履歴がありません。</p>', {
    onOpen: api => api.el.addEventListener('click', ev => { const i = ev.target.dataset.i; if (i === undefined) return; try { const s = sanitize(JSON.parse(h[+i].j)); s.id = S.song.id; snap(); Object.assign(S.song, s); S.store.songs[s.id] = S.song; persist(); emit('changed', true); api.close(); toast('戻しました(元に戻すで取り消せます)'); } catch (err) { toast('戻せませんでした'); } }),
  });
};
setInterval(() => saveHistory(), 120000);
window.addEventListener('beforeunload', () => { try { localStorage.setItem('oreDTM.v1', JSON.stringify(S.store)); } catch (e) { } });

// ---------- プラグイン
function pluginDialog() {
  const list = () => { const ps = listPlugins(); return ps.length ? `<ul class="plist">${ps.map(m => `<li><b>${esc(m.name)}</b><span>${{ sf2: 'SoundFont', sfz: 'SFZ', wav: '音声' }[m.kind]}・${m.presets.length}音色・${(m.size / 1048576).toFixed(1)}MB</span><button data-del="${esc(m.id)}">削除</button></li>`).join('')}</ul>` : '<p class="hint">まだ何も入っていません。</p>'; };
  dialog('プラグイン音源', `
    <p class="hint">パソコンに保存した音源ファイルを取り込んで、音色として使えます。取り込んだ音源はこのブラウザに保存されます(PCごと)。Kontakt・VST形式はブラウザでは動かないので、無料配布の多い次の形式に対応しています。</p>
    <div class="pimp"><label class="btn">SoundFont(.sf2)を追加<input type="file" id="pSf2" accept=".sf2" hidden></label>
    <label class="btn">SFZ音源のフォルダを追加<input type="file" id="pSfz" webkitdirectory hidden></label>
    <label class="btn">WAVなどの音声を追加<input type="file" id="pWav" accept="audio/*,.wav,.flac,.ogg,.mp3" multiple hidden></label></div>
    <p class="hint">取り込み後、トラックの音色一覧の「プラグイン」に並びます。音声ファイルは、ドラム画面の各行の右にある選択欄から、ドラムの音としても使えます。<br>無料音源は「Musical Artifacts」「SFZ Instruments」などで探せます。</p>
    <div id="pList">${list()}</div>`, {
    wide: true, onOpen: api => {
      const refresh = () => { api.el.querySelector('#pList').innerHTML = list(); renderTracks(); renderView(); };
      const run = async (lab, fn) => { toast(lab + '…', 120000); try { const m = await fn(); toast(`「${m.name}」を追加しました`); refresh(); } catch (err) { toast('取り込めませんでした: ' + (err.message || err), 5000); } };
      api.el.querySelector('#pSf2').onchange = e => { const f = e.target.files[0]; if (f) run('SoundFontを取り込み中', () => importSF2(f)); };
      api.el.querySelector('#pSfz').onchange = e => { const fs = [...e.target.files]; if (fs.length) run('SFZを取り込み中', () => importSFZ(fs, (n, all) => toast(`サンプルを保存中… ${n}/${all}`, 60000))); };
      api.el.querySelector('#pWav').onchange = async e => { for (const f of e.target.files) await run(`${f.name} を取り込み中`, () => importWav(f)); };
      api.el.addEventListener('click', async ev => { const id = ev.target.dataset.del; if (!id) return; if (!ev.target.dataset.arm) { ev.target.dataset.arm = 1; ev.target.textContent = '本当に削除?'; return; } await removePlugin(id); refresh(); toast('削除しました'); });
    },
  });
}
$('#plugBtn').onclick = pluginDialog;

// ---------- 同期
function syncDialog() {
  const c = cfg();
  dialog('PC間の同期(GitHub)', `
    <p class="hint">曲をGitHubの非公開リポジトリに保存して、デスクトップとノートPCで同じ曲を使えるようにします。各PCで一度だけ設定してください。</p>
    <ol class="steps"><li>GitHubで非公開リポジトリ(例: <code>ore-dtm-songs</code>)を用意する</li>
    <li>GitHubの Settings → Developer settings → Fine-grained tokens でトークンを作る。対象はそのリポジトリだけ、権限は「Contents: Read and write」</li>
    <li>下に入力して「接続テスト」→「同期をオンにする」</li></ol>
    <label class="row">リポジトリ<input id="syR" type="text" placeholder="ユーザー名/リポジトリ名" value="${esc(c.repo || 'Komari0405/ore-dtm-songs')}"></label>
    <label class="row">トークン<input id="syT" type="password" autocomplete="off" placeholder="github_pat_…" value="${esc(c.token || '')}"></label>
    <p class="hint">トークンはこのブラウザの中にだけ保存されます。共用のPCでは使わないでね。</p>
    <div class="dlg-f"><button id="syTest">接続テスト</button><button id="syOn" class="pri">${c.on ? '設定を保存して今すぐ同期' : '同期をオンにする'}</button>${c.on ? '<button id="syOff">同期をオフにする</button>' : ''}</div>`, {
    onOpen: api => {
      const val = () => ({ repo: api.el.querySelector('#syR').value.trim().replace(/^https:\/\/github.com\//, '').replace(/\/$/, ''), token: api.el.querySelector('#syT').value.trim() });
      api.el.querySelector('#syTest').onclick = async () => { const v = val(); setCfg({ ...cfg(), ...v }); try { toast(`つながりました: ${await testConn()}`); } catch (err) { toast(err.message, 4000); } };
      api.el.querySelector('#syOn').onclick = async () => { const v = val(); setCfg({ ...v, on: false }); try { await testConn(); setCfg({ ...v, on: true }); api.close(); syncAll(); } catch (err) { toast(err.message, 4000); } };
      const off = api.el.querySelector('#syOff'); if (off) off.onclick = () => { setCfg({ ...cfg(), on: false }); api.close(); toast('同期をオフにしました'); renderSync(); };
    },
  });
}
function renderSync(s = syncStatus()) { const c = cfg(); $('#syncBtn').textContent = c.on ? (s || '同期') : '同期の設定'; $('#syncBtn').classList.toggle('err', s === '同期エラー'); }
on('sync', renderSync);
$('#syncBtn').onclick = () => { const c = cfg(); if (c.on) { syncAll(); } else syncDialog(); };
$('#syncBtn').oncontextmenu = e => { e.preventDefault(); syncDialog(); };
$('#syncSet').onclick = syncDialog;

// ---------- テーマ変更に追従
new MutationObserver(() => { readC(); draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readC(); draw(); });
new ResizeObserver(() => { if (S.song && S.view === 'edit' && curTrack().type === 'synth') sizeRoll(); }).observe($('#rollwrap'));

// ---------- 起動
(async () => {
  S.store = loadStore();
  await initPlugins();
  S.song = S.store.songs[S.store.cur]; S.sel = S.song.tracks[0].id; S.sec = S.song.arr[0] || S.song.sections[0].id;
  readC(); renderTop(); renderTracks(); setView('edit'); scrollToPitch(79); renderSync();
  document.fonts && document.fonts.ready.then(() => draw());
  preload(S.song).then(() => renderTracks());
  if (cfg().on) syncAll(true);
  saveHistory();
})();
