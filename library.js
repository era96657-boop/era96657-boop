// Apex v10：本機棋庫（IndexedDB）
(() => {
  const $ = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
  let dbp;
  const open = () => dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('apex-library', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); };
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => {
      const t = db.transaction('games', mode), req = fn(t.objectStore('games'));
      t.oncomplete = () => ok(req?.result); t.onabort = t.onerror = () => no(t.error);
    });
  };
  const record = c => {
    const h = c.header();
    return { white: h.White || 'White', black: h.Black || 'Black', date: h.Date || '', result: h.Result || '*', pgn: c.pgn(), fen: c.fen(), saved: Date.now() };
  };
  let accuracy = null;
  const stats = window.renderReviewStats, load = window.loadPgnGame;
  window.renderReviewStats = (w, b) => { accuracy = [w, b]; stats(w, b); };
  window.loadPgnGame = (...args) => { accuracy = null; return load(...args); };
  const analysis = () => {
    if (!accuracy || state.isAnalyzingGame || state.moveClasses.length !== state.history.length + 1) return null;
    const rev = typeof window.apexGetReviewEngine === 'function' ? window.apexGetReviewEngine() : null;
    return {
      v: 2,
      evals: [...state.evals],
      bestMoves: [...state.bestMoves],
      moveClasses: [...state.moveClasses],
      positionEvals: (state.positionEvals || []).map(x => x ? { ...x } : null),
      moveReview: (state.moveReview || []).map(x => x ? { ...x } : null),
      accuracy,
      engineVariant: rev?.variant || null,
      depth: rev?.depth || null
    };
  };
  const opening = g => {
    if (g.opening) return g.opening;
    const c = new Chess();
    if (!c.load_pgn(window.apexClean?.(g.pgn) ?? g.pgn) || c.header().FEN) return '';
    const found = window.apexOpening?.(c.history());
    return found ? `${found[0]} ${found[1]}` : '';
  };
  const open_ = g => {
    dlg.close();
    const a = g.analysis;
    loadPgnGame(g.pgn, !a);
    if (!a || a.v !== 2 || a.evals.length !== state.fens.length || !Array.isArray(a.positionEvals) || a.positionEvals.length !== state.fens.length || !Array.isArray(a.moveReview) || a.moveReview.length !== state.fens.length) { if (a) runFullGameAnalysis(); return; }
    Object.assign(state, { evals: [...a.evals], bestMoves: [...a.bestMoves], moveClasses: [...a.moveClasses], positionEvals: [...a.positionEvals], moveReview: [...a.moveReview] });
    if (typeof window.apexSetReviewEngine === 'function') {
      window.apexSetReviewEngine(a.engineVariant || null, a.depth || null);
    }
    renderReviewStats(...a.accuracy); renderMoveList(); drawEvalChart(); goToPly(state.history.length);
  };
  const currentGame = () => {
    const c = new Chess();
    if (state.fens[0] && state.fens[0] !== c.fen()) c.load(state.fens[0]);
    c.header('White', state.whiteName || 'White', 'Black', state.blackName || 'Black', 'Result', state.gameResult || '*');
    state.history.forEach(m => c.move(m));
    const g = record(c);
    return { ...g, pgn: window.apexPgn?.(g.pgn) ?? g.pgn, opening: opening(g), analysis: analysis() };
  };

  const key = pgn => {
    const c = new Chess(); c.load_pgn(window.apexClean?.(pgn) ?? pgn);
    const h = c.header();
    return JSON.stringify([h.White, h.Black, h.Date, h.FEN, c.history()]);
  };
  // 只新增棋庫裡沒有的棋局，回傳新增數量
  const addNew = async games => {
    const seen = new Set((await run('readonly', s => s.getAll())).map(g => key(g.pgn)));
    const fresh = games.filter(g => { const k = key(g.pgn); return !seen.has(k) && seen.add(k); });
    await run('readwrite', s => { fresh.forEach(g => s.add(g)); });
    return fresh.length;
  };
  const download = (text, filename) => {
    const a = $('a', { href: URL.createObjectURL(new Blob([text])), download: filename });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const title = g => g.name || `${g.white} vs ${g.black}`;

  const search = $('input', { type: 'search', placeholder: '搜尋棋手、日期、結果' });
  const sort = $('select', {}, $('option', { value: 'saved', textContent: '最近儲存' }), $('option', { value: 'date', textContent: '對局日期' }), $('option', { value: 'white', textContent: '白方姓名' }));
  const list = $('div'), status = $('p');
  const file = $('input', { type: 'file', accept: '.pgn', hidden: true });
  const btn = (text, fn) => $('button', { type: 'button', textContent: text, onclick: async () => {
    try { await fn(); } catch (e) { status.textContent = '操作失敗：' + (e?.message || e); }
  } });

  async function refresh() {
    const q = search.value.toLowerCase(), k = sort.value;
    const games = (await run('readonly', s => s.getAll()))
      .filter(g => `${title(g)} ${opening(g)} ${apexZh(opening(g))} ${g.white} ${g.black} ${g.date} ${g.result}`.toLowerCase().includes(q))
      .sort((a, b) => k === 'white' ? a.white.localeCompare(b.white) : k === 'date' ? b.date.localeCompare(a.date) : b.saved - a.saved);
    list.replaceChildren(...games.slice(0, 50).map(g => $('div', { className: 'row' },
      $('span', { textContent: `${title(g)}　${apexZh(opening(g))}　${g.result}　${g.date}　儲存於 ${new Date(g.saved).toLocaleDateString('zh-TW')}` }),
      btn('改名', async () => {
        const name = prompt('棋局名稱', title(g));
        if (name?.trim()) { await run('readwrite', s => s.put({ ...g, name: name.trim() })); await refresh(); }
      }),
      btn(g.analysis ? '載入（含分析）' : '載入並分析', () => open_(g)),
      btn('刪除', async () => { if (confirm('確定刪除這盤棋？')) { await run('readwrite', s => s.delete(g.id)); await refresh(); } }))));
    if (!games.length) list.textContent = '沒有符合的棋局';
    if (games.length > 50) list.append($('p', { textContent: `共 ${games.length} 盤，只顯示前 50 盤，請用搜尋縮小範圍` }));
  }

  file.onchange = async () => {
    try {
      const text = (await file.files[0].text()).replace(/\r/g, '');
      // 多棋局：在「著法之後的空行 + 標頭」處分割
      const parts = text.split(/\n\s*\n(?=\[\w+ ")/).reduce((out, p) => {
        const last = out[out.length - 1];
        if (last && /^\s*(\[.*\]\s*)+$/.test(last)) out[out.length - 1] += '\n\n' + p; else out.push(p);
        return out;
      }, []);
      const good = [];
      for (const p of parts) { const c = new Chess(); if (p.trim() && c.load_pgn(window.apexClean?.(p) ?? p.trim())) good.push({ ...record(c), pgn: p.trim() }); }
      const added = await addNew(good);
      await refresh();
      status.textContent = `已匯入 ${added} 盤，重複 ${good.length - added} 盤，無法解析 ${parts.filter(p => p.trim()).length - good.length} 盤`;
    } catch (e) { status.textContent = '匯入失敗：' + e.message; }
    file.value = '';
  };

  const dlg = $('dialog', { id: 'libraryDialog' },
    $('h2', { textContent: '棋庫' }),
    $('div', { className: 'row' },
      btn('儲存目前棋局', async () => {
                const game = currentGame(), added = await addNew([game]);
        if (!added) {
          const same = (await run('readonly', s => s.getAll())).find(g => key(g.pgn) === key(game.pgn));
          await run('readwrite', s => s.put({ ...same, pgn: game.pgn, analysis: game.analysis ?? same.analysis }));
        }
        await refresh(); status.textContent = added ? '已儲存' : '已更新棋庫裡的這盤棋';
      }),
      btn('匯入 PGN 檔', () => file.click()),
      btn('匯出全部', async () => {
        const all = await run('readonly', s => s.getAll());
        download(all.map(g => g.pgn).join('\n\n'), 'apex-library.pgn');
      }),
      btn('匯出目前棋局', () => download(currentGame().pgn, 'apex-game.pgn')),
      btn('複製目前 FEN', async () => { await navigator.clipboard.writeText(state.fens[state.currentPly]); status.textContent = '已複製 FEN'; }),
      btn('關閉', () => dlg.close())),
    $('div', { className: 'row' }, search, sort), status, list, file);
  search.oninput = sort.onchange = () => refresh().catch(e => status.textContent = e.message);

  const css = $('style', { textContent: `#libraryDialog{width:min(640px,94vw);max-height:85vh;background:#1F2937;color:#f3f4f6;border:1px solid #374151;border-radius:12px;padding:16px}
#libraryDialog::backdrop{background:#000a}#libraryDialog h2{font-weight:700;color:#F5C76B}
#libraryDialog .row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0;align-items:center}#libraryDialog span{flex:1 1 200px}
#libraryDialog button,#libraryDialog input,#libraryDialog select{background:#111827;color:inherit;border:1px solid #4b5563;border-radius:8px;padding:6px 10px;font-size:13px}` });
  document.head.append(css); document.body.append(dlg);
  const trigger = $('button', { type: 'button', textContent: '棋庫', className: 'btn-minimal px-3 py-1.5 rounded-md text-xs font-semibold',
    onclick: () => { status.textContent = ''; dlg.showModal(); refresh().catch(e => status.textContent = '無法開啟棋庫：' + e.message); } });
  document.getElementById('btnOpenPgnModal').before(trigger);
})();
