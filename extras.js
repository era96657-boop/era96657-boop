// Apex v10：開局辨識與搜尋（資料 lichess-org/chess-openings，CC0）、棋盤標記
(() => {
  const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const board = document.getElementById('chessBoard');
  let openings = [], byMoves = new Map(), lastFen;

  const label = el('span', { textContent: '開局資料載入中' });
  const openBtn = el('button', { type: 'button', textContent: '開局庫', className: 'btn-minimal px-3 py-1.5 rounded-md text-xs' });
  const bar = el('div', { id: 'openingBar' });
  bar.append(label, openBtn);
  document.querySelector('main > section > div[class*="lg:col-span-7"]').append(bar);

  function showName() {
    let found;
    // 只比對從標準開局走出的著法順序
    if (state.fens[0] === new Chess().fen()) {
      const sans = state.history.slice(0, state.currentPly).map(m => m.san.replace(/[+#]/g, ''));
      while (sans.length && !(found = byMoves.get(sans.join(' ')))) sans.pop();
    }
    label.textContent = found ? `${found[0]}　${apexZh(found[1])}` : openings.length ? '尚未辨識出開局' : label.textContent;
  }

  const dlg = el('dialog', { id: 'openingDialog' });
  const search = el('input', { type: 'search', placeholder: '搜尋 ECO、中文或英文名稱' });
  const list = el('div');
  const close = el('button', { type: 'button', textContent: '關閉', onclick: () => dlg.close() });
  dlg.append(search, close, list);
  document.body.append(dlg);
  function filter() {
    const q = search.value.trim().toLowerCase();
    const hits = openings.filter(o => `${o[0]} ${o[1]} ${apexZh(o[1])}`.toLowerCase().includes(q));
    list.replaceChildren(el('p', { textContent: `共 ${hits.length} 筆，最多顯示 50 筆` }), ...hits.slice(0, 50).map(o => el('button', {
      type: 'button', className: 'hit', textContent: `${o[0]}　${apexZh(o[1])}　(${o[2]})`,
      onclick: () => {
        const c = new Chess();
        o[2].split(' ').forEach(m => c.move(m, { sloppy: true }));
        dlg.close(); loadPgnGame(c.pgn(), true); goToPly(state.history.length);
      }
    })));
  }
  search.oninput = filter;
  openBtn.onclick = () => { filter(); dlg.showModal(); };

  // 標記：滑鼠右鍵點一下畫圓，拖曳畫箭頭；左鍵或換局面清除
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.id = 'userMarks'; svg.setAttribute('viewBox', '0 0 8 8');
  board.parentElement.append(svg);
  const square = e => {
    const r = board.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top].map(v => Math.min(7, Math.max(0, Math.floor(v / r.width * 8))) + .5);
  };
  const shape = (tag, attrs) => {
    const s = document.createElementNS(NS, tag);
    for (const k in attrs) s.setAttribute(k, attrs[k]);
    svg.append(s);
  };
  let from;
  board.addEventListener('contextmenu', e => e.preventDefault());
  board.addEventListener('pointerdown', e => { if (e.button === 2) from = square(e); else svg.replaceChildren(); });
  window.addEventListener('pointerup', e => {
    if (e.button !== 2 || !from) return;
    const [x, y] = from, [a, b] = square(e); from = null;
    if (x === a && y === b) return shape('circle', { cx: x, cy: y, r: .44, fill: 'none', 'stroke-width': .08 });
    const t = Math.atan2(b - y, a - x), p = (d, w) => `${a - d * Math.cos(t) - w * Math.sin(t)},${b - d * Math.sin(t) + w * Math.cos(t)}`;
    shape('line', { x1: x, y1: y, x2: a - .35 * Math.cos(t), y2: b - .35 * Math.sin(t), 'stroke-width': .16 });
    shape('polygon', { points: `${a},${b} ${p(.4, .25)} ${p(.4, -.25)}` });
  });

  window.apexOpening = history => {
    const sans = history.map(s => s.replace(/[+#]/g, ''));
    while (sans.length) { const found = byMoves.get(sans.join(' ')); if (found) return found; sans.pop(); }
  };

  const render = window.renderBoard;
  window.renderBoard = (...args) => {
    render(...args);
    const key = `${state.fens[state.currentPly]}|${state.flipped}`;
    if (key !== lastFen) { svg.replaceChildren(); lastFen = key; }
    showName();
  };

  fetch('openings.json').then(r => r.ok ? r.json() : Promise.reject()).then(data => {
    openings = data;
    for (const o of data) byMoves.set(o[2], o);
    showName();
  }).catch(() => { label.textContent = '開局資料載入失敗'; });
})();
