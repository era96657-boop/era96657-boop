// 使用說明視窗
(() => {
  const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const sections = [
    ['開始分析', ['按「匯入 PGN」貼上棋譜，或在同一視窗貼上 FEN 局面。', '上方可輸入 Chess.com 帳號讀取對局。', '「回顧」分頁看精準度與關鍵錯誤，點錯誤可跳到該步。']],
    ['看棋步', ['用棋盤下方按鈕或鍵盤左右鍵切換。', '電腦上右鍵點一下畫圓圈、拖曳畫箭頭，左鍵清除。']],
    ['棋庫', ['按「儲存目前棋局」保存，沒儲存的內容重新整理後會消失。', '資料只存在這個瀏覽器，清除網站資料會一起刪掉，請定期「匯出全部」備份。']],
    ['註解與變化線', ['在「走步」分頁下方。新增變化線前，先跳到要替換的那一步之前。', '寫完記得到棋庫儲存。']],
    ['開局庫', ['棋盤下方顯示目前開局，可用中文、英文或 ECO 編號搜尋。']],
    ['引擎設定', [
      '分析強度：快速、標準、深入，越深入越花時間和電力。',
      '分析引擎：Stockfish 19 Lite 適合日常使用；Stockfish 19 Full 需下載約 99 MB（建議 Wi-Fi），切換後需重新整理生效；亦可切換至 Apex Engine。',
      'AI 對弈：獨立使用 Stockfish 19 Lite（異常時自動退回 Apex Engine），切換分析引擎不會改變 AI 對弈引擎。'
    ]]
  ];
  const dlg = el('dialog', { id: 'helpDialog' });
  dlg.append(el('h2', { textContent: '使用說明' }));
  for (const [title, items] of sections) {
    const list = el('ul');
    list.append(...items.map(textContent => el('li', { textContent })));
    dlg.append(el('h3', { textContent: title }), list);
  }
  dlg.append(el('button', { type: 'button', textContent: '關閉', className: 'btn-minimal px-3 py-1.5 rounded-md text-xs', onclick: () => dlg.close() }));
  const open = el('button', { type: 'button', id: 'btnHelp', textContent: '使用說明', className: 'btn-minimal px-3 py-1.5 rounded-md text-xs', onclick: () => { dlg.showModal(); dlg.scrollTop = 0; } });
  document.body.append(dlg);
  document.querySelector('main > section > div[class*="lg:col-span-7"]').append(open);
})();
