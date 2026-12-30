# Apex v10 西洋棋分析器

純靜態網站，放到 GitHub Pages 即可使用（需透過 http/https 開啟）。

## 功能
Stockfish／Apex 分析、Game Review 與關鍵錯誤、FEN 匯入、PGN 匯入、IndexedDB 棋庫、開局庫、棋盤標記（滑鼠右鍵）、手機控制列。

## 部署
上傳全部檔案與 `engine/`，在 Settings → Pages 選擇分支與根目錄。

## 授權與資料來源
- Stockfish（GPL-3.0，見 `engine/Copying.txt`），原始碼：https://github.com/nmrugg/stockfish.js
- 開局資料 `openings.json`：https://github.com/lichess-org/chess-openings （CC0 1.0）

## v10 最新功能
分析強度選單、多引擎平行整盤分析、PGN 註解與變化線、開局中譯、極簡配色、完整版 Stockfish 19 選項（engine/stockfish-19-single.*，約 99 MB）。

## 尚未完成／未完整測試
Excellent 等分類、手機觸控標記、淺色主題、分析自動保存；對局模式、AI Battle Arena、長棋局與手機上的完整版引擎尚未完整測試。
