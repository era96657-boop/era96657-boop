// 統一引擎版本與狀態管理（Lite / Full / Apex Engine）
// 嚴格區分：使用者已選擇版本（localStorage）、目前實際執行版本（完成 UCI readyok 或 Apex 就緒）、
// Game Review 報告來源引擎、以及獨立的 AI 對弈引擎。
(() => {
  const STORAGE_KEY = 'apexEngine';
  const DISPLAY_NAMES = Object.freeze({
    lite: 'Stockfish 19 Lite',
    full: 'Stockfish 19 Full',
    apex: 'Apex Engine'
  });

  const RELATIVE_SCRIPTS = Object.freeze({
    lite: 'engine/stockfish-19-lite-single.js',
    full: 'engine/stockfish-19-single.js'
  });

  const RELATIVE_WASMS = Object.freeze({
    lite: 'engine/stockfish-19-lite-single.wasm',
    full: 'engine/stockfish-19-single.wasm'
  });

  function resolveAssetUrl(relPath) {
    try {
      return new URL(relPath, document.baseURI || window.location.href).href;
    } catch {
      return relPath;
    }
  }

  function normalizeSfVariant(v) {
    return v === 'full' ? 'full' : 'lite';
  }

  function normalizeAnyVariant(v) {
    if (v === 'full' || v === 'lite' || v === 'apex') return v;
    return null;
  }

  function readSelectedFromStorage() {
    try {
      return normalizeSfVariant(localStorage.getItem(STORAGE_KEY));
    } catch {
      return 'lite';
    }
  }

  function writeSelectedToStorage(variant) {
    const clean = normalizeSfVariant(variant);
    try {
      localStorage.setItem(STORAGE_KEY, clean);
      return true;
    } catch {
      return false;
    }
  }

  const initialSelected = readSelectedFromStorage();

  // Full WASM is ~99 MB. Cache it once on this origin so later launches can reuse it.
  const fullAssetCacheReady = (() => {
    if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return Promise.resolve(false);
    try {
      const swUrl = resolveAssetUrl('sw.js');
      const scope = new URL('./', document.baseURI || location.href).pathname;
      return navigator.serviceWorker.register(swUrl, { scope, updateViaCache: 'none' })
        .then(async registration => {
          await navigator.serviceWorker.ready;
          if (!navigator.serviceWorker.controller) {
            await Promise.race([
              new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })),
              new Promise(resolve => setTimeout(resolve, 1800))
            ]);
          }
          try { await navigator.storage?.persist?.(); } catch {}
          return !!navigator.serviceWorker.controller || !!registration.active;
        })
        .catch(error => { console.warn('[Apex] Full engine cache unavailable:', error); return false; });
    } catch (error) {
      console.warn('[Apex] Full engine cache unavailable:', error);
      return Promise.resolve(false);
    }
  })();
  window.apexFullAssetCacheReady = () => fullAssetCacheReady;

  const engineState = {
    selected: initialSelected,          // localStorage 中保存的版本（下次啟動版本）
    startupTarget: initialSelected,     // 本次頁面啟動時嘗試載入的 Stockfish 版本
    active: null,                       // 實際執行中的分析引擎：'lite' | 'full' | 'apex' | null
    activeStockfish: null,              // 本次已通過 UCI readyok 的 Stockfish 版本：'lite' | 'full' | null
    status: 'initializing',             // 'initializing' | 'ready' | 'fallback' | 'error'
    statusText: `正在初始化 ${DISPLAY_NAMES[initialSelected]}...`,
    lastError: '',
    downloadText: '',
    switching: false,
    // Game Review 獨立來源記錄
    reviewEngine: null,                 // 最近一次 Game Review 實際使用的引擎
    reviewDepth: null,
    // AI 對弈獨立引擎狀態（預設固定獨立使用 Stockfish 19 Lite）
    aiEngine: 'lite',                   // 'lite' | 'apex'
    aiStatus: '獨立使用 Stockfish 19 Lite（不受分析引擎切換影響）'
  };

  const listeners = new Set();
  const actions = {
    retrySelectedStockfish: null
  };

  function isPendingRestart() {
    if (engineState.activeStockfish && engineState.activeStockfish !== engineState.selected) {
      return true;
    }
    if (!engineState.activeStockfish && engineState.startupTarget !== engineState.selected) {
      return true;
    }
    return false;
  }

  function getSnapshot() {
    return {
      ...engineState,
      pendingRestart: isPendingRestart(),
      activeName: engineState.active ? DISPLAY_NAMES[engineState.active] : '初始化中',
      selectedName: DISPLAY_NAMES[engineState.selected],
      reviewEngineName: engineState.reviewEngine ? DISPLAY_NAMES[engineState.reviewEngine] : null,
      aiEngineName: DISPLAY_NAMES[engineState.aiEngine] || DISPLAY_NAMES.lite
    };
  }

  function notify() {
    const snap = getSnapshot();
    listeners.forEach(fn => {
      try { fn(snap); } catch (err) { console.error('[engine-choice listener]', err); }
    });
  }

  // ===== 統一公開介面 =====

  // 取得 localStorage 中使用者已選擇的版本（'lite' | 'full'）
  window.apexGetSelectedEngine = () => {
    const stored = readSelectedFromStorage();
    engineState.selected = stored;
    return stored;
  };

  // 取得目前實際執行中的分析引擎（'lite' | 'full' | 'apex' | null）
  window.apexGetActiveEngine = () => engineState.active;

  // 取得實際執行中的引擎代號（傳入 variant 時做正規化）
  window.apexEngineVariant = (variant) => {
    if (variant !== undefined) return normalizeAnyVariant(variant);
    return engineState.active;
  };

  // 只有實際執行中的引擎是 Stockfish 19 Full 才回傳 true（不可只靠 localStorage）
  window.apexFullEngine = () => engineState.active === 'full';

  // 統一 UI 顯示名稱
  window.apexEngineName = (variant) => {
    if (variant !== undefined) {
      const norm = normalizeAnyVariant(variant);
      return norm ? DISPLAY_NAMES[norm] : '未知引擎';
    }
    return engineState.active ? DISPLAY_NAMES[engineState.active] : '尚未就緒';
  };

  // 解析 GitHub Pages 子路徑安全的 Worker 腳本 URL
  // 未指定 variant 時：優先使用本次實際成功啟動的 Stockfish 版本，避免未重整前或退回 Lite 後誤載 Full
  window.apexEngineUrl = (variant) => {
    const target = variant !== undefined
      ? normalizeSfVariant(variant)
      : (engineState.activeStockfish || engineState.startupTarget || window.apexGetSelectedEngine());
    return resolveAssetUrl(RELATIVE_SCRIPTS[target]);
  };

  // 解析 WASM 檔案完整 URL（供下載預快取與錯誤顯示）
  window.apexEngineWasmUrl = (variant) => {
    const target = variant !== undefined
      ? normalizeSfVariant(variant)
      : window.apexGetSelectedEngine();
    return resolveAssetUrl(RELATIVE_WASMS[target]);
  };

  window.apexGetEngineState = getSnapshot;

  window.apexSetEngineState = (patch = {}) => {
    Object.assign(engineState, patch);
    notify();
  };

  window.apexOnEngineChange = (fn) => {
    if (typeof fn === 'function') {
      listeners.add(fn);
      fn(getSnapshot());
    }
    return () => listeners.delete(fn);
  };

  window.apexGetReviewEngine = () => ({
    variant: engineState.reviewEngine,
    name: engineState.reviewEngine ? DISPLAY_NAMES[engineState.reviewEngine] : null,
    depth: engineState.reviewDepth
  });

  window.apexSetReviewEngine = (variant, depth = null) => {
    engineState.reviewEngine = normalizeAnyVariant(variant);
    engineState.reviewDepth = depth;
    notify();
  };

  window.apexGetAiEngine = () => ({
    variant: engineState.aiEngine,
    name: DISPLAY_NAMES[engineState.aiEngine] || DISPLAY_NAMES.lite,
    status: engineState.aiStatus
  });

  window.apexSetAiEngine = (variant, statusText) => {
    const norm = normalizeAnyVariant(variant) || 'lite';
    engineState.aiEngine = norm;
    if (statusText) engineState.aiStatus = statusText;
    notify();
  };

  window.apexRegisterEngineActions = (map = {}) => {
    Object.assign(actions, map);
    notify();
  };

  // ===== 引擎版本選擇與狀態面板 UI =====
  document.addEventListener('DOMContentLoaded', () => {
    const host = document.querySelector('main > section > div[class*="lg:col-span-7"]');
    if (!host) return;

    const panel = document.createElement('section');
    panel.id = 'engineRow';
    panel.setAttribute('aria-label', '引擎版本與狀態');

    const controls = document.createElement('div');
    controls.className = 'engine-controls';

    const label = document.createElement('label');
    label.htmlFor = 'engineChoice';
    label.textContent = '分析引擎版本';

    const select = document.createElement('select');
    select.id = 'engineChoice';
    select.append(
      new Option(`${DISPLAY_NAMES.lite}（快、約 2 MB）`, 'lite'),
      new Option(`${DISPLAY_NAMES.full}（較強、約 99 MB）`, 'full')
    );
    select.value = window.apexGetSelectedEngine();

    const btnReload = document.createElement('button');
    btnReload.type = 'button';
    btnReload.id = 'btnEngineReload';
    btnReload.className = 'btn-minimal px-2 py-1 rounded text-[11px] hidden';
    btnReload.textContent = '立即重新啟動套用';
    btnReload.onclick = () => window.location.reload();

    const btnRetry = document.createElement('button');
    btnRetry.type = 'button';
    btnRetry.id = 'btnEngineRetry';
    btnRetry.className = 'btn-minimal px-2 py-1 rounded text-[11px] hidden';
    btnRetry.textContent = '重試載入完整版';
    btnRetry.onclick = async () => {
      if (typeof actions.retrySelectedStockfish !== 'function') {
        window.location.reload();
        return;
      }
      btnRetry.disabled = true;
      try {
        await actions.retrySelectedStockfish();
      } finally {
        btnRetry.disabled = false;
      }
    };

    controls.append(label, select, btnReload, btnRetry);

    const meta = document.createElement('div');
    meta.id = 'engineMetaBox';
    meta.className = 'engine-meta';

    const lineActive = document.createElement('div');
    lineActive.id = 'engineActiveLine';

    const lineNext = document.createElement('div');
    lineNext.id = 'engineNextLine';

    const lineStatus = document.createElement('div');
    lineStatus.id = 'engineStatusLine';

    const lineRoles = document.createElement('div');
    lineRoles.id = 'engineRolesLine';
    lineRoles.className = 'engine-roles';

    meta.append(lineActive, lineNext, lineStatus, lineRoles);
    panel.append(controls, meta);
    host.append(panel);

    let switchSeq = 0;
    let activeAbort = null;

    function renderPanel(snap) {
      if (!snap.switching) {
        select.value = snap.selected;
      }
      select.disabled = !!snap.switching;

      const activeLabel = snap.active
        ? DISPLAY_NAMES[snap.active]
        : `初始化中（尚未就緒，目標：${DISPLAY_NAMES[snap.startupTarget]}）`;
      lineActive.textContent = `目前執行引擎：${activeLabel}`;

      if (snap.pendingRestart) {
        lineNext.textContent = `下次啟動引擎：${snap.selectedName}`;
        lineNext.classList.remove('hidden');
      } else if (snap.status === 'fallback' && snap.selected === 'full') {
        lineNext.textContent = `已選擇版本：${snap.selectedName}（本次啟動失敗已自動退回備援）`;
        lineNext.classList.remove('hidden');
      } else {
        lineNext.textContent = '';
        lineNext.classList.add('hidden');
      }

      if (snap.downloadText) {
        lineStatus.textContent = `狀態：${snap.downloadText}`;
      } else if (snap.pendingRestart) {
        const chosenLabel = snap.selected === 'full' ? '完整版' : 'Lite 版';
        lineStatus.textContent = `狀態：${chosenLabel}已選擇，等待重新啟動套用。`;
      } else if (snap.lastError) {
        lineStatus.textContent = `狀態：${snap.lastError}`;
      } else {
        lineStatus.textContent = `狀態：${snap.statusText || '就緒'}`;
      }

      lineStatus.classList.toggle('engine-status-error', Boolean(snap.lastError && !snap.downloadText));
      lineStatus.classList.toggle('engine-status-pending', Boolean(snap.pendingRestart && !snap.downloadText));

      const reviewText = snap.reviewEngineName
        ? `${snap.reviewEngineName}${snap.reviewDepth ? ` (D${snap.reviewDepth})` : ''}`
        : `同分析引擎（${snap.active ? snap.activeName : '等待就緒'}）`;
      lineRoles.textContent = `Game Review：${reviewText} ｜ AI 對弈：${snap.aiEngineName}`;

      btnReload.classList.toggle('hidden', !snap.pendingRestart || snap.switching);
      const showRetry = !snap.switching && snap.selected === 'full' && snap.active !== 'full' && (snap.status === 'fallback' || snap.status === 'error');
      btnRetry.classList.toggle('hidden', !showRetry);
    }

    window.apexOnEngineChange(renderPanel);

    select.onchange = async () => {
      const target = normalizeSfVariant(select.value);
      const prevSelected = window.apexGetSelectedEngine();
      if (target === prevSelected && !engineState.lastError) return;

      // 若正在下載或切換中，中止舊請求，避免併發錯亂
      const seq = ++switchSeq;
      if (activeAbort) {
        try { activeAbort.abort(); } catch {}
      }

      if (target === 'full') {
        const okConfirm = window.confirm(
          `${DISPLAY_NAMES.full} 需下載約 99 MB（WASM + NNUE），建議使用 Wi-Fi。要繼續下載並切換嗎？`
        );
        if (!okConfirm) {
          select.value = prevSelected;
          return;
        }
      }

      const controller = new AbortController();
      activeAbort = controller;
      window.apexSetEngineState({
        switching: true,
        lastError: '',
        downloadText: target === 'full' ? `準備下載 ${DISPLAY_NAMES.full} WASM...` : `正在儲存 ${DISPLAY_NAMES.lite} 設定...`
      });

      try {
        if (target === 'full') {
          const wasmUrl = window.apexEngineWasmUrl('full');
          const res = await fetch(wasmUrl, { signal: controller.signal, credentials: 'same-origin' });
          if (!res.ok) {
            throw new Error(`無法下載 ${DISPLAY_NAMES.full} 檔案（HTTP ${res.status}）`);
          }
          const totalBytes = Number(res.headers.get('content-length')) || 0;
          if (res.body && typeof res.body.getReader === 'function') {
            const reader = res.body.getReader();
            let got = 0;
            while (true) {
              const part = await reader.read();
              if (part.done) break;
              if (seq !== switchSeq) {
                try { await reader.cancel(); } catch {}
                return;
              }
              got += part.value.byteLength;
              const gotMb = (got / 1048576).toFixed(1);
              if (totalBytes > 0) {
                const totalMb = (totalBytes / 1048576).toFixed(1);
                const pct = Math.min(100, Math.round((got / totalBytes) * 100));
                window.apexSetEngineState({
                  downloadText: `正在下載 ${DISPLAY_NAMES.full} WASM：${gotMb} / ${totalMb} MB (${pct}%)`
                });
              } else {
                window.apexSetEngineState({
                  downloadText: `正在下載 ${DISPLAY_NAMES.full} WASM：${gotMb} MB`
                });
              }
            }
          } else {
            await res.arrayBuffer();
          }
        }

        if (seq !== switchSeq) return;

        // 確認下載成功後才寫入 localStorage，不破壞原本可用的引擎
        const saved = writeSelectedToStorage(target);
        if (!saved) {
          throw new Error('瀏覽器無法寫入 localStorage，請檢查隱私設定');
        }

        window.apexSetEngineState({
          selected: target,
          switching: false,
          downloadText: '',
          lastError: ''
        });

        const needsReload = isPendingRestart();
        if (!needsReload) {
          window.apexSetEngineState({
            statusText: `目前執行中：${window.apexEngineName()}`
          });
          return;
        }

        const targetName = DISPLAY_NAMES[target];
        const reloadNow = window.confirm(
          `${targetName} 已準備完成。需要重新整理頁面才會啟動新引擎（未儲存的棋局會消失）。現在重新整理？`
        );
        if (reloadNow) {
          window.location.reload();
        } else {
          window.apexSetEngineState({
            statusText: `${target === 'full' ? '完整版' : 'Lite 版'}已選擇，等待重新啟動套用。`
          });
          if (typeof window.showToast === 'function') {
            window.showToast(`${targetName} 已選擇，將在重新整理後套用（目前仍執行 ${window.apexEngineName()}）`);
          }
        }
      } catch (err) {
        if (seq !== switchSeq || err?.name === 'AbortError') return;
        const msg = err?.message || String(err);
        // 還原選項，不修改原本的 localStorage 與執行中的引擎
        select.value = prevSelected;
        window.apexSetEngineState({
          switching: false,
          downloadText: '',
          lastError: `切換至 ${DISPLAY_NAMES[target]} 失敗：${msg}（維持目前引擎：${window.apexEngineName()}）`
        });
        if (typeof window.showToast === 'function') {
          window.showToast(`切換失敗：${msg}`);
        }
      } finally {
        if (activeAbort === controller) activeAbort = null;
      }
    };
  });
})();
