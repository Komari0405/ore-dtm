// アプリ全体の状態と簡単なイベント
export const S = {
  song: null, store: null,
  sel: null,          // 選択中トラックID
  sec: null,          // 編集中セクションID
  view: 'edit',       // edit | arrange | mixer
  tool: 'pen', snap: 2, lastLen: 2, chord: 'one', strum: 'none',
  cw: 26, follow: true, lane: 'vel', lyric: false,
  selNotes: new Set(), clip: null,
  playing: false, rec: false, metro: false, recQ: true,
  octave: 4, fxOpen: false, autoAud: true,
};
const L = {};
export const on = (e, f) => (L[e] || (L[e] = [])).push(f);
export const emit = (e, ...a) => (L[e] || []).forEach(f => f(...a));
