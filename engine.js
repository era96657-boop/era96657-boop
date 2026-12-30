// Stockfish 管理：一次一個搜尋、真正停止、逾時與崩潰後可重建
class SfEngine {
  constructor(url) { this.url = url; this.worker = null; this.chain = Promise.resolve(); this.gen = 0; this.liveSeq = 0; this.job = null; }
  init() {
    if (this.ready) return this.ready;
    this.ready = new Promise(resolve => {
      const fail = () => { clearTimeout(timer); this.destroy(); resolve(false); };
      const timer = setTimeout(fail, this.url.includes("lite") ? 15000 : 180000); // 完整版約 99 MB，需較久載入
      try { this.worker = new Worker(this.url); } catch { return fail(); }
      this.worker.onerror = fail;
      this.worker.onmessage = e => {
        const line = String(e.data);
        if (line === 'uciok') { this.worker.postMessage('setoption name Hash value 32'); this.worker.postMessage('isready'); }
        else if (line === 'readyok') { clearTimeout(timer); this.worker.onerror = () => this.destroy(); resolve(true); }
        else this.job?.line(line);
      };
      this.worker.postMessage('uci');
    });
    return this.ready;
  }
  destroy() { this.worker?.terminate(); this.worker = null; this.ready = null; this.job?.end({ failed: true }); }
  cancel() { this.gen++; if (this.job) this.worker?.postMessage('stop'); }
  analyze(fen, { depth = 14, movetime = 600, multipv = 1, live = false, elo = 0 } = {}) {
    const gen = this.gen, seq = live ? ++this.liveSeq : 0;
    if (live && this.job?.live) this.worker?.postMessage('stop');
    const stale = () => gen !== this.gen || (live && seq !== this.liveSeq);
    const run = async () => {
      if (stale()) return { cancelled: true };
      if (!await this.init()) return { failed: true };
      if (stale()) return { cancelled: true };
      return new Promise(resolve => {
        const lines = [], sign = fen.split(' ')[1] === 'b' ? -1 : 1;
        let nps = 0;
        const timer = setTimeout(() => this.destroy(), movetime + 8000);
        const end = res => { clearTimeout(timer); this.job = null; resolve(res); };
        this.job = { live, end, line: l => {
          if (l.startsWith('bestmove')) {
            const best = l.split(' ')[1], top = lines[0];
            end(stale() ? { cancelled: true } : top ? { bestUci: best, cp: top.cp, pv: top.pv, depth: top.depth, nps, lines } : { failed: true });
            return;
          }
          const m = l.match(/ depth (\d+) .*?score (cp|mate) (-?\d+)(?!.*bound).* pv (.+)/);
          if (!m) return;
          const idx = Number((l.match(/ multipv (\d+)/) || [0, 1])[1]) - 1, n = Number(m[3]);
          nps = Number((l.match(/ nps (\d+)/) || [0, nps])[1]);
          lines[idx] = { depth: +m[1], cp: sign * (m[2] === 'cp' ? n : (n > 0 ? 29000 - n : -29000 - n)), pv: m[4].split(' ') };
        } };
        if (elo) {
          this.worker.postMessage('setoption name UCI_LimitStrength value true');
          this.worker.postMessage(`setoption name UCI_Elo value ${elo}`);
        }
        this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
        this.worker.postMessage(`position fen ${fen}`);
        this.worker.postMessage(`go depth ${depth} movetime ${movetime}`);
      });
    };
    const p = this.chain.then(run);
    this.chain = p.catch(() => {});
    return p;
  }
}
