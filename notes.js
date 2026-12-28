// Apex v10：PGN 註解與變化線。主線仍由原本的 state 管理，這裡只保存附加資料
(() => {
  const el = (tag, text = '', props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
  const blank = () => ({ head: '', sig: '', comments: {}, marks: {}, vars: [] });
  let notes = blank();

  function parse(pgn) {
    const head = pgn.match(/^\s*(?:\[\w+\s+"(?:[^"\\]|\\.)*"\]\s*)*/)[0];
    const out = { ...blank(), head: head.trim() }, moves = [];
    let depth = 0, variation = [];
    for (let t of pgn.slice(head.length).match(/\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|[^\s(){};$]+/g) || []) {
      if (t[0] === ';') t = `{${t.slice(1).trim()}}`;
      if (t === '(' && depth++ === 0) { variation = []; continue; }
      if (t === ')' && --depth === 0) { out.vars.push({ ply: Math.max(0, moves.length - 1), text: variation.join(' ') }); continue; }
      if (depth) { variation.push(t); continue; }
      t = t.replace(/^\d+\.+/, '');
      if (!t || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue;
      const p = moves.length;
      if (t[0] === '{') out.comments[p] = [out.comments[p], t.slice(1, -1).trim()].filter(Boolean).join(' ');
      else if (t[0] === '$') out.marks[p] = (out.marks[p] || '') + ' ' + t;
      else {
        const mark = t.match(/[!?]+$/)?.[0] || '';
        moves.push(t.slice(0, t.length - mark.length));
        if (mark) out.marks[moves.length] = mark;
      }
    }
    out.clean = `${out.head}\n\n${moves.join(' ')} ${out.head.match(/\[Result "([^"]*)"/)?.[1] || '*'}`.trim();
    return out;
  }
  window.apexClean = pgn => parse(pgn).clean;

  const signature = () => [state.fens[0], ...state.history.map(m => m.san)].join(' ');
  // 換了棋局（例如開始新對局）就丟掉舊註解
  const sync = () => { if (!signature().startsWith(notes.sig)) notes = blank(); };

  window.apexPgn = fallback => {
    sync();
    const c = parse(fallback);
    const [, turn, , , , number] = state.fens[0].split(' ');
    const offset = turn === 'b' ? 1 : 0, out = [];
    if (notes.comments[0]) out.push(`{${notes.comments[0]}}`);
    state.history.forEach((m, i) => {
      const n = Number(number) + ((i + offset) >> 1);
      out.push(`${n}${(i + offset) % 2 ? '...' : '.'} ${m.san}${notes.marks[i + 1] || ''}`);
      if (notes.comments[i + 1]) out.push(`{${notes.comments[i + 1]}}`);
      notes.vars.filter(v => v.ply === i).forEach(v => out.push(`(${v.text})`));
    });
    return `${notes.head || c.head}\n\n${out.join(' ')} ${state.gameResult || '*'}`;
  };

  const box = el('section', '', { id: 'notesBox' });
  const comment = el('textarea', '', { placeholder: '這一步的註解', rows: 2 });
  const line = el('input', '', { placeholder: '替代走法，例如：Nc3 Nf6' });
  const list = el('div'), mini = el('div', '', { id: 'miniBoard' }), title = el('p');
  comment.oninput = () => {
    sync(); notes.sig ||= signature();
    const text = comment.value.replace(/[{}]/g, '').trim();
    if (text) notes.comments[state.currentPly] = text; else delete notes.comments[state.currentPly];
  };

  // 變化線第一層的走法（略過註解與更深的分支）
  const mainOf = text => {
    let depth = 0;
    return (text.match(/\{[^}]*\}|\(|\)|[^\s(){}]+/g) || []).filter(t => {
      if (t === '(') depth++; else if (t === ')') depth--; else return !depth && t[0] !== '{' && t[0] !== '$';
      return false;
    }).map(t => t.replace(/^\d+\.+/, '').replace(/[!?]+$/, '')).filter(Boolean);
  };
  function show(fen) {
    const glyph = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
    const cells = fen.split(' ')[0].replace(/\//g, '').replace(/\d/g, d => '.'.repeat(d)).split('');
    if (state.flipped) cells.reverse();
    mini.replaceChildren(...cells.map((ch, i) => el('i', glyph[ch.toLowerCase()] || '', {
      className: `${((i >> 3) + i) % 2 ? 'd' : ''} ${ch === ch.toUpperCase() ? 'w' : 'b'}` })));
  }
  const add = el('button', '加入變化線', { type: 'button', onclick: () => {
    sync();
    const ply = state.currentPly;
    if (ply >= state.history.length) return showToast('請先回到要替換的那一步之前');
    const c = new Chess(state.fens[ply]), moves = line.value.trim().split(/\s+/);
    const played = [];
    for (const m of moves) {
      const done = c.move(m.replace(/^\d+\.+/, ''), { sloppy: true });
      if (!done) return showToast('不合法的走法：' + m);
      played.push(done.san);
    }
    notes.sig ||= signature();
    const [, turn, , , , n] = state.fens[ply].split(' ');
    notes.vars.push({ ply, text: `${n}${turn === 'w' ? '.' : '...'} ${played.join(' ')}` });
    line.value = ''; draw();
  } });

  function draw() {
    sync();
    const ply = state.currentPly;
    comment.value = notes.comments[ply] || '';
    mini.replaceChildren(); title.textContent = '';
    const here = notes.vars.filter(v => v.ply === ply);
    list.replaceChildren(...here.map(v => {
      const row = el('div', '', { className: 'var' }), c = new Chess(state.fens[ply]);
      for (const san of mainOf(v.text)) {
        const done = c.move(san, { sloppy: true });
        if (!done) break;
        const fen = c.fen();
        row.append(el('button', done.san, { type: 'button', onclick: () => { title.textContent = `變化線：${done.san}`; show(fen); } }));
      }
      row.append(el('button', '刪除', { type: 'button', onclick: () => {
        if (confirm('刪除這條變化線？')) { notes.vars.splice(notes.vars.indexOf(v), 1); draw(); }
      } }));
      return row;
    }));
    if (here.length) list.append(el('button', '回到主線', { type: 'button', onclick: draw }));
  }
  box.append(el('h3', '註解與變化線'), comment, line, add, list, title, mini);
  document.getElementById('moveListContainer').after(box);

  const moveList = window.renderMoveList, load = window.loadPgnGame;
  window.renderMoveList = () => { moveList(); draw(); };
  window.loadPgnGame = (pgn, ...rest) => {
    const next = parse(pgn), c = new Chess();
    if (!c.load_pgn(next.clean)) return load(pgn, ...rest);
    const previous = notes;
    notes = next; notes.sig = [c.header().FEN || new Chess().fen(), ...c.history()].join(' ');
    try { load(next.clean, ...rest); } catch (e) { notes = previous; throw e; }
    draw();
  };
})();
