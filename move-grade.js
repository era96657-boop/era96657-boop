/* Apex move-grade standard. Uses the existing board, move list and review statistics. */
(() => {
  'use strict';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const EPSILON = 1e-8;

  function expectedScore(wdl, fen, mover) {
    if (!wdl) return null;
    const win = Number(wdl.win), draw = Number(wdl.draw), loss = Number(wdl.loss);
    const total = win + draw + loss;
    if (!Number.isFinite(total) || total <= 0) return null;
    const stm = (win + draw * 0.5) / total;
    return String(fen || '').split(/\s+/)[1] === mover ? stm : 1 - stm;
  }

  function expectedCp(cp, cpToWinPct, mover) {
    if (!Number.isFinite(Number(cp))) return null;
    const white = Math.max(0, Math.min(100, cpToWinPct(Number(cp)))) / 100;
    return mover === 'w' ? white : 1 - white;
  }

  function fromPosition(position, fen, mover, cpToWinPct) {
    if (!position) return null;
    return expectedScore(position.wdl || position.lines?.[0]?.wdl, fen, mover)
      ?? expectedCp(position.cp, cpToWinPct, mover);
  }

  function fromLine(line, fen, mover, cpToWinPct) {
    if (!line) return null;
    return expectedScore(line.wdl, fen, mover)
      ?? expectedCp(line.cp, cpToWinPct, mover);
  }

  function terminalScore(fen, mover) {
    try {
      const board = new Chess(fen);
      if (!board.game_over()) return null;
      if (board.in_checkmate()) return board.turn() === mover ? 0 : 1;
      return 0.5;
    } catch (_) { return null; }
  }

  function gradeFromLoss(loss) {
    if (loss <= EPSILON) return 'best';
    if (loss < 2) return 'excellent';
    if (loss < 5) return 'good';
    if (loss < 10) return 'inaccuracy';
    if (loss <= 20) return 'mistake';
    return 'blunder';
  }

  function sanKey(san) {
    return String(san || '').replace(/(?:e\.p\.?)$/i, '').replace(/[+#?!]+$/g, '')
      .replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
  }

  let bookPromise;
  function loadBookPrefixes() {
    if (!bookPromise) {
      bookPromise = fetch(new URL('openings.json', document.baseURI).href, { cache: 'force-cache' })
        .then(r => { if (!r.ok) throw new Error('openings.json HTTP ' + r.status); return r.json(); })
        .then(rows => {
          const prefixes = new Set();
          for (const row of rows) {
            let seq = '';
            for (const san of String(row?.[2] || '').split(/\s+/).filter(Boolean).map(sanKey)) {
              seq = seq ? seq + ' ' + san : san;
              prefixes.add(seq);
            }
          }
          return prefixes;
        })
        .catch(error => {
          console.warn('[Apex] 開局庫無法載入，Book 評級暫停：', error);
          return new Set();
        });
    }
    return bookPromise;
  }

  function uciMove(fen, uci) {
    if (!uci || uci.length < 4) return null;
    try {
      return new Chess(fen).move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || 'q'
      });
    } catch (_) { return null; }
  }

  function classifyBrilliant(move, fenBefore, fenAfter, after, loss, actualExpected, forced) {
    if (forced || move.captured || move.promotion || loss >= 2 || actualExpected === null || actualExpected < 0.45) return false;
    try {
      const offered = new Chess(fenBefore).get(move.from);
      if (!offered || offered.type === 'p' || offered.type === 'k') return false;
      const legalReplies = new Chess(fenAfter).moves({ verbose: true });
      const canTake = legalReplies.some(reply => reply.to === move.to && reply.captured === offered.type);
      if (!canTake) return false;
      const bestReply = after.bestUci || after.lines?.[0]?.pv?.[0] || '';
      const best = uciMove(fenAfter, bestReply);
      return !(best && best.captured && best.to === move.to);
    } catch (_) { return false; }
  }

  async function classifyAll({ history, fens, positions, cpToWinPct }) {
    const classes = new Array(fens.length).fill(null);
    const losses = new Array(fens.length).fill(0);
    const forcedFlags = new Array(fens.length).fill(false);
    const isStandardStart = fens[0] === START_FEN;
    const book = isStandardStart ? await loadBookPrefixes() : new Set();
    const prefix = [];

    for (let ply = 1; ply < fens.length; ply++) {
      const move = history[ply - 1], before = positions[ply - 1], after = positions[ply];
      if (!move || !before || !after) continue;
      prefix.push(sanKey(move.san));
      const mover = move.color;
      const played = move.from + move.to + (move.promotion || '');
      const lines = Array.isArray(before.lines) ? before.lines.filter(Boolean) : [];
      const bestLine = lines[0] || null;
      const secondLine = lines.find(line => line !== bestLine && line.pv?.[0] !== bestLine?.pv?.[0]) || null;
      const bestUci = before.bestUci || bestLine?.pv?.[0] || '';
      const bestScore = fromLine(bestLine, fens[ply - 1], mover, cpToWinPct)
        ?? fromPosition(before, fens[ply - 1], mover, cpToWinPct);
      const terminal = terminalScore(fens[ply], mover);
      const actualScore = terminal ?? fromPosition(after, fens[ply], mover, cpToWinPct);
      const secondScore = fromLine(secondLine, fens[ply - 1], mover, cpToWinPct);
      const legalCount = new Chess(fens[ply - 1]).moves().length;
      const forced = legalCount <= 1;
      let loss = bestScore !== null && actualScore !== null
        ? Math.max(0, (bestScore - actualScore) * 100) : 0;
      if (played === bestUci || forced) loss = 0;
      if (loss < EPSILON) loss = 0;

      const secondGap = bestScore === null || secondScore === null
        ? null : Math.max(0, (bestScore - secondScore) * 100);

      // Miss: missed a short forced mate or a best move that wins major material.
      let miss = false;
      const mate = bestLine?.mate ?? before.mate;
      const mateForMover = Number.isFinite(mate) && Math.sign(mate) === (mover === 'w' ? 1 : -1);
      if (played !== bestUci && mateForMover && Math.abs(mate) <= 2 && loss >= 2) {
        miss = true;
      } else if (played !== bestUci && bestUci && loss >= 5) {
        const bestMove = uciMove(fens[ply - 1], bestUci);
        if (bestMove && ['q', 'r'].includes(bestMove.captured)) miss = true;
        else if (bestMove && ['n', 'b'].includes(bestMove.captured) && loss >= 10) miss = true;
      }

      const brilliant = !miss && classifyBrilliant(
        move, fens[ply - 1], fens[ply], after, loss, actualScore, forced
      );
      const great = !miss && !brilliant && !forced && loss === 0
        && bestScore !== null && bestScore >= 0.5
        && secondGap !== null && secondGap >= 10;
      const isBook = isStandardStart && book.has(prefix.join(' ')) && loss < 5;

      let grade = gradeFromLoss(loss);
      if (miss) grade = 'miss';
      else if (brilliant) grade = 'brilliant';
      else if (great) grade = 'great';
      else if (isBook && ['best', 'excellent', 'good'].includes(grade)) grade = 'book';

      classes[ply] = grade;
      losses[ply] = Number(loss.toFixed(4));
      forcedFlags[ply] = forced;
    }

    return { classes, losses, forced: forcedFlags };
  }

  function selfTest() {
    const values = [
      [0, 'best'], [0.001, 'excellent'], [1.99, 'excellent'],
      [2, 'good'], [4.99, 'good'], [5, 'inaccuracy'],
      [9.99, 'inaccuracy'], [10, 'mistake'], [20, 'mistake'],
      [20.001, 'blunder']
    ];
    const results = values.map(([loss, expected]) => ({
      loss, expected, actual: gradeFromLoss(loss), passed: gradeFromLoss(loss) === expected
    }));
    const white = expectedScore({ win: 500, draw: 500, loss: 0 }, START_FEN, 'w');
    const black = expectedScore({ win: 500, draw: 500, loss: 0 }, START_FEN.replace(' w ', ' b '), 'b');
    results.push({ test: 'WDL expectation', expected: 0.75, actual: white, passed: white === 0.75 });
    results.push({ test: 'black WDL perspective', expected: 0.75, actual: black, passed: black === 0.75 });
    return results;
  }

  window.ApexMoveGrade = { classifyAll, gradeFromLoss, expectedScore, selfTest };
})();
