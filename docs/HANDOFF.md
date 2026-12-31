# 專案交接 — 陸軍棋 Stratego (`stratego`)

## 目標與使用情境
- 建立一款零伺服器、可離線執行的經典西方 **陸軍棋（Stratego）** 二人對戰 Web App（全裝置：桌機雙欄、手機直向單欄）。
- 支援單人對貝氏人類天花板級 AI（Lv.1–Lv.6）、同機雙人（含交接遮蔽幕）、線上 P2P 4 碼開房（純 JS FIPS 180-4 SHA-256 Commit-Reveal 防作弊＋最多 8 人零洩漏觀戰）、經典名局打譜、互動擺殘局與完整存／讀棋譜。

## 使用者已確認的偏好、專案例外及原因
- **規則**：經典西方 Stratego（10×10 雙 2×2 湖泊、標準 40 子與快速局 10 子可選）；間諜(1)主動殺元帥(10)、工兵(3)拆地雷(B)、斥候(2)直線長衝並同一步接戰、Two-Square Rule 禁連續往復第 3 次。
- **AI 引擎**：純 JS 單一輕量版（MIT）——Sinkhorn 貝氏未揭露棋種追蹤＋3-ply 信念空間 Expecti-Alpha-Beta＋行為推斷＋緊急護旗攔截，無須另拆 `*-master`。
- **憲法 9 項清單全數保留（0 省略）**；針對迷霧資訊特性確認兩項安全細節：(1) 對局中回看歷史步與電腦輔助皆嚴格僅依公開＋己方資訊（零洩漏）；(2) 線上 P2P 禁用單方悔棋（防探測暗牌後悔棋）。
- **R053 分享鍵歸類**：屬互動／殘局／開房分享型 App，獨立彎箭頭分享按鈕置於主頁頂列，點擊開啟含 QR Code 的 `#shareDialog`，並提供主按鈕「分享本頁」優先呼叫 `navigator.share`、不支援時降級複製乾淨正式網址（不含私密 hash/query）並顯示 1.8s 淡出 Toast。

## 檔案分工、資料保存、版本與快取機制
- `engine.js`：核心規則、雙湖泊、Two-Square Rule、純 JS FIPS 180-4 SHA-256 Commit-Reveal、`sanitizeStateForViewer` 零洩漏、盤面碼與文字棋譜匯出入。
- `ai.js`：Sinkhorn 貝氏機率追蹤、3-ply 信念空間 Expecti-Alpha-Beta、L1–L6 分級與 `opponentLevel` 評估。
- `classics.js`：8 局經典戰術／殘局／開局／防守研究題庫。
- `pvp.js`：PeerJS WebRTC 4 碼開房、最多 8 人唯讀觀戰、Commit-Reveal 協議與斷線／逾時／認輸區分（僅於使用者開啟線上 P2P 時動態載入 PeerJS CDN，首屏與 `offline.html` 零外部依賴）。
- `qr.js`：純 JS `@paulmillr/qr`（MIT），全域匯出 `QrEncode`（呼叫 `QrEncode(url, 'svg', { ecc: 'low', border: 2 })`）。
- `app.js` / `index.html` / `style.css` / `locales.js`：對齊 `xiangqi` 暖米白＋深松綠介面、共用 CSS Design Tokens（`--bg`/`--surface`/`--ink`/`--accent`/`--line`/`--radius`/`--tap-min: 44px`）、`:focus-visible`、`prefers-reduced-motion`、Open Graph meta、18 語系（含新增 5 個 R053/錯誤提示鍵）、`localStorage`（前綴 `stratego:`，帶 `schemaVersion: 1` 與 `try/catch` 安全降級）、全域 `error`/`unhandledrejection` 逃生出口（`#errorBanner`）、`Esc`/`?`/`Ctrl/⌘+S` 快捷鍵。
- 版本號：`v003`（`version.js`）；歷史封存：`history/v001.html`（自 commit `f75325968e2b21201bb312d5787907de87249c16` 封存）；快取：`sw.js` 採 `webapp:<scope>:manual` 與 `browser` 雙快取隔離。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（自動排除 `site.js`、`download.js`、`versions.js`、`pvp.js`），通過 `tools/verify.mjs` 18/18 檢查。
- 授權：MIT License（自製 SVG/PNG 盾牌軍旗圖示，內嵌 `@paulmillr/qr` MIT）。

## 本次更新的通用偏好與範本同步狀態（R2, `2026-12-25`）
- 依 `webapp-kit` `d6540e5` 完成升級：四層 `docs/KNOWLEDGE.md`（≤ 150 行）、`localStorage` `schemaVersion: 1` 安全包裝、全域錯誤逃生出口 `#errorBanner`、共用 CSS Design Tokens 與 `≥ 44×44px` 觸控目標、`:focus-visible`、`prefers-reduced-motion`、Open Graph meta、1.8s 淡出 Toast、`Esc`/`?` 快捷鍵、R053 系統分享與降級複製乾淨網址、`.github/workflows/verify.yml` CI（含 `CALIBRATE_GAMES: "30"`）。
- 同步修復 3 個真實 Bug：(1) `file://` 下分享連結與 QR Code 變成 `null/...` 壞網址（改用 `getCleanBaseUrl()` 回退正式網址）；(2) `btnUndo`/`btnForward`/`btnResign`/`egStart`/`btnImportText` 後未 `saveLocalState()` 導致重整復活舊局；(3) 拖曳旗子至棋盤外放開殘留 `dragFromSq`（`pointerup`/`pointercancel` 移至 `document`）。
- 未修改 `webApps` 公開清單（交由協調者統一批次同步）。

## 本機預覽、測試、建置及發布指令
```powershell
cd C:\projects\webApp\stratego
node tools/icons.mjs
node tools/offline.mjs
node --test tests/differential.test.mjs tests/invariants.test.mjs tests/tactics.test.mjs tests/p2p.test.mjs tools/verify.mjs
node tests/mutation.mjs
$env:CALIBRATE_GAMES='30'; node tools/calibrate-levels.mjs
node tools/preview.mjs 4197 --lan 192.168.1.25
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- **本機 Git**：獨立儲存庫（分支 `main`，`v001` 首版提交 `f753259`，`v002` 本輪 R2 升級提交見 `git log -1`）。
- **GitHub 遠端與 Pages**：目標 `https://github.com/peterkuo/stratego` / `https://peterkuo.github.io/stratego/`（公開儲存庫、`main` 根目錄 `/`）。詳見實際推送結果（若遇 GitHub 建倉頻率限制則留待冷卻後執行 `gh repo create` 與 Pages 啟用）。

## 已測項目與結果、實機待測項目
- **靜態與單元驗證**：`30/30 PASS`（差分 2,000 局、不變量與對稱、戰術與零洩漏、P2P SHA-256 防作弊、`tools/verify.mjs` 18/18 含 `history/v001.html` 隔離驗證）。
- **突變測試**：`tests/mutation.mjs` **12/12 KILLED (100.0%)**。
- **L1–L6 校準（`CALIBRATE_GAMES=30`）**：全數 PASS（戰術 16/16、決定性 PASS、相鄰勝率 65.0%–83.3%、P95 ≤ 5.4ms、Eval `opponentLevel` vs Lv.1 `78.9%` vs Lv.6 `57.2%`）。
- **無頭瀏覽器 E2E（Edge CDP）**：桌機 `1280×800` 與手機 `390×844` 全 PASS——0 `console.error`/0 `pageerror`/0 失敗請求/0 外部 CDN 請求、0px 水平溢位、5 大按鍵皆 ≥ 44×44px、`#shareQrBox svg` `158×158px`、R053 降級複製乾淨正式網址 + 1.8s Toast、`Esc`/`?` 快捷鍵、`#versions` 載入 `v001`、`localStorage` `schemaVersion: 1` 重整還原與損毀 JSON 安全降級、`#errorBanner` 顯示/關閉、以及 `file://` `offline.html` 分享網址正確性皆通過。
- **待實機確認**：真實手機觸控手感、跨裝置 P2P 連線與線上 Pages 部署後實測。

## 已知限制與下一步
- 離線單檔 `offline.html` 不含 WebRTC P2P（已自動排除 `pvp.js` 並提示需連網使用）；線上 P2P 開房時動態載入 PeerJS CDN。
- 下一步：若遠端已建立並完成 Pages 部署，待協調者批次同步 `webApps` 公開清單；若尚未建立遠端（`remote_pending`），冷卻後建立 `peterkuo/stratego`、推送並啟用 Pages。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/stratego](https://github.com/peterkuo/stratego)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/stratego/](https://peterkuo.github.io/stratego/)（`main` / `/` 已啟用）
- **交付版本**：`v002`（程式提交 `0714ae8db3f635c18522a524e55339fc0536e306`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## Wave 2 棋類修繕對齊紀錄 (v004, `2026-12-27`)
- **對齊範圍**：`R105`/`R143`、`R100`、`R110`/`R169`、`R111`/`R168`、`R163` 護眼配色＋零擠移勝率條 `#evalBar`（既有 `armOrConfirm` 2.5s 防誤觸與 `touch-action: none` 拖曳保留）。
- **核心異動**：
  1. `style.css`：補齊全域 `[hidden] { display: none !important; }`、R163 色票樣式與深色模式高對比覆寫（含 `--accent-ink`、棋盤亮度 `0.93`）、`#evalBar` 零擠移細長勝率條；手機 `390×844` `.topbar` 收斂單行（`91px → 51px`）。
  2. `index.html`：`<select id="language">` 移入 `#helpDialog` 頂端；`#helpDialog` 移為第一個 `<dialog>`；`#otherApps` 補靜態 `href="https://peterkuo.github.io/webApps/"`（置於 `<!-- web:install -->` 外、`offline.html` 保留）；偏好區補 6 組校準色票＋自訂 `<input type="color" id="bgColorPicker">`；`.board-frame` 補 `#evalBar`。
  3. `app.js` / `locales.js`：實作 R163 `BG_PRESETS`＋亮度推導＋持久化至 `stratego:bg:v1`（18 語系補 8 個 key）；`refreshEvaluation()` 同步更新 `#evalBar`；`tools/verify.mjs` 與 `tools/history.mjs` 比照金絲雀 `xiangqi` 精確白名單放行 `href="https://peterkuo.github.io/webApps/"`。
- **驗收結果（`v004`）**：`offline.html` 重建 PASS、31/31 tests PASS（含 2,000 局差分／不變量／P2P 防作弊／`verify.mjs`）、`stability-lint` 0 error / 0 warn、`stability-smoke` 8/8 gates PASS、無頭 Edge CDP（`390×844` / `de` / `ar` / `1280×800` / `file://` `offline.html`）0 錯誤、0px 溢位、`.topbar` `51px`、R163 深色與自訂 `#112233` 實測生效。

## 審查修繕紀錄（v003, `2026-12-26`）
- 依 `docs/REVIEW.md` 完成全部 5 項關鍵 Bug 與 Top 3 高槓桿升級：
  1. **暗棋編解碼與分享連結修復**：`Engine.decodePosition` 不再把未知暗棋 `'?'` 靜默轉成 `'4'`，改保留 `rank: null` 與 `hasHiddenUnknowns: true`（新增 Gate 2e 單元測試）；匯入含 `?` 局面自動導向殘局編輯並提示補齊棋種；`#shareBtn` 僅於完全公開局面帶 `#pos=`，且 `#btnNativeShare` 改採 `$('shareUrlInput').value` 完整保留 `?room=` 與 `#pos=`。
  2. **階段分離與單一視覺焦點**：將 `#setupPanel` 移入右欄並與對戰控制區依 `phase === 'setup'` 互斥切換（`1280×800` 首屏無捲動可見完整棋盤＋籌碼＋唯一實心主鍵 `#btnReadyBattle`）；移除 `#btnNewGame` 假主色 `.btn-accent`；將 `#evalLevelSelect` 收進 `#evalBox`；為 `#btnResign`、`#btnNewGame`（對局中）、`#btnClearSetup` 加上 2.5 秒兩段式防誤觸確認（R099）。
  3. **狀態機同步與手機 44px／特殊棋辨識**：`startNewGame()` 重設 `localPlayerSide = RED` 與 `flipped = false`；`#egStart` 依先手翻轉棋盤並阻擋含 `?` 開戰；打譜模式 `#btnUndo`/`#btnForward` 同步 `studyStep`；補齊 P2P `audit_reveal` 的 `no_moves` 終局同步與暗子還原；阻擋 P2P 進行中單方 `#btnNewGame` 洗盤；補齊 18 語系 3 個新鍵值；將 `.btn-sm`/`.tray-chip`/`.study-chip`/`.move-btn` 統一拉齊至 `44px`，並於 `<=440px` 保留 `1/2/3` 特殊兵種標籤與底邊識別線。
- **驗證結果**：重編 `offline.html` 後，全套單元與規格驗證 `31/31 PASS`、`stability-lint stratego` `0 error(s), 0 warn(s)`、`stability-smoke stratego` `5/5 gates PASS`。

## v005 回歸檢查

切桌時撤銷單人 AI，防止舊局干預新局。R252 檢查局面與控制權，保留正常單人回合。

## 2026-12-29 · wave2 STRATEGO-P1-001

同機紅方就緒先遮陣，藍方確認後才顯示部署。保留開戰交接。 Chrome 桌機及手機尺寸離線檔、專案測試 18 項通過，靜態檢查無新增錯誤或警告。v006 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v006

已處理 moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 18 項及 strict 通過。沿用本機候選，未提交、未發布。
