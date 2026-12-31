/* Apex v10: full per-move grading (WDL first, CP fallback) */
(() => {
  'use strict';
  const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const META = {
    brilliant: { label: 'Brilliant', zh: '驚艷好棋', color: '#a78bfa', symbol: '!!' },
    great: { label: 'Great Move', zh: '絕妙棋', color: '#60a5fa', symbol: '!' },
    best: { label: 'Best', zh: '最佳棋', color: '#4ade80', symbol: '★' },
    excellent: { label: 'Excellent', zh: '優秀', color: '#2dd4bf', symbol: '✓✓' },
    good: { label: 'Good', zh: '好棋', color: '#a3e635', symbol: '✓' },
    book: { label: 'Book', zh: '開局庫', color: '#a1a1aa', symbol: '▤' },
    inaccuracy: { label: 'Inaccuracy', zh: '疑問手', color: '#facc15', symbol: '?!' },
    mistake: { label: 'Mistake', zh: '錯著', color: '#fb923c', symbol: '?' },
    blunder: { label: 'Blunder', zh: '漏著', color: '#f87171', symbol: '??' },
    miss: { label: 'Miss', zh: '錯失機會', color: '#fb7185', symbol: '✕' }
  };
  let bookPromise = null;
  function normalizeSan(san) {
    return String(san || '').replace(/(?:e\.p\.?)$/i, '').replace(/[+#?!]+$/g, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
  }
  function expectedFromWdl(wdl) {
    if (!wdl) return null;
    const win = Number(wdl.win), draw = Number(wdl.draw), loss = Number(wdl.loss);
    const total = win + draw + loss;
    return Number.isFinite(total) && total > 0 ? (win + draw * 0.5) / total : null;
  }
  function expectedFromCp(cp, cpToWinPct, color) {
    const n = Number(cp);
    if (!Number.isFinite(n) || typeof cpToWinPct !== 'function') return null;
    const white = Math.max(0, Math.min(1, cpToWinPct(n) / 100));
    return color === 'w' ? white : 1 - white;
  }
  function expectedTerminal(fen, color) {
    try {
      const board = new Chess(fen);
      if (!board.game_over()) return null;
      if (board.in_checkmate()) return board.turn() === color ? 0 : 1;
      return 0.5;
    } catch (_) { return null; }
  }
  function expectedForPosition(position, fen, color, cpToWinPct) {
    if (!position) return null;
    const wdl = expectedFromWdl(position.wdl || position.lines?.[0]?.wdl);
    if (wdl !== null) {
      const turn = String(fen || '').split(/\s+/)[1];
      return turn === color ? wdl : 1 - wdl;
    }
    return expectedFromCp(position.cp, cpToWinPct, color);
  }
  function expectedForLine(line, fen, color, cpToWinPct) {
    if (!line) return null;
    const wdl = expectedFromWdl(line.wdl);
    if (wdl !== null) {
      const turn = String(fen || '').split(/\s+/)[1];
      return turn === color ? wdl : 1 - wdl;
    }
    return expectedFromCp(line.cp, cpToWinPct, color);
  }
  function gradeFromLoss(loss) {
    if (loss <= 0) return 'best';
    if (loss < 2) return 'excellent';
    if (loss < 5) return 'good';
    if (loss < 10) return 'inaccuracy';
    if (loss <= 20) return 'mistake';
    return 'blunder';
  }
  function loadBookPrefixes() {
    if (!bookPromise) {
      bookPromise = fetch(new URL('openings.json', document.baseURI).href, { cache: 'force-cache' })
        .then(r => { if (!r.ok) throw new Error('開局庫載入失敗'); return r.json(); })
        .then(rows => {
          const prefixes = new Set();
          for (const row of rows) {
            const tokens = String(row?.[2] || '').split(/\s+/).filter(Boolean).map(normalizeSan);
            let prefix = '';
            for (const token of tokens) {
              prefix = prefix ? prefix + ' ' + token : token;
              prefixes.add(prefix);
            }
          }
          return prefixes;
        })
        .catch(() => new Set());
    }
    return bookPromise;
  }
  function moveFromUci(chess, uci) {
    if (!chess || !uci || uci.length < 4) return null;
    try { return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); }
    catch (_) { return null; }
  }
  function isUciCapture(fen, uci, targetSquare) {
    try {
      const board = new Chess(fen), move = moveFromUci(board, uci);
      return !!move && !!move.captured && (!targetSquare || move.to === targetSquare);
    } catch (_) { return false; }
  }
  function descriptionFor(grade, loss, reason) {
    if (reason) return reason;
    const n = Number(loss || 0).toFixed(1) + '%';
    return ({
      brilliant: '以正確棄子取得戰術或位置補償；引擎確認此犧牲仍接近最佳。',
      great: '這是維持優勢或守住平局的關鍵著法，第二佳選擇明顯較差。',
      best: '引擎最佳著法，或經 MultiPV 確認等價的最佳選擇。',
      excellent: '非常接近最佳著法，預期得分率損失低於 2%。',
      good: '可接受的好棋，預期得分率損失低於 5%。',
      book: '符合 openings.json 開局資料庫中的定式走法。',
      inaccuracy: '這步棋讓預期得分率下降約 ' + n + '。',
      mistake: '這步棋讓預期得分率下降約 ' + n + '。',
      blunder: '這步棋造成超過 20% 的預期得分率損失。',
      miss: '錯過了可以直接將殺或取得重大子力優勢的機會。'
    })[grade] || '引擎已完成此步棋的局面比較。';
  }
  async function classifyAll(args) {
    const history = args.history || [], fens = args.fens || [];
    const positions = args.positionEvals || [], cpToWinPct = args.cpToWinPct;
    const bookPrefixes = await loadBookPrefixes();
    const isStandardStart = fens[0] === STANDARD_FEN;
    const result = new Array(fens.length).fill(null), sans = [];
    for (let ply = 1; ply < fens.length; ply++) {
      const move = history[ply - 1], before = positions[ply - 1], after = positions[ply];
      if (!move || !before || !after) continue;
      sans.push(normalizeSan(move.san));
      const mover = move.color, playedUci = move.from + move.to + (move.promotion || '');
      const lines = Array.isArray(before.lines) ? before.lines.filter(Boolean) : [];
      const bestUci = before.bestUci || lines[0]?.pv?.[0] || '';
      const bestLine = lines.find(x => x.pv?.[0] === bestUci) || lines[0] || null;
      const secondLine = lines.find(x => x !== bestLine && x.pv?.[0] !== bestUci) || lines[1] || null;
      const bestExpected = expectedForLine(bestLine, fens[ply - 1], mover, cpToWinPct)
        ?? expectedForPosition(before, fens[ply - 1], mover, cpToWinPct);
      const terminalExpected = expectedTerminal(fens[ply], mover);
      let actualExpected = terminalExpected ?? expectedForPosition(after, fens[ply], mover, cpToWinPct);
      const playedLine = lines.find(x => x.pv?.[0] === playedUci);
      if (playedLine) {
        const lineScore = expectedForLine(playedLine, fens[ply - 1], mover, cpToWinPct);
        if (lineScore !== null) actualExpected = lineScore;
      }
      const forced = new Chess(fens[ply - 1]).moves().length <= 1;
      let loss = Number.isFinite(bestExpected) && Number.isFinite(actualExpected)
        ? Math.max(0, (bestExpected - actualExpected) * 100) : 0;
      if (playedUci === bestUci || forced) loss = 0;
      if (loss < 0) loss = 0;
      const secondExpected = expectedForLine(secondLine, fens[ply - 1], mover, cpToWinPct);
      const secondBestGap = secondExpected === null || bestExpected === null
        ? null : Math.max(0, bestExpected - secondExpected);

      // Miss: missed forced mate or a clear winning immediate capture.
      let missReason = '';
      const mate = bestLine?.mate ?? before.mate;
      const mateForMover = Number.isFinite(mate) && Math.abs(mate) <= 2
        && Math.sign(mate) === (mover === 'w' ? 1 : -1);
      if (playedUci !== bestUci && mateForMover && loss >= 2) {
        missReason = '錯過引擎確認的強制將殺機會（' + (Math.abs(mate) === 1 ? 'Mate in 1' : 'Mate in 2') + '）。';
      } else if (playedUci !== bestUci && loss >= 5 && bestUci) {
        try {
          const bestMove = moveFromUci(new Chess(fens[ply - 1]), bestUci);
          const captured = bestMove?.captured || '', value = PIECE_VALUE[captured] || 0;
          if (value >= 5) missReason = '錯過立即吃掉對方' + (captured === 'q' ? '后' : '車') + '的機會。';
          else if (value >= 3 && loss >= 10) missReason = '錯過立即贏得一個輕子的重要機會。';
        } catch (_) {}
      }

      // Brilliant: a non-pawn piece is en prise, but the strongest reply declines it.
      let brilliantReason = '';
      if (!forced && !move.captured && !move.promotion && loss < 2 && bestExpected !== null && bestExpected >= 0.45) {
        try {
          const offeredPiece = new Chess(fens[ply - 1]).get(move.from);
          if (offeredPiece && offeredPiece.type !== 'p' && offeredPiece.type !== 'k') {
            const replies = new Chess(fens[ply]).moves({ verbose: true });
            const canTake = replies.some(reply => reply.to === move.to && reply.captured === offeredPiece.type);
            const bestReply = after.bestUci || after.lines?.[0]?.pv?.[0] || '';
            if (canTake && !isUciCapture(fens[ply], bestReply, move.to) && actualExpected !== null && actualExpected >= 0.45) {
              brilliantReason = '主動把' + ({ n: '馬', b: '象', r: '車', q: '后' }[offeredPiece.type] || '棋子') + '置於可被吃的位置，但引擎最佳應對選擇不吃，證明有補償。';
            }
          }
        } catch (_) {}
      }
      const isBestOrEquivalent = loss === 0;
      const great = !forced && isBestOrEquivalent && bestExpected !== null && bestExpected >= 0.49
        && secondBestGap !== null && secondBestGap >= 0.10;
      const bookKey = sans.join(' ');
      const book = isStandardStart && bookPrefixes.has(bookKey) && loss <= 2;
      let grade = gradeFromLoss(loss);
      if (missReason) grade = 'miss';
      else if (brilliantReason) grade = 'brilliant';
      else if (great) grade = 'great';
      else if (book && ['best', 'excellent', 'good'].includes(grade)) grade = 'book';
      result[ply] = {
        ply, color: mover, san: move.san, playedUci, class: grade,
        winLoss: Number(loss.toFixed(3)),
        bestExpected: Number((bestExpected ?? 0.5).toFixed(4)),
        actualExpected: Number((actualExpected ?? 0.5).toFixed(4)),
        source: terminalExpected !== null ? 'terminal' : (before.wdl && after.wdl ? 'wdl' : 'cp'),
        beforeCp: Number.isFinite(before.cp) ? before.cp : null,
        afterCp: Number.isFinite(after.cp) ? after.cp : null,
        afterGameOver: terminalExpected !== null,
        forced, bestUci, secondBestUci: secondLine?.pv?.[0] || '',
        secondBestGap: secondBestGap === null ? null : Number((secondBestGap * 100).toFixed(2)),
        pv: bestLine?.pv || before.pv || [], mate: mate ?? null,
        reason: missReason || brilliantReason || descriptionFor(grade, loss),
        book
      };
    }
    return result;
  }
  function selfTest() {
    const tests = [
      [0, 'best'], [0.001, 'excellent'], [0.05, 'excellent'], [1.99, 'excellent'],
      [2, 'good'], [4.99, 'good'], [5, 'inaccuracy'], [9.99, 'inaccuracy'],
      [10, 'mistake'], [20, 'mistake'], [20.001, 'blunder']
    ];
    const results = tests.map(([loss, expected]) => ({ loss, expected, actual: gradeFromLoss(loss), passed: gradeFromLoss(loss) === expected }));
    results.push({
      test: 'wdl expected score',
      expected: 0.75,
      actual: expectedFromWdl({ win: 500, draw: 500, loss: 0 }),
      passed: expectedFromWdl({ win: 500, draw: 500, loss: 0 }) === 0.75
    });
    return results;
  }

  const panel = document.getElementById('tabPanelReview');
  let section = null, list = null, detail = null, filter = null, summary = null, selectedPly = 0;
  let returnPly = null, selectingReviewMove = false, originalGoToPly = null;
  function lineToSan(fen, pv) {
    if (typeof uciPvToSan !== 'function') return (pv || []).join(' ');
    return uciPvToSan(fen, pv || []);
  }
  function addDetailLine(label, value, muted = false) {
    const row = document.createElement('div'), strong = document.createElement('strong');
    strong.textContent = label + '：';
    row.append(strong, document.createTextNode(value || '無資料'));
    if (muted) row.className = 'mr-muted';
    detail.append(row);
  }
  function updateSelection() {
    if (list) list.querySelectorAll('[data-ply]').forEach(row => row.classList.toggle('active', Number(row.dataset.ply) === selectedPly));
  }
  function showDetails(ply) {
    selectedPly = ply;
    detail.replaceChildren();
    const review = state.moveReview?.[ply], move = state.history[ply - 1];
    if (!review || !move) { detail.classList.add('hidden'); return; }
    detail.classList.remove('hidden');
    const meta = META[review.class] || META.good;
    const title = document.createElement('div'), strong = document.createElement('strong');
    strong.textContent = meta.label + '（' + meta.zh + '）';
    strong.style.color = meta.color;
    title.append(strong, document.createTextNode('　' + move.san + '　損失 ' + review.winLoss.toFixed(1) + '%'));
    detail.append(title);
    addDetailLine('評語', review.reason);
    addDetailLine('評分基準', review.source === 'wdl' ? 'Stockfish WDL（勝／和／負換算預期得分率）' : (review.source === 'terminal' ? '終局規則精確計算' : 'CP 轉換的預期得分率近似值'));
    const formatCp = cp => cp === null || cp === undefined ? '終局／無一般分數' : (Math.abs(cp) > 25000 ? (cp > 0 ? '+' : '-') + 'M' + Math.max(1, 29000 - Math.abs(cp)) : (cp > 0 ? '+' : '') + (cp / 100).toFixed(2));
    addDetailLine('實際評估（白方視角）', formatCp(review.beforeCp) + ' → ' + (review.afterGameOver ? (review.actualExpected > 0.5 ? '勝棋終局' : (review.actualExpected < 0.5 ? '敗棋終局' : '和棋終局')) : formatCp(review.afterCp)));
    addDetailLine('最佳著法', lineToSan(state.fens[ply - 1], review.bestUci ? [review.bestUci] : []));
    addDetailLine('第二佳著法', lineToSan(state.fens[ply - 1], review.secondBestUci ? [review.secondBestUci] : []));
    addDetailLine('最佳變化', lineToSan(state.fens[ply - 1], review.pv));
    addDetailLine('最佳預期得分率', (review.bestExpected * 100).toFixed(1) + '%');
    addDetailLine('實際預期得分率', (review.actualExpected * 100).toFixed(1) + '%');
    if (review.secondBestGap !== null) addDetailLine('最佳與第二佳差距', review.secondBestGap.toFixed(1) + ' 個百分點');
    if (review.forced) addDetailLine('補充', '這是唯一合法著法，不納入精準度加權。', true);
    if (returnPly !== null) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'mr-row';
      back.textContent = '↩ 返回原本棋步';
      back.addEventListener('click', () => {
        const target = returnPly;
        returnPly = null;
        selectedPly = 0;
        if (originalGoToPly) originalGoToPly(target);
        detail.classList.add('hidden');
        updateSelection();
      });
      detail.append(back);
    }
    updateSelection();
  }
  function passesFilter(review, move, value) {
    if (value === 'all') return true;
    if (value === 'errors') return ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(review.class);
    if (value === 'white' || value === 'black') return move.color === (value === 'white' ? 'w' : 'b');
    return review.class === value;
  }
  function render() {
    if (!section || !list) return;
    list.replaceChildren();
    const reviews = state.moveReview || [];
    let wdlCount = 0, cpCount = 0;
    for (let p = 1; p < reviews.length; p++) if (reviews[p]) {
      if (reviews[p].source === 'wdl') wdlCount++; else cpCount++;
    }
    summary.textContent = state.isAnalyzingGame ? '分析中…'
      : '共 ' + state.history.length + ' 步 · WDL ' + wdlCount + ' · CP 估算 ' + cpCount;
    let shown = 0;
    for (let p = 1; p <= state.history.length; p++) {
      const review = reviews[p], move = state.history[p - 1];
      if (!review || !passesFilter(review, move, filter.value)) continue;
      shown++;
      const row = document.createElement('button');
      row.type = 'button'; row.className = 'mr-row' + (p === selectedPly ? ' active' : ''); row.dataset.ply = String(p);
      const startFen = (state.fens[p - 1] || '').split(/\s+/), moveNo = Number(startFen[5]) || p;
      const san = document.createElement('span'); san.className = 'mr-san';
      san.textContent = moveNo + (move.color === 'w' ? '.' : '...') + ' ' + move.san;
      const grade = document.createElement('span'); grade.className = 'mr-grade';
      grade.style.color = (META[review.class] || META.good).color;
      grade.textContent = (META[review.class] || META.good).label + ' · ' + review.winLoss.toFixed(1) + '%';
      row.append(san, grade);
      row.addEventListener('click', () => {
        if (returnPly === null) returnPly = state.currentPly;
        selectingReviewMove = true;
        try { if (typeof window.goToPly === 'function') window.goToPly(p); }
        finally { selectingReviewMove = false; }
        showDetails(p);
        document.getElementById('chessBoard')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      list.append(row);
    }
    if (!shown) {
      const empty = document.createElement('div'); empty.className = 'mr-empty';
      empty.textContent = state.history.length ? '此篩選條件沒有符合的棋步。' : '載入 PGN 並完成分析後，這裡會列出每一步棋。';
      list.append(empty);
    }
    if (selectedPly > 0 && reviews[selectedPly]) showDetails(selectedPly);
    else detail.classList.add('hidden');
    updateSelection();
  }
  if (panel) {
    section = document.createElement('section'); section.id = 'moveReviewPanel';
    const head = document.createElement('div'); head.className = 'mr-head';
    const heading = document.createElement('h3'); heading.textContent = '逐步棋評分';
    summary = document.createElement('span'); summary.className = 'mr-meta'; summary.textContent = '尚未分析';
    head.append(heading, summary);
    filter = document.createElement('select'); filter.setAttribute('aria-label', '篩選棋步評級');
    filter.innerHTML = '<option value="all">全部棋步</option><option value="brilliant">Brilliant</option><option value="great">Great Move</option><option value="best">Best</option><option value="excellent">Excellent</option><option value="good">Good</option><option value="book">Book</option><option value="errors">錯誤與錯失（Inaccuracy／Mistake／Blunder／Miss）</option><option value="white">只看白方</option><option value="black">只看黑方</option>';
    list = document.createElement('div'); list.className = 'mr-list';
    detail = document.createElement('div'); detail.className = 'mr-detail hidden';
    section.append(head, filter, list, detail); panel.append(section);
    filter.addEventListener('change', render);
  }
  if (typeof window.renderReviewStats === 'function') {
    const originalStats = window.renderReviewStats;
    window.renderReviewStats = (...args) => { const result = originalStats(...args); render(); return result; };
  }
  if (typeof window.loadPgnGame === 'function') {
    const originalLoad = window.loadPgnGame;
    window.loadPgnGame = (...args) => {
      selectedPly = 0; returnPly = null; state.positionEvals = []; state.moveReview = [];
      const result = originalLoad(...args); render(); return result;
    };
  }
  if (typeof window.goToPly === 'function') {
    originalGoToPly = window.goToPly;
    window.goToPly = ply => {
      const result = originalGoToPly(ply);
      if (!selectingReviewMove) returnPly = null;
      if (ply > 0 && state.moveReview?.[ply]) showDetails(ply);
      else { selectedPly = 0; if (detail) detail.classList.add('hidden'); updateSelection(); }
      return result;
    };
  }
  window.ApexMoveReview = { classifyAll, gradeFromLoss, expectedFromWdl, expectedTerminal, selfTest, render, metadata: META };
  render();
})();
