// Stockfish 管理：一次一個搜尋、真正停止、逾時與崩潰後可重建、追蹤 UCI handshake 與實際版本
class SfEngine {
  constructor(url, opts = {}) {
    this.url = url;
    this.variant = opts.variant || (String(url).includes('lite') ? 'lite' : 'full');
    this.onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : null;
    this.worker = null;
    this.ready = null;
    this.initTimer = null;
    this.chain = Promise.resolve();
    this.gen = 0;
    this.liveSeq = 0;
    this.job = null;
    this.state = 'idle'; // 'idle' | 'loading' | 'uciok' | 'ready' | 'failed'
    this.lastError = '';
    this.progressChannel = null;
  }

  getEngineName() {
    if (typeof window !== 'undefined' && typeof window.apexEngineName === 'function') {
      return window.apexEngineName(this.variant);
    }
    return this.variant === 'full' ? 'Stockfish 19 Full' : 'Stockfish 19 Lite';
  }

  _emitStatus(phase, detail = '') {
    this.state = phase;
    if (this.onStatus) {
      try { this.onStatus({ variant: this.variant, name: this.getEngineName(), phase, detail }); } catch {}
    }
  }

  init() {
    if (this.ready) return this.ready;
    this.lastError = '';
    this._emitStatus('loading', `正在啟動 ${this.getEngineName()} Worker...`);

    this.ready = new Promise(resolve => {
      let settled = false;
      let sawUciOk = false;
      const timeoutMs = this.variant === 'lite' ? 15000 : 180000; // 完整版約 99 MB，需較久載入與初始化 NNUE

      const finish = (ok, errMsg = '') => {
        if (settled) return;
        settled = true;
        if (this.initTimer) {
          clearTimeout(this.initTimer);
          this.initTimer = null;
        }
        if (ok) {
          this.lastError = '';
          this._closeProgressChannel();
          this._emitStatus('ready', `${this.getEngineName()} 已通過 UCI handshake (readyok)`);
          resolve(true);
        } else {
          this.lastError = errMsg || '未知初始化錯誤';
          this._closeProgressChannel();
          this._emitStatus('failed', this.lastError);
          this.destroy();
          resolve(false);
        }
      };

      this.initTimer = setTimeout(() => {
        const reason = sawUciOk
          ? `等待 readyok 逾時（${Math.round(timeoutMs / 1000)} 秒，可能為 WASM/NNUE 初始化逾時）`
          : `UCI handshake 逾時（${Math.round(timeoutMs / 1000)} 秒未收到 uciok）`;
        finish(false, reason);
      }, timeoutMs);

      let w;
      try {
        w = new Worker(this.url);
      } catch (err) {
        return finish(false, `無法建立 Worker：${err?.message || err}`);
      }
      this.worker = w;

      // Stockfish 19 Full 內建下載進度通道，可提供下載量、速度與 ETA。
      if (this.variant === 'full' && typeof MessageChannel === 'function') {
        try {
          const channel = new MessageChannel();
          this.progressChannel = channel;
          channel.port1.onmessage = event => {
            if (w !== this.worker || settled) return;
            const p = event.data || {};
            const loaded = Number(p.loaded) || 0;
            const total = Number(p.total) || 0;
            const percent = Number.isFinite(Number(p.percent)) && Number(p.percent) > 0
              ? Math.min(100, Math.round(Number(p.percent) * 100))
              : (total ? Math.min(100, Math.round(loaded / total * 100)) : 0);
            const loadedMb = (loaded / 1048576).toFixed(1);
            const totalMb = total ? (total / 1048576).toFixed(1) : '99.2';
            const speed = p.speedText ? ` · ${p.speedText}` : '';
            const eta = p.etaText ? ` · 約 ${p.etaText}` : '';
            this._emitStatus('downloading', `${this.getEngineName()} WASM：${loadedMb} / ${totalMb} MB (${percent}%)${speed}${eta}`);
          };
          channel.port1.start?.();
          w.postMessage({ progressPort: channel.port2 }, [channel.port2]);
        } catch (err) {
          this._closeProgressChannel();
        }
      }

      w.onerror = ev => {
        const msg = ev?.message ? `Worker 載入錯誤：${ev.message}` : 'Worker 或 WASM 載入失敗';
        finish(false, msg);
      };

      w.onmessage = e => {
        if (w !== this.worker) return;
        const line = String(e.data || '').trim();
        if (!line) return;

        if (!settled) {
          if (line === 'uciok') {
            sawUciOk = true;
            this._emitStatus('uciok', `${this.getEngineName()} 收到 uciok，正在確認 readyok...`);
            w.postMessage('setoption name Hash value 32');
            w.postMessage('setoption name UCI_ShowWDL value true');
            w.postMessage('isready');
            return;
          }
          if (line === 'readyok') {
            w.onerror = ev => {
              this.lastError = ev?.message ? `Worker 執行錯誤：${ev.message}` : 'Worker 執行中斷';
              this._emitStatus('failed', this.lastError);
              this.destroy();
            };
            finish(true);
            return;
          }
        }
        this.job?.line(line);
      };

      try {
        w.postMessage('uci');
      } catch (err) {
        finish(false, `傳送 UCI 指令失敗：${err?.message || err}`);
      }
    });

    return this.ready;
  }

  _closeProgressChannel() {
    const channel = this.progressChannel;
    this.progressChannel = null;
    if (!channel) return;
    try { channel.port1.onmessage = null; channel.port1.close(); } catch {}
  }

  destroy() {
    this._closeProgressChannel();
    if (this.initTimer) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
    const w = this.worker;
    this.worker = null;
    this.ready = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      try { w.terminate(); } catch {}
    }
    if (this.job) {
      const j = this.job;
      this.job = null;
      j.end({ failed: true, error: this.lastError || '引擎已中止', engineVariant: this.variant, engineName: this.getEngineName() });
    }
  }

  cancel() {
    this.gen++;
    if (this.job) {
      try { this.worker?.postMessage('stop'); } catch {}
    }
  }

  analyze(fen, { depth = 14, movetime = 600, multipv = 1, live = false, elo = 0, onProgress = null } = {}) {
    const gen = this.gen;
    const seq = live ? ++this.liveSeq : 0;
    if (live && this.job?.live) {
      try { this.worker?.postMessage('stop'); } catch {}
    }
    const stale = () => gen !== this.gen || (live && seq !== this.liveSeq);

    const run = async () => {
      if (stale()) return { cancelled: true, engineVariant: this.variant, engineName: this.getEngineName() };
      if (!await this.init()) {
        return { failed: true, error: this.lastError || '引擎初始化失敗', engineVariant: this.variant, engineName: this.getEngineName() };
      }
      if (stale()) return { cancelled: true, engineVariant: this.variant, engineName: this.getEngineName() };

      return new Promise(resolve => {
        const lines = [];
        const sign = fen.split(' ')[1] === 'b' ? -1 : 1;
        let nps = 0;
        let nodes = 0;
        let finished = false;
        const timer = setTimeout(() => {
          this.lastError = '引擎分析逾時';
          this.destroy();
        }, movetime + 8000);

        const end = res => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          if (this.job && this.job.end === end) this.job = null;
          resolve(res);
        };

        this.job = {
          live,
          end,
          line: l => {
            if (l.startsWith('bestmove')) {
              const best = l.split(' ')[1];
              const top = lines[0];
              if (stale()) {
                end({ cancelled: true, engineVariant: this.variant, engineName: this.getEngineName() });
              } else if (top) {
                end({
                  bestUci: best && best !== '(none)' ? best : (top.pv[0] || ''),
                  cp: top.cp,
                  pv: top.pv,
                  depth: top.depth,
                  nodes,
                  nps,
                  wdl: top.wdl || null,
                  lines: lines.filter(Boolean),
                  engineVariant: this.variant,
                  engineName: this.getEngineName()
                });
              } else {
                end({ failed: true, error: '引擎未回傳有效分析結果', engineVariant: this.variant, engineName: this.getEngineName() });
              }
              return;
            }

            const m = l.match(/ depth (\d+) .*?score (cp|mate) (-?\d+)(?!.*bound).* pv (.+)/);
            if (!m) return;
            const idx = Number((l.match(/ multipv (\d+)/) || [0, 1])[1]) - 1;
            const n = Number(m[3]);
            const wm = l.match(/wdl (\d+) (\d+) (\d+)/);
            const wdl = wm ? { win: Number(wm[1]), draw: Number(wm[2]), loss: Number(wm[3]) } : null;
            nps = Number((l.match(/ nps (\d+)/) || [0, nps])[1]);
            nodes = Number((l.match(/ nodes (\d+)/) || [0, nodes])[1]);
            const scoreCp = sign * (m[2] === 'cp' ? n : (n > 0 ? 29000 - n : -29000 - n));
            lines[idx] = {
              depth: +m[1],
              cp: scoreCp,
              mate: m[2] === 'mate' ? sign * n : null,
              pv: m[4].trim().split(/\s+/),
              wdl
            };

            if (onProgress && idx === 0 && !stale()) {
              const top = lines[0];
              try {
                onProgress({
                  bestUci: top.pv[0] || '',
                  cp: top.cp,
                  pv: top.pv,
                  depth: top.depth,
                  nodes,
                  nps,
                  wdl: top.wdl || null,
                  lines: lines.filter(Boolean),
                  engineVariant: this.variant,
                  engineName: this.getEngineName()
                });
              } catch {}
            }
          }
        };

        try {
          if (elo) {
            this.worker.postMessage('setoption name UCI_LimitStrength value true');
            this.worker.postMessage(`setoption name UCI_Elo value ${elo}`);
          } else {
            this.worker.postMessage('setoption name UCI_LimitStrength value false');
          }
          this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
          this.worker.postMessage(`position fen ${fen}`);
          this.worker.postMessage(`go depth ${depth} movetime ${movetime}`);
        } catch (err) {
          this.lastError = `傳送分析指令失敗：${err?.message || err}`;
          this.destroy();
        }
      });
    };

    const p = this.chain.then(run);
    this.chain = p.catch(() => {});
    return p;
  }
}
