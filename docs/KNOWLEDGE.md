# stratego 專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `stratego` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後建議 ≤ 150 行，不抄錄全域共通規範）。完整規則見 `../webapp-kit/docs/KNOWLEDGE.md`。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 打造零伺服器、可離線執行的經典西方 **陸軍棋（Stratego）** 二人對戰 Web App，結合防作弊 SHA-256 Commit-Reveal P2P 與零洩漏貝氏 AI，帶來完整對齊象棋母版的戰術體驗。

### 🏛️ 不可動憲法原則
- 遵守 [二人對戰類共通規範](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md) 全部強制核對清單，零省略。
- **零洩漏底線**：單人 AI、電腦輔助、`◎ 評估` 與 P2P 觀戰封包在終局前一律嚴格通過 `Engine.sanitizeStateForViewer` 過濾，絕不可讀取或外洩對手未揭露棋種與加密 `nonce`。
- **防作弊底線**：線上 P2P 必用純 JS FIPS 180-4 SHA-256 逐格 Commit-Reveal，單次接戰僅揭露當格證明，終局完整稽核；線上禁用單方悔棋（防探測暗牌）。
- **純 JS 輕量單一版**：MIT 授權，無須另拆 `*-master` WASM 版本。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- （目前無額外專案專屬原話摘錄；原則依共通規範與棋類憲法執行。）

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

> 專門用白話記錄「AI 知道、但真人未必清楚」的平台限制、隱藏假設、技術取捨代價與未來升級選項，供使用者隨時據以下決定。

- `2026-12-25`｜離線單檔與 P2P 取捨｜`offline.html` 故意排除 `pvp.js`，且 WebRTC 需連網才載入 PeerJS CDN（`unpkg.com/peerjs@1.5.4`）；首屏與離線模式皆零外部 CDN 請求，不影響單人／同機／打譜／殘局｜未來若要徹底消除 P2P 外部依賴，可考慮將 PeerJS 精簡版內嵌為本地檔案。
- `2026-12-25`｜`history.mjs` 儲存隔離正規規則｜封存歷史版本時，工具只允許三種固定呼叫形式（`getItem`/`setItem`/`removeItem`）加前綴隔離，且禁止 `offline.html` 出現 `location.reload`、`fetch(`、`href=`/`src=` 等字樣，連註解都不可寫到｜改動 `app.js` 後務必跑 `node --test tools/verify.mjs` 把關。
- `2026-12-25`｜AI 校準局數與雜訊｜`tools/calibrate-levels.mjs` 預設 20 局時 `Lv.6 vs Lv.5` 偶爾落於 62.5%，採 `CALIBRATE_GAMES=30` 時固定 65.0%（五對皆通過 65%–92% 門檻），CI 已明定 `CALIBRATE_GAMES: "30"`｜未來若調整 AI 權重，須重新跑 30 局校準並檢視 `Lv.5` 與 `Lv.6` 間距。
- `2026-12-25`｜R053 分享與棋類憲法兼顧｜頂列彎箭頭保持開啟含 QR Code 的 `#shareDialog`（支援盤面碼與房間連結），彈窗內新增主鍵「分享本頁」優先呼叫 `navigator.share`，不支援時降級複製乾淨正式網址（不含私密 hash/query）並顯示 1.8s 淡出 Toast。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- `2026-12-25`｜規則定案｜經典西方 Stratego（10×10 雙 2×2 湖泊、標準 40 子／快速局 10 子），現代斥候長衝可同一步攻擊、Two-Square Rule 禁連續第 3 次往復。
- `2026-12-25`｜AI 演算法｜Sinkhorn 貝氏機率追蹤 ＋ 3-ply 信念空間 Expecti-Alpha-Beta（避免 naive PIMC 策略融合幻覺）。
- `2026-12-25`｜R2 規範升級 (`v002`)｜補齊 `schemaVersion: 1` 安全儲存包裝、全域錯誤逃生出口 `#errorBanner`（使用 `history.go(0)` 重整以相容 `verify.mjs`）、共用 CSS Design Tokens（`--line`/`--radius`/`--tap-min: 44px`）、`:focus-visible`、`prefers-reduced-motion`、Open Graph meta、`Esc`/`?` 快捷鍵、R053 系統分享與 `.github/workflows/verify.yml` CI；封存 `v001`（`f753259`）至 `history/v001.html`。

### 踩坑與解法（防重踩）
- `2026-12-25`｜Flag 期望值膨脹｜未揭露敵子預期軍旗價值不可乘終局常數 `60000`/`12000`，否則 AI 盲撞暗棋；`evalBeliefBoard` 中雙方暗旗對稱計 `1400`，僅「已揭露軍旗」給 `+60000`。
- `2026-12-25`｜緊急護旗攔截｜L6 加入 `flagDefW` 滲透者偵測，敵子距我方軍旗 ≤ 4 格時高階子主動回防。
- `2026-12-25`｜`qr.js` 參數｜`@paulmillr/qr` 的 `ecc` 選項須傳 `'low'|'medium'|'quartile'|'high'`（非 `'L'`/`'M'`），頂端全域常數須命名為 `QrEncode`。
- `2026-12-25`｜`verify.mjs` `src=` 靜態掃描｜`engine.js`/`app.js` 避免命名變數 `src =`，改用 `sourceState`。
- `2026-12-25`｜`file://` 分享連結壞網址與狀態殘留｜`location.origin` 在 `file://` 下為 `'null'`，改用 `getCleanBaseUrl()` 回退至 `https://peterkuo.github.io/stratego/`；補上 `btnUndo`/`btnForward`/`btnResign`/`egStart`/`btnImportText` 後的 `saveLocalState()`，避免重整後復活舊局；`pointerup`/`pointercancel` 移至 `document` 防止拖出棋盤殘留狀態。

## 📥 第四層：近期討論收件區（待壓縮）

- （目前無待壓縮項目）
