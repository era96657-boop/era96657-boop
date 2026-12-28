// Apex 引擎（在 Web Worker 中執行）。升級引擎只需要改這個檔案。
// 輸入訊息：{ id, fen, history, maxDepth, maxMs, randomness, gmMoves }
function apexWorkerMain() {
    const EMPTY=0, WP=1, WN=2, WB=3, WR=4, WQ=5, WK=6, BP=9, BN=10, BB=11, BR=12, BQ=13, BK=14;
    const MG_VAL = [0, 82, 337, 365, 477, 1025, 20000];
    const EG_VAL = [0, 94, 281, 297, 512, 936, 20000];
    const PHASE_W = [0, 0, 1, 1, 2, 4, 0];

    const PST_MG = [
        null,
        [0,0,0,0,0,0,0,0, 98,134,61,95,68,126,34,-11, -6,7,26,31,65,56,25,-20, -14,13,6,21,23,12,17,-23, -27,-2,-5,12,17,6,10,-25, -26,-4,-4,-10,3,3,33,-12, -35,-1,-20,-23,-15,24,38,-22, 0,0,0,0,0,0,0,0],
        [-167,-89,-34,-49,61,-97,-15,-107, -73,-41,72,36,23,62,7,-17, -47,60,37,65,84,129,73,44, -9,17,19,53,37,69,18,22, -13,4,16,13,28,19,21,-8, -23,-9,12,10,19,17,25,-16, -29,-53,-12,-3,-1,18,-14,-19, -105,-21,-58,-33,-17,-28,-19,-23],
        [-29,4,-82,-37,-25,-42,7,-8, -26,16,-18,-13,30,59,18,-47, -16,37,43,40,35,50,37,-2, -4,5,19,50,37,37,7,-2, -6,13,13,26,34,12,10,4, 0,15,15,15,14,27,18,10, 4,15,16,0,7,21,33,1, -33,-3,-14,-21,-13,-12,-39,-21],
        [32,42,32,51,63,9,31,43, 27,32,58,62,80,67,26,44, -5,19,26,36,17,45,61,16, -24,-11,7,26,24,35,-8,-20, -36,-26,-12,-1,9,-7,6,-23, -45,-25,-16,-17,3,0,-5,-33, -44,-16,-20,-9,-1,11,-6,-71, -19,-13,1,17,16,7,-37,-26],
        [-28,0,29,12,59,44,43,45, -24,-39,-5,1,-16,57,28,54, -13,-17,7,8,29,56,47,57, -27,-27,-16,-16,-1,17,-2,1, -9,-26,-9,-10,-2,-4,3,-3, -14,2,-11,-2,-5,2,14,5, -35,-8,11,2,8,15,-3,1, -1,-18,-9,10,-15,-25,-31,-50],
        [-65,23,16,-15,-56,-34,2,13, 29,-1,-20,-7,-8,-4,-38,-29, -9,24,2,-16,-20,6,22,-22, -17,-20,-12,-27,-30,-25,-14,-36, -49,-1,-27,-39,-46,-44,-33,-51, -14,-14,-22,-46,-44,-30,-15,-27, 1,7,-8,-64,-43,-16,9,8, -15,36,12,-54,8,-28,24,14]
    ];
    const PST_EG = [
        null,
        [0,0,0,0,0,0,0,0, 178,173,158,134,147,132,165,187, 94,100,85,67,56,53,82,84, 32,24,13,5,-2,4,17,17, 13,9,-3,-7,-7,-8,3,-1, 4,7,-6,1,0,-5,-1,-8, 13,8,8,10,13,0,2,-7, 0,0,0,0,0,0,0,0],
        [-58,-38,-13,-28,-31,-27,-63,-99, -25,-8,-25,-2,-9,-25,-24,-52, -24,-20,10,9,-1,-9,-19,-41, -17,3,22,22,22,11,8,-18, -18,-6,16,25,16,17,4,-18, -23,-3,-1,15,10,-3,-20,-22, -42,-20,-10,-5,-2,-20,-23,-44, -29,-51,-23,-15,-22,-18,-50,-64],
        [-14,-21,-11,-8,-7,-9,-17,-24, -8,-4,7,-12,-3,-13,-4,-14, 2,-8,0,-1,-2,6,0,4, -3,9,12,9,14,10,3,2, -6,3,13,19,7,10,-3,-9, -12,-3,8,10,13,3,-7,-15, -14,-18,-7,-1,4,-9,-15,-27, -23,-9,-23,-5,-9,-16,-5,-17],
        [13,10,18,15,12,12,8,5, 11,13,13,11,-3,3,8,3, 7,7,7,5,4,-3,-5,-3, 4,3,13,1,2,1,-1,2, 3,5,8,4,-5,-6,-8,-11, -4,0,-5,-1,-7,-12,-8,-16, -6,-6,0,2,-9,-9,-11,-3, -9,2,3,-1,-5,-13,4,-20],
        [-9,22,22,27,27,19,10,20, -17,20,32,41,58,25,30,0, -20,6,9,49,47,35,19,9, 3,22,24,45,57,40,57,36, -18,28,19,47,31,34,39,23, -16,-27,15,6,9,17,10,5, -22,-23,-30,-16,-16,-23,-36,-32, -33,-28,-22,-43,-5,-32,-20,-41],
        [-74,-35,-18,-18,-11,15,4,-17, -12,17,14,17,17,38,23,11, 10,17,23,15,20,45,44,13, -8,22,24,27,26,33,26,3, -18,-4,21,24,27,23,9,-11, -19,-3,11,21,23,16,7,-9, -27,-11,4,13,14,4,-5,-17, -53,-34,-21,-11,-28,-14,-24,-43]
    ];

    const N_OFF = [-33,-31,-18,-14,14,18,31,33];
    const B_OFF = [-17,-15,15,17];
    const R_OFF = [-16,-1,1,16];
    const K_OFF = [-17,-16,-15,-1,1,15,16,17];

    // 預先建構對數 LMR 表
    const LMR_TABLE = Array.from({length: 32}, (_, d) =>
        Array.from({length: 64}, (_, m) => (d === 0 || m === 0) ? 0 : Math.floor(0.75 + Math.log(d) * Math.log(m) / 2.25))
    );

    // Zobrist 與置換表
    let seed = 0x9e3779b9;
    function rand32() {
        seed ^= seed << 13; seed >>>= 0;
        seed ^= seed >>> 17; seed >>>= 0;
        seed ^= seed << 5; seed >>>= 0;
        return seed >>> 0;
    }
    const zPieceLo = new Uint32Array(16 * 128);
    const zPieceHi = new Uint32Array(16 * 128);
    for (let i = 0; i < 16 * 128; i++) { zPieceLo[i] = rand32(); zPieceHi[i] = rand32(); }
    const zSideLo = rand32(), zSideHi = rand32();
    const zCastleLo = new Uint32Array(16), zEpLo = new Uint32Array(128);
    for (let i = 0; i < 16; i++) zCastleLo[i] = rand32();
    for (let i = 0; i < 128; i++) zEpLo[i] = rand32();

    const TT_SIZE = 1 << 18, TT_MASK = TT_SIZE - 1;
    const ttKey = new Uint32Array(TT_SIZE);
    const ttScore = new Int16Array(TT_SIZE);
    const ttMove = new Int32Array(TT_SIZE);
    const ttDepth = new Int8Array(TT_SIZE);
    const ttFlag = new Uint8Array(TT_SIZE);

    const board = new Int8Array(128);
    let side = 0, castle = 0, ep = -1, hashLo = 0, hashHi = 0;
    let wKingSq = 116, bKingSq = 4;
    let nodes = 0, stopTime = 0, aborted = false;
    let gmBonusUciSet = new Set();

    const killer1 = new Int32Array(64), killer2 = new Int32Array(64);
    const historyTbl = new Int32Array(2 * 128 * 128);
    const undoStack = Array.from({length: 128}, () => ({ captured:0, castle:0, ep:-1, hashLo:0, hashHi:0, wKingSq:116, bKingSq:4 }));
    let undoTop = 0;
let halfmove = 0, repLen = 0;
const repLo = new Int32Array(512), repHi = new Int32Array(512);
function isDraw() {
if (halfmove >= 100) return true;
for (let i = repLen - 2; i >= 0 && i >= repLen - halfmove; i -= 2) if (repLo[i] === hashLo && repHi[i] === hashHi) return true;
return false;
}

    function sqToUci(sq) { return String.fromCharCode(97 + (sq & 7)) + (8 - (sq >> 4)); }
    function moveToUci(m) {
        const f = m & 0x7f, t = (m >> 7) & 0x7f, p = (m >> 14) & 7;
        return sqToUci(f) + sqToUci(t) + (p ? ['', '', 'n', 'b', 'r', 'q'][p] : '');
    }

    function loadFEN(fen) {
        board.fill(0);
        const parts = fen.trim().split(/\s+/);
        let r = 0, c = 0;
        const map = { P:WP, N:WN, B:WB, R:WR, Q:WQ, K:WK, p:BP, n:BN, b:BB, r:BR, q:BQ, k:BK };
        for (const ch of parts[0]) {
            if (ch === '/') { r++; c = 0; }
            else if (ch >= '1' && ch <= '8') c += (ch.charCodeAt(0) - 48);
            else if (map[ch]) {
                const sq = (r << 4) | c;
                board[sq] = map[ch];
                if (map[ch] === WK) wKingSq = sq;
                if (map[ch] === BK) bKingSq = sq;
                c++;
            }
        }
        side = parts[1] === 'b' ? 1 : 0;
        castle = 0;
        if (parts[2]) {
            if (parts[2].includes('K')) castle |= 1;
            if (parts[2].includes('Q')) castle |= 2;
            if (parts[2].includes('k')) castle |= 4;
            if (parts[2].includes('q')) castle |= 8;
        }
        ep = (parts[3] && parts[3] !== '-') ? (((8 - parseInt(parts[3][1])) << 4) | (parts[3].charCodeAt(0) - 97)) : -1;
        hashLo = 0; hashHi = 0;
        for (let sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            const p = board[sq];
            if (p) { hashLo ^= zPieceLo[(p << 7) | sq]; hashHi ^= zPieceHi[(p << 7) | sq]; }
        }
        if (side) { hashLo ^= zSideLo; hashHi ^= zSideHi; }
        hashLo ^= zCastleLo[castle];
        if (ep >= 0) hashLo ^= zEpLo[ep];
        undoTop = 0;
halfmove = Number(parts[4]) || 0; repLen = 0;
}

    function isAttacked(sq, bySide) {
        const pPawn = bySide === 0 ? WP : BP;
        const pDir = bySide === 0 ? 16 : -16;
        if (!((sq + pDir - 1) & 0x88) && board[sq + pDir - 1] === pPawn) return true;
        if (!((sq + pDir + 1) & 0x88) && board[sq + pDir + 1] === pPawn) return true;
        const pN = bySide === 0 ? WN : BN;
        for (let i = 0; i < 8; i++) { const t = sq + N_OFF[i]; if (!(t & 0x88) && board[t] === pN) return true; }
        const pK = bySide === 0 ? WK : BK;
        for (let i = 0; i < 8; i++) { const t = sq + K_OFF[i]; if (!(t & 0x88) && board[t] === pK) return true; }
        const pB = bySide === 0 ? WB : BB, pQ = bySide === 0 ? WQ : BQ, pR = bySide === 0 ? WR : BR;
        for (let i = 0; i < 4; i++) {
            let t = sq + B_OFF[i];
            while (!(t & 0x88)) {
                const p = board[t];
                if (p) { if (p === pB || p === pQ) return true; break; }
                t += B_OFF[i];
            }
        }
        for (let i = 0; i < 4; i++) {
            let t = sq + R_OFF[i];
            while (!(t & 0x88)) {
                const p = board[t];
                if (p) { if (p === pR || p === pQ) return true; break; }
                t += R_OFF[i];
            }
        }
        return false;
    }

    function makeMove(m) {
        const u = undoStack[undoTop++];
        u.castle = castle; u.ep = ep; u.hashLo = hashLo; u.hashHi = hashHi;
        u.wKingSq = wKingSq; u.bKingSq = bKingSq; u.half = halfmove;
repLo[repLen] = hashLo; repHi[repLen] = hashHi; repLen++;
const f = m & 0x7f, t = (m >> 7) & 0x7f, promo = (m >> 14) & 7, flag = (m >> 17) & 3;
        const p = board[f], cap = board[t];
        u.captured = cap;
halfmove = (cap || (p & 7) === 1) ? 0 : halfmove + 1;

        hashLo ^= zCastleLo[castle];
        if (ep >= 0) hashLo ^= zEpLo[ep];
        hashLo ^= zPieceLo[(p << 7) | f]; hashHi ^= zPieceHi[(p << 7) | f];
        if (cap) { hashLo ^= zPieceLo[(cap << 7) | t]; hashHi ^= zPieceHi[(cap << 7) | t]; }

        board[f] = EMPTY;
        let placed = p;
        if (promo) placed = (side << 3) | promo;
        board[t] = placed;
        hashLo ^= zPieceLo[(placed << 7) | t]; hashHi ^= zPieceHi[(placed << 7) | t];

        if (flag === 1) { // EP
            const capSq = side === 0 ? t + 16 : t - 16;
            const epP = board[capSq];
            u.captured = epP;
            board[capSq] = EMPTY;
            hashLo ^= zPieceLo[(epP << 7) | capSq]; hashHi ^= zPieceHi[(epP << 7) | capSq];
        } else if (flag === 2) { // Castle
            let rf, rt;
            if (t === 118) { rf = 119; rt = 117; }
            else if (t === 114) { rf = 112; rt = 115; }
            else if (t === 6) { rf = 7; rt = 5; }
            else { rf = 0; rt = 3; }
            const rp = board[rf];
            board[rf] = EMPTY; board[rt] = rp;
            hashLo ^= zPieceLo[(rp << 7) | rf] ^ zPieceLo[(rp << 7) | rt];
            hashHi ^= zPieceHi[(rp << 7) | rf] ^ zPieceHi[(rp << 7) | rt];
        }

        if (p === WK) wKingSq = t;
        else if (p === BK) bKingSq = t;

        if (f === 116 || t === 116) castle &= ~3;
        if (f === 119 || t === 119) castle &= ~1;
        if (f === 112 || t === 112) castle &= ~2;
        if (f === 4 || t === 4) castle &= ~12;
        if (f === 7 || t === 7) castle &= ~4;
        if (f === 0 || t === 0) castle &= ~8;

        ep = (flag === 3) ? ((f + t) >> 1) : -1;
        if (ep >= 0) hashLo ^= zEpLo[ep];
        hashLo ^= zCastleLo[castle];
        side ^= 1; hashLo ^= zSideLo; hashHi ^= zSideHi;

        const myKing = side === 1 ? wKingSq : bKingSq;
        if (isAttacked(myKing, side)) { unmakeMove(m); return false; }
        return true;
    }

    function unmakeMove(m) {
        const u = undoStack[--undoTop];
repLen--; halfmove = u.half;
side ^= 1;
        const f = m & 0x7f, t = (m >> 7) & 0x7f, promo = (m >> 14) & 7, flag = (m >> 17) & 3;
        const moved = promo ? ((side << 3) | 1) : board[t];
        board[f] = moved;
        if (flag === 1) {
            board[t] = EMPTY;
            board[side === 0 ? t + 16 : t - 16] = u.captured;
        } else {
            board[t] = u.captured;
            if (flag === 2) {
                let rf, rt;
                if (t === 118) { rf = 119; rt = 117; }
                else if (t === 114) { rf = 112; rt = 115; }
                else if (t === 6) { rf = 7; rt = 5; }
                else { rf = 0; rt = 3; }
                board[rf] = board[rt]; board[rt] = EMPTY;
            }
        }
        castle = u.castle; ep = u.ep; hashLo = u.hashLo; hashHi = u.hashHi;
        wKingSq = u.wKingSq; bKingSq = u.bKingSq;
    }

    function genMoves(capturesOnly) {
        const moves = [];
        const myColor = side << 3;
        for (let sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            const p = board[sq];
            if (!p || (p & 8) !== myColor) continue;
            const pt = p & 7;
            if (pt === 1) {
                const dir = side === 0 ? -16 : 16;
                const startRow = side === 0 ? 6 : 1;
                const promoRow = side === 0 ? 0 : 7;
                const one = sq + dir;
                if (!(one & 0x88) && board[one] === EMPTY && (!capturesOnly || (one >> 4) === promoRow)) {
if ((one >> 4) === promoRow) {
                        moves.push(sq | (one << 7) | (5 << 14), sq | (one << 7) | (4 << 14), sq | (one << 7) | (3 << 14), sq | (one << 7) | (2 << 14));
                    } else {
                        moves.push(sq | (one << 7));
                        if ((sq >> 4) === startRow) {
                            const two = one + dir;
                            if (board[two] === EMPTY) moves.push(sq | (two << 7) | (3 << 17));
                        }
                    }
                }
                for (const dc of [-1, 1]) {
                    const t = one + dc;
                    if (t & 0x88) continue;
                    const tp = board[t];
                    if (tp && (tp & 8) !== myColor) {
                        if ((t >> 4) === promoRow) moves.push(sq | (t << 7) | (5 << 14), sq | (t << 7) | (4 << 14), sq | (t << 7) | (3 << 14), sq | (t << 7) | (2 << 14));
                        else moves.push(sq | (t << 7));
                    } else if (t === ep) {
                        moves.push(sq | (t << 7) | (1 << 17));
                    }
                }
            } else if (pt === 2 || pt === 6) {
                const offs = pt === 2 ? N_OFF : K_OFF;
                for (let i = 0; i < 8; i++) {
                    const t = sq + offs[i];
                    if (t & 0x88) continue;
                    const tp = board[t];
                    if (!tp) { if (!capturesOnly) moves.push(sq | (t << 7)); }
                    else if ((tp & 8) !== myColor) moves.push(sq | (t << 7));
                }
                if (pt === 6 && !capturesOnly && !isAttacked(sq, side ^ 1)) {
                    if (side === 0) {
                        if ((castle & 1) && !board[117] && !board[118] && !isAttacked(117, 1) && !isAttacked(118, 1)) moves.push(116 | (118 << 7) | (2 << 17));
                        if ((castle & 2) && !board[115] && !board[114] && !board[113] && !isAttacked(115, 1) && !isAttacked(114, 1)) moves.push(116 | (114 << 7) | (2 << 17));
                    } else {
                        if ((castle & 4) && !board[5] && !board[6] && !isAttacked(5, 0) && !isAttacked(6, 0)) moves.push(4 | (6 << 7) | (2 << 17));
                        if ((castle & 8) && !board[3] && !board[2] && !board[1] && !isAttacked(3, 0) && !isAttacked(2, 0)) moves.push(4 | (2 << 7) | (2 << 17));
                    }
                }
            } else {
                const offs = pt === 3 ? B_OFF : (pt === 4 ? R_OFF : K_OFF);
                for (let i = 0; i < offs.length; i++) {
                    let t = sq + offs[i];
                    while (!(t & 0x88)) {
                        const tp = board[t];
                        if (!tp) { if (!capturesOnly) moves.push(sq | (t << 7)); }
                        else {
                            if ((tp & 8) !== myColor) moves.push(sq | (t << 7));
                            break;
                        }
                        t += offs[i];
                    }
                }
            }
        }
        return moves;
    }

    function evaluate() {
        let mg = 0, eg = 0, phase = 0, wB = 0, bB = 0;
        for (let sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            const p = board[sq];
            if (!p) continue;
            const pt = p & 7, isB = (p & 8) !== 0;
            const r = sq >> 4, c = sq & 7;
            const idx = isB ? ((7 - r) * 8 + c) : (r * 8 + c);
            phase += PHASE_W[pt];
            let mVal = MG_VAL[pt] + PST_MG[pt][idx];
            let eVal = EG_VAL[pt] + PST_EG[pt][idx];
            if (pt === 3) { if (isB) bB++; else wB++; }
            if (pt === 4) {
                if (!isB && r === 1) { mVal += 18; eVal += 28; }
                else if (isB && r === 6) { mVal += 18; eVal += 28; }
            }
            if (isB) { mg -= mVal; eg -= eVal; } else { mg += mVal; eg += eVal; }
        }
        if (wB >= 2) { mg += 28; eg += 42; }
        if (bB >= 2) { mg -= 28; eg -= 42; }
        const mgP = Math.min(24, phase), egP = 24 - mgP;
        const score = ((mg * mgP + eg * egP) / 24) | 0;
        return side === 0 ? score : -score;
    }

    function hasPieces() {
        for (let sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            const p = board[sq], pt = p & 7;
            if (p && (p & 8) === (side << 3) && pt > 1 && pt < 6) return true;
        }
        return false;
    }

    function scoreMove(m, ttM, ply) {
        if (m === ttM) return 2000000;
        const f = m & 0x7f, t = (m >> 7) & 0x7f, promo = (m >> 14) & 7;
        const cap = board[t];
        let s = 0;
        if (cap) s += 100000 + (MG_VAL[cap & 7] * 10 - MG_VAL[board[f] & 7]);
        if (promo) s += 90000 + promo * 1000;
        if (m === killer1[ply]) s += 80000;
        else if (m === killer2[ply]) s += 70000;
        s += historyTbl[(side << 14) | (f << 7) | t];
        if (ply === 0 && gmBonusUciSet.size > 0 && gmBonusUciSet.has(moveToUci(m))) s += 65000;
        return s;
    }

    function quiescence(alpha, beta, ply = 0, qd = 0) {
nodes++;
if ((nodes & 2047) === 0 && performance.now() > stopTime) { aborted = true; return 0; }
const check = qd < 6 && isAttacked(side === 0 ? wKingSq : bKingSq, side ^ 1);
const standPat = check ? -30000 : evaluate();
if (standPat >= beta) return beta;
if (standPat > alpha) alpha = standPat;
const moves = genMoves(!check);
const scores = moves.map(m => scoreMove(m, 0, 63));
let legal = 0;
for (let i = 0; i < moves.length; i++) {
let bestIdx = i;
for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[bestIdx]) bestIdx = j;
const m = moves[bestIdx]; moves[bestIdx] = moves[i]; moves[i] = m;
const sc = scores[bestIdx]; scores[bestIdx] = scores[i]; scores[i] = sc;
const cap = board[(m >> 7) & 0x7f];
if (!check && cap && standPat + MG_VAL[cap & 7] + 180 < alpha) continue;
if (!makeMove(m)) continue;
legal++;
const val = -quiescence(-beta, -alpha, ply + 1, qd + 1);
unmakeMove(m);
if (aborted) return 0;
if (val >= beta) return beta;
if (val > alpha) alpha = val;
}
if (check && !legal) return -29000 + ply;
return alpha;
}

function negamax(depth, alpha, beta, ply, allowNull) {
        nodes++;
        if ((nodes & 2047) === 0 && performance.now() > stopTime) { aborted = true; return 0; }
        const inCheck = isAttacked(side === 0 ? wKingSq : bKingSq, side ^ 1);
        if (inCheck) depth++;
        if (ply > 0 && isDraw()) return 0;
if (depth <= 0 || ply >= 60) return quiescence(alpha, beta, ply);

        const pvNode = (beta - alpha) > 1;
        const ttIdx = hashLo & TT_MASK;
        let ttM = 0;
        if (ttKey[ttIdx] === (hashHi >>> 0)) {
            ttM = ttMove[ttIdx];
            if (!pvNode && ttDepth[ttIdx] >= depth) {
                let sc = ttScore[ttIdx]; const fl = ttFlag[ttIdx];
if (sc > 28000) sc -= ply; else if (sc < -28000) sc += ply;
                if (fl === 1) return sc;
                if (fl === 2 && sc >= beta) return sc;
                if (fl === 3 && sc <= alpha) return sc;
            }
        }

        const staticEval = !inCheck ? evaluate() : 0;
        if (!pvNode && !inCheck && depth <= 3 && staticEval - 85 * depth >= beta) return staticEval;

        if (allowNull && !pvNode && !inCheck && depth >= 3 && staticEval >= beta && hasPieces()) {
            const oldEp = ep, oldHalf = halfmove; halfmove = 0;
if (ep >= 0) hashLo ^= zEpLo[ep];
            ep = -1; side ^= 1; hashLo ^= zSideLo; hashHi ^= zSideHi;
            const nullScore = -negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
            side ^= 1; hashLo ^= zSideLo; hashHi ^= zSideHi;
            halfmove = oldHalf; ep = oldEp; if (ep >= 0) hashLo ^= zEpLo[ep];
            if (aborted) return 0;
            if (nullScore >= beta) return beta;
        }

        const moves = genMoves(false);
        const scores = moves.map(m => scoreMove(m, ttM, ply));
        let legal = 0, bestScore = -30000, bestM = 0, origAlpha = alpha;

        for (let i = 0; i < moves.length; i++) {
            let bestIdx = i;
            for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[bestIdx]) bestIdx = j;
            const m = moves[bestIdx]; moves[bestIdx] = moves[i]; moves[i] = m;
            const sc = scores[bestIdx]; scores[bestIdx] = scores[i]; scores[i] = sc;

            const isQuiet = !board[(m >> 7) & 0x7f] && !((m >> 14) & 7);
            if (!pvNode && !inCheck && isQuiet && depth <= 2 && legal >= (4 + depth * 4)) continue;

            if (!makeMove(m)) continue;
            legal++;
            let val;
            if (legal === 1) {
                val = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
            } else {
                let red = (depth >= 3 && legal >= 4 && isQuiet && !inCheck) ? LMR_TABLE[Math.min(31, depth)][Math.min(63, legal)] : 0;
                val = -negamax(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
                if (val > alpha && red > 0) val = -negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
                if (val > alpha && val < beta) val = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
            }
            unmakeMove(m);
            if (aborted) return 0;

            if (val > bestScore) {
                bestScore = val; bestM = m;
                if (val > alpha) {
                    alpha = val;
                    if (alpha >= beta) {
                        if (isQuiet) {
                            killer2[ply] = killer1[ply]; killer1[ply] = m;
                            const hIdx = (side << 14) | ((m & 0x7f) << 7) | ((m >> 7) & 0x7f);
                            historyTbl[hIdx] = Math.min(50000, historyTbl[hIdx] + depth * depth * 16);
                        }
                        break;
                    }
                }
            }
        }

        if (legal === 0) return inCheck ? (-29000 + ply) : 0;
        ttKey[ttIdx] = hashHi; ttScore[ttIdx] = bestScore > 28000 ? bestScore + ply : (bestScore < -28000 ? bestScore - ply : bestScore); ttMove[ttIdx] = bestM; ttDepth[ttIdx] = depth;
        ttFlag[ttIdx] = bestScore <= origAlpha ? 3 : (bestScore >= beta ? 2 : 1);
        return bestScore;
    }

    function extractPV(maxLen) {
        const pv = [], made = [];
        for (let i = 0; i < maxLen; i++) {
            const idx = hashLo & TT_MASK;
            if (ttKey[idx] !== (hashHi >>> 0) || !ttMove[idx]) break;
            const m = ttMove[idx];
            if (!makeMove(m)) break;
            made.push(m); pv.push(moveToUci(m));
        }
        for (let i = made.length - 1; i >= 0; i--) unmakeMove(made[i]);
        return pv;
    }

    self.onmessage = function(e) {
        const { id, fen, maxDepth = 6, maxMs = 600, randomness = 0, gmMoves = [], clearTT = false, history = [] } = e.data;
        if (clearTT) { ttKey.fill(0); historyTbl.fill(0); }
        gmBonusUciSet = new Set(gmMoves || []);
        const keys = history.map(f => { loadFEN(f); return [hashLo, hashHi]; });
loadFEN(fen);
for (const [lo, hi] of keys) { repLo[repLen] = lo; repHi[repLen] = hi; repLen++; }
killer1.fill(0); killer2.fill(0);
        nodes = 0; aborted = false;
        const t0 = performance.now();
        stopTime = t0 + maxMs;

        // 針對低難度 AI (FD / Wu) 加入可控隨機失誤
        if (randomness > 0) {
            const rootMoves = genMoves(false);
            const scored = [];
            for (const m of rootMoves) {
                if (!makeMove(m)) continue;
                const sc = -negamax(Math.max(1, maxDepth - 1), -30000, 30000, 1, true);
unmakeMove(m);
if (!aborted || !scored.length) scored.push({ m, sc: sc + (Math.random() - 0.5) * randomness * 2 });
            }
            scored.sort((a, b) => b.sc - a.sc);
            const best = scored[0] || { m: 0, sc: 0 };
            const uci = best.m ? moveToUci(best.m) : '';
            const whiteCp = side === 0 ? best.sc : -best.sc;
            self.postMessage({ id, done: true, cp: whiteCp, bestUci: uci, pv: uci ? [uci] : [], depth: maxDepth, nodes, nps: Math.round(nodes / Math.max(0.001, (performance.now() - t0) / 1000)) });
            return;
        }

        let bestCp = 0, bestUci = '', bestPv = [], reachedDepth = 0;
        for (let d = 1; d <= maxDepth; d++) {
            const sc = negamax(d, -30000, 30000, 0, true);
            if (aborted && d > 1) break;
            const pv = extractPV(8);
            if (pv.length > 0) {
                bestUci = pv[0]; bestPv = pv; bestCp = side === 0 ? sc : -sc; reachedDepth = d;
                const dt = Math.max(0.001, (performance.now() - t0) / 1000);
                self.postMessage({ id, done: false, cp: bestCp, bestUci, pv: bestPv, depth: d, nodes, nps: Math.round(nodes / dt) });
            }
            if (Math.abs(sc) > 28000 || performance.now() > stopTime) break;
        }
        const dt = Math.max(0.001, (performance.now() - t0) / 1000);
        self.postMessage({ id, done: true, cp: bestCp, bestUci, pv: bestPv, depth: reachedDepth, nodes, nps: Math.round(nodes / dt) });
    };
    
}
