# 專案交接 — 陸軍棋 Stratego (`stratego`)

## 目標與使用情境
- 建立一款零伺服器、可離線執行的經典西方 **陸軍棋（Stratego）** 二人對戰 Web App（全裝置：桌機雙欄、手機直向單欄）。
- 支援單人對貝氏人類天花板級 AI（Lv.1–Lv.6）、同機雙人（含交接遮蔽幕）、線上 P2P 4 碼開房（純 JS FIPS 180-4 SHA-256 Commit-Reveal 防作弊＋最多 8 人零洩漏觀戰）、經典名局打譜、互動擺殘局與完整存／讀棋譜。

## 使用者已確認的偏好、專案例外及原因
- **規則**：經典西方 Stratego（10×10 雙 2×2 湖泊、標準 40 子與快速局 10 子可選）；間諜(1)主動殺元帥(10)、工兵(3)拆地雷(B)、斥候(2)直線長衝並同一步接戰、Two-Square Rule 禁連續往復第 3 次。
- **AI 引擎**：純 JS 單一輕量版（MIT）——Sinkhorn 貝氏未揭露棋種追蹤＋3-ply 信念空間 Expecti-Alpha-Beta＋行為推斷＋緊急護旗攔截，無須另拆 `*-master`。
- **憲法 9 項清單全數保留（0 省略）**；針對迷霧資訊特性確認兩項安全細節：(1) 對局中回看歷史步與電腦輔助皆嚴格僅依公開＋己方資訊（零洩漏）；(2) 線上 P2P 禁用單方悔棋（防探測暗牌後悔棋）。
- **R053 分享鍵歸類**：屬互動／殘局／開房分享型 App，獨立彎箭頭分享按鈕置於主頁頂列。

## 檔案分工、資料保存、版本與快取機制
- `engine.js`：核心規則、雙湖泊、Two-Square Rule、純 JS FIPS 180-4 SHA-256 Commit-Reveal、`sanitizeStateForViewer` 零洩漏、盤面碼與文字棋譜匯出入。
- `ai.js`：Sinkhorn 貝氏機率追蹤、3-ply 信念空間 Expecti-Alpha-Beta、L1–L6 分級與 `opponentLevel` 評估。
- `classics.js`：8 局經典戰術／殘局／開局／防守研究題庫。
- `pvp.js`：PeerJS WebRTC 4 碼開房、最多 8 人唯讀觀戰、Commit-Reveal 協議與斷線／逾時／認輸區分。
- `qr.js`：純 JS `@paulmillr/qr`（MIT），全域匯出 `QrEncode`（呼叫 `QrEncode(url, 'svg', { ecc: 'low', border: 2 })`）。
- `app.js` / `index.html` / `style.css` / `locales.js`：對齊 `xiangqi` 暖米白＋深松綠介面、18 語系、`localStorage`（前綴 `stratego:`）。
- 版本號：`v001`（`version.js`）；快取：`sw.js` 採 `webapp:<scope>:manual` 與 `browser` 雙快取隔離。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（自動排除 `site.js`、`download.js`、`versions.js`、`pvp.js`），通過 `tools/verify.mjs` 18/18 檢查。
- 授權：MIT License（自製 SVG/PNG 盾牌軍旗圖示，內嵌 `@paulmillr/qr` MIT）。

## 本機預覽、測試、建置及發布指令
```powershell
cd C:\projects\webApp\stratego
node tools/icons.mjs
node tools/offline.mjs
node --test tests/differential.test.mjs tests/invariants.test.mjs tests/tactics.test.mjs tests/p2p.test.mjs tools/verify.mjs
node tests/mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4197 --lan 192.168.1.25
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- **本機 Git**：已初始化獨立儲存庫（分支 `main`，首版提交 `f753259`，`v001`，48 檔，工作區乾淨）。
- **GitHub 遠端與 Pages（暫受限於 GitHub 建倉頻率限制）**：目標 `https://github.com/peterkuo/stratego` / `https://peterkuo.github.io/stratego/`（公開儲存庫、`main` 根目錄 `/`）。因同時間批次新建多個儲存庫觸發 GitHub `createRepository` 頻率限制，待冷卻後執行下列 3 行即可完成推送、啟用 Pages 與同步公開目錄：
  ```powershell
  cd C:\projects\webApp\stratego
  gh repo create peterkuo/stratego --public --source=. --remote=origin --push --description "Anti-cheat Classic Stratego two-player tactical board game with Bayesian AI, SHA-256 commit-reveal P2P, and offline HTML support." --homepage "https://peterkuo.github.io/stratego/"
  gh api -X POST repos/peterkuo/stratego/pages -f "source[branch]=main" -f "source[path]=/"
  cd C:\projects\webApp\webapp-kit; node tools/publish-app.mjs stratego --sync
  ```

## 已測項目與結果、實機待測項目
- 詳見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)：6 道品質驗收全數 PASS、`calibrate-levels.mjs` L1–L6 全綠燈、桌機 `1280×800` 與手機 `390×844` 實機瀏覽器 E2E 全數通過（0 錯誤、0px 溢出、QR `<svg>` 實機渲染 `158.29×158.29px`）。
- 待實機確認：使用者於區網預覽 `http://192.168.1.25:4197` 實際試玩手感與跨裝置 P2P 連線，確認後再行 Git 提交與發布。

## 已知限制與下一步
- 離線單檔 `offline.html` 不含 WebRTC P2P（已自動排除 `pvp.js` 並提示需連網使用）。
- 下一步：等使用者試玩確認並下達「發布」後，執行初次 `git init`／提交、推送 GitHub Pages 與同步 `webApps` 清單。
