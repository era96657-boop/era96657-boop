// Apex v10：手機控制列、棋盤大小、FEN 匯入
(() => {
  const el = (tag, props) => Object.assign(document.createElement(tag), props);
  const nav = el('nav', { id: 'mobileNav' });
  for (const [id, text, label] of [['btnFirst','⏮','回到開局'],['btnPrev','◀','上一步'],['btnNext','▶','下一步'],['btnLast','⏭','跳至終局'],['btnFlip','⇅','翻轉棋盤']]) {
    const b = el('button', { type: 'button', textContent: text, onclick: () => document.getElementById(id).click() });
    b.setAttribute('aria-label', label); nav.append(b);
  }
  document.body.append(nav);

  const column = document.querySelector('main > section > div[class*="lg:col-span-7"]');
  const row = el('label', { id: 'boardSizeRow', textContent: '棋盤大小 ', className: 'flex items-center justify-center gap-2 text-xs' });
  const range = el('input', { id: 'boardSize', type: 'range', min: 50, max: 100, value: 100 });
  const apply = () => column.style.setProperty('--board', range.value + '%');
  try { range.value = localStorage.getItem('apexBoardSize') || 100; } catch {}
  range.oninput = () => { apply(); try { localStorage.setItem('apexBoardSize', range.value); } catch {} };
  row.append(range); column.append(row); apply();

  const input = el('input', { id: 'fenInput', placeholder: '或貼上 FEN 局面', className: 'w-full rounded-md px-3 py-2 text-xs' });
  input.style.cssText = 'background:#111827;border:1px solid #4b5563;color:#f3f4f6';
  // 格式正確不代表局面合法
  const illegal = fen => {
    const [board, turn, ...rest] = fen.split(/\s+/), ranks = board.split('/');
    if (board.split('K').length !== 2 || board.split('k').length !== 2) return '雙方必須各有一個王';
    if (/p/i.test(ranks[0] + ranks[7])) return '兵不能在第 1 或第 8 橫列';
    const other = new Chess();
    if (!other.load([board, turn === 'w' ? 'b' : 'w', rest[0], '-', 0, 1].join(' '))) return '棋盤資料無效';
    if (other.in_check()) return '不該走棋的一方正被將軍';
  };
  const load = el('button', { type: 'button', id: 'btnLoadFen', textContent: '載入 FEN', className: 'btn-minimal px-3 py-1.5 rounded-md text-xs' });
  load.onclick = () => {
    const fen = input.value.trim(), check = new Chess().validate_fen(fen);
    if (!check.valid) { showToast('FEN 格式錯誤：' + check.error); return; }
    const problem = illegal(fen);
    if (problem) { showToast('不合法的局面：' + problem); return; }
    document.getElementById('btnClosePgnModal').click();
    loadPgnGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n*`, true);
  };
  document.getElementById('pgnTextarea').after(input, load);
})();

// 關鍵錯誤列表：只使用本次引擎分析的資料，並標示實際分析引擎來源
(() => {
  const panel = document.getElementById('tabPanelReview');
  const box = Object.assign(document.createElement('section'), { id: 'keyErrors' });
  panel.append(box);
  const make = (tag, text, parent) => parent.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
  const score = cp => Math.abs(cp) > 28000 ? (cp > 0 ? '白方將死優勢' : '黑方將死優勢') : (cp > 0 ? '+' : '') + (cp / 100).toFixed(2);
  const san = i => state.bestMoves[i] ? uciPvToSan(state.fens[i], [state.bestMoves[i]]) : '';
  const labels = { brilliant: 'Brilliant !!', great: 'Great Move !', inaccuracy: 'Inaccuracy ?!', mistake: 'Mistake ?', blunder: 'Blunder ??', miss: 'Miss：錯失機會' };

  function render() {
    box.replaceChildren();
    make('h3', '關鍵棋步', box);
    const rev = typeof window.apexGetReviewEngine === 'function' ? window.apexGetReviewEngine() : null;
    const srcName = rev?.name || (typeof window.apexEngineName === 'function' ? window.apexEngineName() : '');
    if (srcName) {
      const meta = make('p', `本次 Game Review 引擎：${srcName}${rev?.depth ? ` • D${rev.depth}` : ''}`, box);
      meta.className = 'review-engine-source';
    }
    let found = 0;
    state.history.forEach((move, i) => {
      const label = labels[state.moveClasses[i + 1]];
      if (!label) return;
      found++;
      const number = state.fens[i].split(' ')[5];
      const item = make('button', '', box);
      item.type = 'button';
      item.onclick = () => { goToPly(i + 1); document.getElementById('chessBoard').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      make('strong', `${number}${move.color === 'w' ? '.' : '...'} ${move.san}　${label}`, item);
      make('span', `最佳走法：${san(i) || '無資料'}`, item);
      make('span', `評估（白方視角）：${score(state.evals[i])} → ${score(state.evals[i + 1])}`, item);
      if (san(i + 1)) make('span', `對手的最佳回應：${san(i + 1)}`, item);
    });
    if (!found) make('p', '這次分析沒有發現 Brilliant、Great Move 或重大錯失。', box);
  }

  // 掛在既有函式外層，不改分析邏輯
  const stats = window.renderReviewStats, load = window.loadPgnGame;
  window.renderReviewStats = (...args) => { stats(...args); render(); };
  window.loadPgnGame = (...args) => { box.replaceChildren(); return load(...args); };
})();

// Stockfish 分析強度：只調整思考時間（毫秒）與深度上限，引擎本身不變
(() => {
  const levels = { precise: { label: '精準', review: 5000, live: 10000, depth: 28 }, fast: { label: '快速', review: 260, live: 1500, depth: 16 }, normal: { label: '標準', review: 1000, live: 3000, depth: 20 }, deep: { label: '深入', review: 2500, live: 8000, depth: 26 } };
  let level = 'normal';
  try { if (levels[localStorage.getItem('apexStrength')]) level = localStorage.getItem('apexStrength'); } catch {}
  window.apexStrength = () => levels[level];
  const select = Object.assign(document.createElement('select'), { id: 'strength' });
  for (const [value, l] of Object.entries(levels)) select.append(new Option(`${l.label}（整盤每步約 ${l.review / 1000} 秒）`, value));
  select.value = level;
  select.onchange = () => {
    level = select.value;
    try { localStorage.setItem('apexStrength', level); } catch {}
    if (typeof window.apexSetEngineState === 'function') window.apexSetEngineState({});
    if (state.isAnalyzingGame) showToast('新設定會用在接下來的局面');
    else if (state.history.length) runFullGameAnalysis();
    else runLiveAnalysis();
  };
  const row = Object.assign(document.createElement('label'), { id: 'strengthRow', textContent: '分析強度 ' });
  row.append(select);
  document.querySelector('main > section > div[class*="lg:col-span-7"]').append(row);
})();

// 整盤分析引擎池：嚴格依據「目前實際執行中的版本」建立，不因未重整的 localStorage 偷載 Full
window.apexPool = (fens, analyze, opts = {}) => {
  const variant = opts.variant || (apexFullEngine() ? 'full' : 'lite');
  const isFull = variant === 'full';
  const cores = navigator.hardwareConcurrency || 2;
  const size = isFull ? 1 : Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 4, Math.max(1, cores - 1), fens.length);
  const shared = isFull && opts.sharedEngine ? opts.sharedEngine : null;
  const engines = shared
    ? [shared]
    : Array.from({ length: size }, () => new SfEngine(apexEngineUrl(variant), { variant }));

  const done = [], results = fens.map((_, i) => new Promise(resolve => { done[i] = resolve; }));
  let next = fens.length - 1, closed = false;
  engines.forEach(async engine => {
    while (!closed && next >= 0) {
      const i = next--;
      try { done[i](await analyze(fens[i], engine)); }
      catch (err) { done[i]({ failed: true, error: err?.message || 'Worker 執行失敗', engineVariant: variant, engineName: apexEngineName(variant) }); }
    }
  });
  return {
    size,
    variant,
    results,
    close: () => {
      closed = true;
      if (shared) shared.cancel();
      else engines.forEach(e => e.destroy());
    }
  };
};

// 手機控制列改用一致的線條圖示
(() => {
  const paths = ['M7 5v14M18 6l-7 6 7 6', 'M15 6l-7 6 7 6', 'M9 6l7 6-7 6', 'M17 5v14M6 6l7 6-7 6', 'M8 4v15M4 15l4 4 4-4M16 20V5M12 9l4-4 4 4'];
  document.querySelectorAll('#mobileNav button').forEach((b, i) => {
    b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[i]}"/></svg>`;
  });
})();
