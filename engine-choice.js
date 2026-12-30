// 分析引擎版本：Lite（預設）或完整版。engine.js 不變，只決定載入哪個檔案
window.apexFullEngine = () => { try { return localStorage.getItem('apexEngine') === 'full'; } catch { return false; } };
window.apexEngineUrl = () => `engine/stockfish-19-${apexFullEngine() ? '' : 'lite-'}single.js`;

document.addEventListener('DOMContentLoaded', () => {
  const row = Object.assign(document.createElement('label'), { id: 'engineRow', textContent: '引擎 ' });
  const select = document.createElement('select');
  select.id = 'engineChoice';
  select.append(new Option('Lite（快、約 2 MB）', 'lite'), new Option('完整版（較強、約 99 MB）', 'full'));
  select.value = apexFullEngine() ? 'full' : 'lite';
  const status = document.createElement('span');
  select.onchange = async () => {
    const full = select.value === 'full';
    if (full && !confirm('完整版需下載約 99 MB，建議使用 Wi-Fi。要繼續嗎？')) { select.value = 'lite'; return; }
    select.disabled = true;
    try {
      // 先下載進瀏覽器快取，避免引擎啟動時逾時
      if (full) {
        const res = await fetch('engine/stockfish-19-single.wasm');
        if (!res.ok) throw new Error('找不到完整版引擎檔案');
        const reader = res.body.getReader();
        for (let got = 0, part; !(part = await reader.read()).done;) {
          got += part.value.length;
          status.textContent = `下載中 ${Math.round(got / 1048576)} MB`;
        }
      }
      localStorage.setItem('apexEngine', select.value);
      if (confirm('需要重新整理頁面，未儲存的棋局會消失。現在重新整理？')) location.reload();
      else status.textContent = '下次開啟網頁時生效';
    } catch (e) {
      status.textContent = '切換失敗：' + e.message;
      select.value = apexFullEngine() ? 'full' : 'lite';
    }
    select.disabled = false;
  };
  row.append(select, status);
  document.querySelector('main > section > div[class*="lg:col-span-7"]').append(row);
});
