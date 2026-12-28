# Code Review：Chess Analyzer — Apex

## 架構
- 原始版本只有一個 index.html：HTML、CSS、介面、規則呼叫、Apex v9（字串形式的 Blob Worker）、API 全在一起。
- 規則與 PGN：chess.js 0.10.3。引擎訊息以 id 對應（Apex）或 UCI 文字（Stockfish）。
- API：Lichess Masters（開局統計）、Chess.com 公開 API（棋局匯入）。

## 功能與對應函式
| 功能 | 函式 |
|---|---|
| Apex v9 | APEX_V9_WORKER_CODE、analyzePosition |
| Stockfish | initStockfishWorker、engine.js |
| 即時／整盤分析 | runLiveAnalysis、runFullGameAnalysis |
| 棋步分類、準確度 | runFullGameAnalysis、renderReviewStats |
| 圖表、棋譜 | drawEvalChart、renderMoveList |
| PGN | loadPgnGame |
| Lichess／Chess.com | fetchMastersData、fetchChessComArchives |
| 人機／雙人、棋鐘、角色 | startPlayGame、triggerAiMove、startPlayClock、AI_LEVELS |

## P0
| 問題 | 狀態 |
|---|---|
| Apex 置換表有號／無號比較錯誤，測試棋局 45 個局面有 22 個沒有回傳著法 | 已修 |
| Stockfish 請求互相覆蓋、終局局面卡住 | 已修 |
| 換棋局時舊分析寫入新資料 | 已修 |
| 取消分析後，仍用未分析的 0 分產生報告 | 已修 |
| 回看舊局面時可走棋；終局悔棋後棋鐘停止 | 已修 |

## P1
- Apex 沒有重複局面與 50 步判定；置換表的將殺分數未依層數修正；靜態搜尋漏掉不吃子的升變。
- 低難度 AI 若在時限內一個著法都沒算完，可能不走棋（依程式碼推斷，未重現）。
- 大師庫可能需要 token（未實測）。
- Chess.com 快速切換月份時，舊回應可能覆蓋新資料；未檢查 HTTP 狀態。
- 沒有 FEN 匯入／複製、PGN 匯出、拖曳走棋、變化線、註解。
- 沒有任何資料保存（無 IndexedDB／localStorage）。
- 棋步只有 5 類，沒有 Brilliant／Excellent／Only Move；整盤分析沒有用多 PV。

## P2
- 圖表沒有失誤標記、視角切換，視窗縮放後不重畫。
- 外部資料以 innerHTML 插入（目前風險低，建議改 textContent）。
- 實況主姓名與立繪的授權需確認。
- 單一大檔不易維護；沒有自動化測試。

## 尚未做的階段
三（棋步分類與報告）、四（棋譜系統）、五（三欄介面）、六（資料庫）、七（新功能）、八（其餘模組拆分）、九（完整測試）。

## 部署與回復
- 把 index.html、engine.js、engine/ 一起放到 GitHub Pages。Stockfish 需透過 http(s) 開啟，直接點開檔案無法使用。
- 此版 Stockfish 19 Lite 單執行緒，不需 COOP/COEP 標頭。授權 GPL-3.0（engine/Copying.txt），公開散布時要遵守，並附上原始碼來源：https://github.com/nmrugg/stockfish.js
- 原始版本在 main 分支：`git checkout main`。

## 測試
無頭 Chromium、本機 HTTP：Stockfish 多 PV、整盤分析中連續按方向鍵、取消、引擎終止後重啟、Apex 45 局面皆有著法。
未測：GitHub Pages、實體手機、Safari、Chess.com、Lichess 連線、Worker／WASM 載入失敗畫面。

## 本次修正
- AI 沒算出著法時改走隨機合法步；局面已改變時丟棄過期結果。
- Chess.com 舊回應不再覆蓋新資料；月份讀取檢查 HTTP 狀態。
- 視窗尺寸改變時重畫評估圖。
- 更正：置換表將殺分數修正、重複局面判定、靜態搜尋的升變，程式中已有處理（僅讀碼確認）。
- Apex：只剩王兵時停用空著裁剪；吃子升變補上車、象。兵形評估經 48 盤對戰（13 勝 21 和 14 敗）未見提升，已移除。

## Game Review 計算方式（v10）
- evals 為白方視角 centipawn；依每步棋子顏色換算成走棋方勝率（cpToWinPct）。
- 勝率損失 ≤1.2 或等於引擎最佳著：Best；≤4.5 Good；≤10 Inaccuracy；≤20 Mistake；其餘 Blunder。
- 走棋前勝率 >93 或 <7 時，損失乘 0.65。
- 精準度：加權平均 65% ＋ 調和平均 35%（runFullGameAnalysis）。
