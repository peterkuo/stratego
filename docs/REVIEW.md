# 產品評審團審查意見：`stratego`

> 修繕進度：已於 v003 完成 Top 3 與關鍵 Bug 修繕
> 審閱日期：2026-12-26｜審閱模式：多觀點產品評審團（唯讀審閱，未修改任何程式碼）
> 綜合評分：**80 / 100**（🟡 75-89 堪用待打磨）｜美學 84 · 介面合理性 76 · 極簡 75 · 傳播 74 · 護城河 91
> 一句總評：底層貝氏 AI 與 SHA-256 防作弊是頂級精品，但上層控區排擠首屏且藏有暗牌分享變 4 號中士與分享鍵漏房號的實作破口。

---

## 1. 一句總評與五維短評

> **一句總評**：底層是極罕見的「零洩漏貝氏 AI ＋ SHA-256 逐格防作弊 P2P」硬核精品，但上層介面被未過濾的禁用控制項與兩處致命的分享／狀態同步漏洞拖了後腿。

| 評估維度 | 分數 | 一句短評 |
| --- | :---: | --- |
| 🎨 美學質感 | **84** | 暖米白 `#f4f1e8` 與深松綠 `#38574a` 軍棋氛圍溫潤克制、零廉價 emoji，但小螢幕隱藏 `.piece-sub` 後 1/2/3 號特殊棋失去辨識記號。 |
| 🖐️ 介面合理性 | **76** | 雙欄與交接遮蔽幕結構穩健，惟開局擺陣把主鍵 `#btnReadyBattle` 壓出 800px 首屏、右欄與 `#btnNewGame` 搶視覺焦點，且實作藏有 4 處真實狀態漏洞。 |
| ✂️ 80/20 極簡 | **75** | 預填陣型讓首屏可秒開戰很加分，但右欄常駐 `#evalLevelSelect` 與 `#btnAiMove` 等低頻／曖昧控件，且 `.tray-chip`/`.btn-sm` 未達 44px 觸控標準。 |
| 🚀 病毒傳播 | **74** | 4 碼開房、雙 QR Code 與 8 人零洩漏觀戰底子極強，但 `#btnNativeShare` 主鍵竟只傳純首頁網址、且中盤 `#pos=` 分享會讓敵軍全變 4 號中士。 |
| 🛡️ 差異化護城河 | **91** | 純 JS FIPS 180-4 SHA-256 逐格 Commit-Reveal 防作弊加上 Sinkhorn 貝氏 3-ply AI，在免伺服器純靜態網頁棋類裡幾乎找不到第二家。 |
| **綜合評分** | **80** | **🟡 75-89 堪用待打磨** |

---

## 2. 七問直擊

### (1) 賣點是什麼？
- **核心賣點**：一款「不需註冊與伺服器、打開即玩且能防作弊」的西方經典陸軍棋（Stratego）戰術對戰盤——單人能對抗會依「是否移動／鄰近行為」做貝氏推斷的 L1–L6 AI，雙人能靠 4 碼／QR Code 進行零信任 SHA-256 承諾揭露對戰，還內建 8 局名局猜著與殘局擺盤。
- **誰最受益**：想跟朋友低門檻連線來一局「絕對無法偷看暗棋或悔棋探雷」的玩家，以及想練斥候探路、間諜斬元帥、工兵拆雷等不完全資訊戰術的棋友。
- **模糊或待強化處**：進站 3 秒內，介面只看得出是傳統棋盤＋`vs AI`，「逐格 SHA-256 防作弊 P2P」與「貝氏零洩漏 AI」這兩張王牌被深埋在 `#modeDialog` 與 `#helpDialog` 的文字裡，主畫面上完全感受不到它的不可替代性。

### (2) 功能有達到宣稱嗎？（功能核實）
底層規則（`engine.js` 雙湖泊、斥候直線長衝接戰、Two-Square Rule）、貝氏 AI（`ai.js` Sinkhorn 追蹤＋3-ply Expecti-Alpha-Beta＋`opponentLevel` 勝率曲線）與 Commit-Reveal 協定（`pvp.js` 單格證明與終局稽核）**皆為真材實料**，沒有假控件或空殼功能。但逐條核實 `app.js` 與 `engine.js` 的互動接線，發現 **5 個真實 Bug／邊界漏洞**：

1. **【嚴重】中盤分享／匯出後再匯入，敵軍暗棋全部突變成「4 號中士」、軍旗蒸發**
   - 單人對 AI 進行中按 `#shareBtn` 或 `#btnIO` 複製盤面碼／棋譜時，`app.js` 以 `viewer: 'R'` 呼叫 `Engine.encodePosition`，將未揭露藍子全編碼為 `B?`。
   - 然而 `Engine.decodePosition`（`engine.js:832`）把 `'?'` 一律轉成 `rank: '4'`！結果朋友打開 `#pos=...` 連結或玩家按 `#btnImportText` 匯入後，**藍方未揭露的軍旗、地雷、元帥全變成 4 號中士，場上甚至再也沒有藍方軍旗可以奪取**。
2. **【嚴重】`#shareDialog` 主按鈕 `#btnNativeShare` 忽略房間碼與盤面碼**
   - `#shareBtn` 明明把 `?room=ABCD` 或 `#pos=...` 放進 `#shareQrBox` 與 `#shareUrlInput`（`app.js:1632–1641`），但彈窗主強調鍵 `#btnNativeShare`（`app.js:1645`）卻傳入不含參數的 `getCleanBaseUrl()`。使用者在 P2P 房間點「分享本頁」主鍵，朋友收到的卻是空白首頁而非房間邀請。
3. **【中等】P2P 因「無子可動（`no_moves`）」終局時，對手端畫面卡死**
   - 因未揭露敵子在本地以 `rank: '4'` 佔位（`app.js:1111`），當被困方僅剩軍旗與地雷時，只有被困方本地 `applyMove` 偵測到 `no_moves` 並送出 `audit_reveal`；接收端的 `audit_reveal` 處理器（`app.js:1164–1168`）只顯示驗證 Toast，**沒有把 `state.phase` 設為 `'over'` 與宣告勝方**，導致勝方畫面永遠卡在「輪到對手」。
4. **【中等】打譜控鍵與右欄不同步，且 `localPlayerSide` 切換後永遠無法回到紅方**
   - 在打譜模式按右欄 `#btnUndo` / `#btnForward` 並未同步增減 `studyStep`（只有 `#studyPrev` / `#studyNext` 會動 `studyStep`），會直接搞亂「自動播放」與「猜著模式」步序。
   - 在 `#studyPlayFromHere` 或 `#egStart` 輪到藍方執子時會寫入 `localPlayerSide = 'B'`，但 `startNewGame()`（`app.js:375`）**從未重設 `localPlayerSide = Engine.RED` 與 `flipped = false`**，導致之後按 `↺ New Game` 玩家竟被鎖死在棋盤上方的藍方開局。此外 `#egStart` 選藍方先手時也沒有自動 `flipped = true`。
5. **【中等】P2P 按 `↺ New Game` 只重置本地、危險鍵零防呆**
   - 在 P2P 模式按下 `#btnNewGame` 會把本地直接洗回 `setup`（`app.js:1422`），既不通知對手也沒斷線或重賽握手；`#btnResign`（認輸）、`#btnNewGame`（重開）、`#btnClearSetup`（清空佈陣）在手機單手滑動區皆無二次確認。

### (3) 操作方式、任務流程與介面配置合理且最佳化了嗎？
- **桌機 `1280×800` 首屏折線與空白浪費**：
  `.board-frame` 寬高最高 `620px`，加上 `.topbar` 約 `72px`，下方 `#setupPanel`（含 12 顆籌碼與按鈕列約 `180px`）總高約 `872px`，**直接掉出 `1280×800` 筆電首屏外**；玩家一進站會發現「開始對戰 (`#btnReadyBattle`)」和選棋籌碼被切在螢幕底下，右側 `.control-column` 卻大剌剌展示著 `Undo`、`Forward`、`Evaluate`、`Eval Lv.6`、`AI Move`、`Resign` 與空白 `Battle Log` 等 7 個此時根本不能按或用不到的元件。
- **視覺焦點打架**：
  右欄 `.primary-group` 把 `#btnNewGame`（`↺ New Game`）塗上實心主強調色 `.btn-accent`（`#38574a`），開局時與 `#btnReadyBattle` 搶主焦點，對局中又讓「重開洗盤」比「Undo／棋盤操作」更搶眼，極易誤觸。
- **手機 `390×844` 拇指熱區與觸控尺寸**：
  手機單欄版將棋盤置頂、控制區在下，對局中點選與悔棋算順手；但 `style.css` 中 `.btn-sm`（`min-height: 40px`）、`.tray-chip`／`.study-chip`（`38px`）與 `.move-btn`（`36px`）**皆低於設計系統自訂的 `--tap-min: 44px`**，特別是在佈陣時連點 12 顆小籌碼或對戰紀錄時容易點偏；且 `<=440px` 隱藏 `.piece-sub` 後，棋面上只剩 `1`、`2`、`3` 數字，新手根本認不出誰是間諜、斥候、工兵。
- **流程細節卡頓**：
  `#btnAiMove`（`▶ AI Move`）在單人 vs AI 模式中實際上是「幫玩家代走一步最佳步」，但字面寫成「AI 走棋」，語意跟對手的 AI 混淆；同機雙人 `Local 2P` 佈陣時，紅方按開始後緊接著直接進藍方擺陣，缺乏明確交接提示，直到雙方都擺完才出現 `#curtain`。

### (4) KISS 了嗎？最簡了嗎？
- **優點**：無任何教學遮罩、預填標準陣型讓用戶進站 1 秒就能點開戰或直接拖曳微調，這點非常克制。
- **未達最簡之處**：
  1. 右欄常駐 9 顆按鈕＋1 個下拉選單（`#evalLevelSelect` 在「評估關閉」時依然佔去半排寬度，完全可以收進 `#evalBox` 內或預設 Lv.6 收進「？」）。
  2. `#btnAiMove` 與 `#btnResign` 皆屬低頻／輔助性質，卻與高頻的 `Undo`/`Forward`/`Flip` 擠在同一視線高度；`▶ AI Move` 改名為「💡 提示走法 / 代走一手」或只在開啟評估／對局時出現會更直覺。
  3. 「去工程師腔」方面，`2P Computer Assist`、`P2P` 縮寫與 `Eval Lv.6` 對一般棋友稍顯生硬，改為「雙人電腦參謀」、「線上連線對戰」、「局勢評估（特級）」更符合無印直覺語氣。

### (5) 有更好的做法嗎？
1. **情境化控區切換（把 `#setupPanel` 搬進右欄或依 `phase` 切換）**：
   佈陣階段（`phase === 'setup'`）時，把目前棋盤下方的 `#setupPanel`（陣型下拉、隨機、清空、12 棋種籌碼、**唯一實心強調色 `#btnReadyBattle`**）直接放在桌機右欄／手機棋盤下方最順手處，同時**隱藏**對局專用控件（`Undo/Forward/Eval/AI Move/Resign/MoveLog`）！一旦按下「開始對戰」，再平滑切換為對局控制區。這樣 `1280×800` 首屏能完整容納棋盤＋全部擺陣籌碼＋主開始鍵，且徹底消滅首屏控制項過載。
2. **為未知暗棋設計「迷霧狀態保存／分享」二選一**：
   - 若為「單純邀請好友開戰／分享本工具」：直接分享純網址（或 `?variant=quick`）。
   - 若為「分享當前殘局或中盤求教」：因 `R` 端視角本就不知道藍方暗子真實棋種，不該把 `?` 偷換成 `4` 號中士；應明確提供「分享公開局面（含迷霧 `?` 供 AI/好友以盲棋評估或轉入殘局編輯）」——或在 `decodePosition` 保留 `rank: '?'` 唯讀／殘局補齊機制，禁止無旗局面直接開戰，避免靜默破壞規則。

---

## 3. 六大評審犀利點評

- **🎨 美學與視覺總監**：暖米白配深松綠棋盤很有木質桌遊的高級感，也不亂塞 emoji 很加分；但 `<=440px` 手機把 `.piece-sub` 直接 `display: none` 後，`1`、`2`、`3` 與 `4–10` 毫無視覺區分，至少該給間諜（匕首／眼）、斥候（疾風／箭）、工兵（鎬／齒輪）與軍旗／地雷一個極簡 SVG 線條角標。
- **🖐️ 互動／流程與介面合理性審查員**：`#btnNewGame` 掛著實心主色却沒確認框、P2P 按開新局不通知對手、打譜時按右欄 Undo 會弄壞 `studyStep`、切去藍方開局後新局就回不去紅方——這些全都是真實玩家連玩 10 分鐘就會撞上的狀態毛邊。
- **✂️ 80/20 減法極簡師**：開局擺陣時右欄擺滿 6 顆灰掉的對局按鈕跟空白棋譜表，真正的「開始對戰」卻被壓在棋盤下面掉出筆電螢幕，這就是典型的功能堆砌沒做階段收斂；另外 `#evalLevelSelect` 在評估沒開時根本不該出現。
- **🚀 病毒傳播與分享顧問**：你們花了大工夫寫純 JS `@paulmillr/qr` 跟 Commit-Reveal 4 碼房，結果 `#shareDialog` 裡最醒目的藍色主按鈕 `#btnNativeShare` 竟然把 `?room=` 和 `#pos=` 全部砍掉只傳首頁網址！改掉這兩行，邀戰轉化率立刻翻倍。
- **😈 魔鬼代言人**：你宣稱零洩漏、防作弊、支援分享殘局，那我問你：為什麼我單人對 AI 打到一半按「複製盤面碼」或掃分享 QR Code 打開，對面一整排未揭露敵軍會全部變成 4 號中士、連軍旗都不見了？這比不支援中盤分享還可怕，因為它靜默篡改了棋局真相。
- **🎯 領域／目標族群專家**：*(與極簡師衝突)* 極簡師希望把設定收掉，但對 Stratego 核心玩家而言，佈陣籌碼（`10–1, B, F`）與陣型範本就是 Stratego 的靈魂開局，不能刪，反而是「開局時專注給佈陣籌碼、開戰後專注給棋譜與評估」的**階段分離**才能兩全其美；另外雙湖泊與經典變體 AI 強度的確有感，很適合進階棋友。

---

## 4. 🏆 Top 3 最該改的高槓桿升級建議

1. **修復分享連結與暗棋編解碼失真（投入極小 × 爽度與正確性極高）**
   - **位置與做法**：
     - `#btnNativeShare`（`app.js:1645`）：分享 URL 應直接採用 `$('shareUrlInput').value`（已含 `?room=xxxx` 或 `#pos=...`），不要退回死板的 `getCleanBaseUrl()`；另外加一顆文字次鍵「分享首頁連結」或直接預設帶房號／殘局參數。
     - `Engine.decodePosition`（`engine.js:832`）與 `#shareBtn` / `#btnCopyPos`：若對局為單人對 AI 且處於 `playing`，需決定分享的是「完整對局復盤（僅終局或明確勾選公開）」還是「轉為殘局研究（提示 `?` 需補子或保留未知推演）」，**嚴禁靜默把 `?` 全部轉成 `'4'`**。
2. **依階段分離「擺陣區」與「對戰控制區」，拿掉 `#btnNewGame` 假主色（投入小 × 首屏體驗大躍進）**
   - **位置與做法**：
     - `index.html` + `style.css`：將 `#setupPanel` 移入 `.control-column` 頂端（與對戰區的 `.move-group`／`.eval-group`／`.history-panel` 依 `state.phase === 'setup'` 互斥顯示），讓 `1280×800` 桌機首屏零捲動即可同時看見完整棋盤、12 枚棋子籌碼與唯一主強調色 `#btnReadyBattle`。
     - 將 `#btnNewGame` 的 `.btn-accent` 移除改回普通 `.btn-ctl`，為 `#btnNewGame`（對局中）、`#btnResign`、`#btnClearSetup` 加上輕量二次確認（例如按鈕文字切換為「確定認輸？」兩秒內再點生效，免彈窗最省手），並將 `#evalLevelSelect` 移進 `#evalBox` 內（開啟評估才顯示）。
3. **清光狀態機同步漏洞與補齊 44px 觸控／特殊棋辨識（投入小 × 穩定度大提升）**
   - **位置與做法**：
     - `startNewGame()`（`app.js:375`）開頭強制重設 `localPlayerSide = Engine.RED`（`pvp` 除外）與 `flipped = false`；`pvp` 模式按下 `#btnNewGame` 時於進行中提示需先離開或認輸，避免單方洗盤；`audit_reveal` 補齊 `no_moves` 終局判定；`btnUndo`/`btnForward` 在 `mode === 'study'` 改為委託 `#studyPrev`/`#studyNext`。
     - `style.css`：將 `.btn-sm`、`.tray-chip`、`.study-chip`、`.move-btn` 的 `min-height` 全數拉齊至 `var(--tap-min)`（`44px`），並在 `<440px` 手機棋面上為 `1`（間諜）、`2`（斥候）、`3`（工兵）保留極簡符號標記（如 `1✦` / `2⚡` 改用純 SVG 小角標或單字縮寫 `S`/`R`/`M`）。

---

## 5. 💎 最值得保留、千萬別改壞的原亮點

1. **純 JS FIPS 180-4 SHA-256 逐格 Commit-Reveal 與零洩漏過濾鏈（`engine.js` ＋ `pvp.js`）**：接戰僅揭露當格雜湊證明、終局才全盤稽核，搭配最多 8 人的 `sanitizeStateForViewer` 零洩漏觀戰，是本案最高含金量的技術護城河，任何改版都絕不可放寬或繞過。
2. **貝氏信念空間 AI 與 6 道品質閘門（`ai.js` ＋ `AUDIT_REPORT.md`）**：Sinkhorn 機率追蹤、L1–L6 嚴格勝率階梯校準、12/12 突變殺傷與嚴格不偷看暗牌的 `Eval`，讓「◎ 評估」真正具備實戰參考價值。
3. **暖米白＋深松綠無印桌遊美學與極低門檻開局**：零教學遮罩、零外部 CDN 首屏（PeerJS 僅於連線時動態載入）、預填開局陣型與 `localStorage` `schemaVersion: 1` 安全容錯，整套基礎建設非常紮實。

---

## 6. 📋 給開發窗口的討論起手式（精準改版指令）

> 請依優先序檢視並討論以下 4 項高槓桿修補（不更動現有 SHA-256 防作弊與貝氏 AI 核心）：
> 1. **修分享與暗棋編碼**：修正 `#btnNativeShare`（`app.js`）改為分享 `$('shareUrlInput').value`（保留 `?room=` 與 `#pos=`），並修正 `Engine.decodePosition`（`engine.js`）將 `'?'` 靜默變成 `'4'` 的問題（中盤分享應區分「邀戰／殘局補齊」或保留不可直接當一般暗棋開戰的防護，避免軍旗消失）。
> 2. **修狀態殘留與 P2P 邊界**：在 `startNewGame()` 重設 `localPlayerSide = RED` 與 `flipped`；在 `study` 模式讓 `#btnUndo`/`#btnForward` 同步 `studyStep`；補齊 P2P `no_moves` 收到 `audit_reveal` 時的終局狀態同步；阻擋 P2P 進行中單方直接 `btnNewGame` 洗盤。
> 3. **首屏階段收斂與單一視覺焦點**：將 `#setupPanel` 納入右欄並與對戰控制區依 `phase === 'setup'` 互斥切換，確保 `1280×800` 首屏無捲動可見棋盤＋籌碼＋唯一主鍵 `#btnReadyBattle`；移除 `#btnNewGame` 的 `.btn-accent`，將 `#evalLevelSelect` 收進 `#evalBox`，並為 `#btnResign`/`#btnNewGame`/`#btnClearSetup` 加上兩段式防誤觸確認（如點擊一次變「確定？」2 秒內確認）。
> 4. **手機觸控與特殊棋辨識**：把 `.btn-sm`/`.tray-chip`/`.study-chip`/`.move-btn` 統一拉齊至 `min-height: 44px`，並於 `<=440px` 手機盤面替 `1/2/3` 特殊棋種保留極簡文字／角標識別，最後重跑全套 `verify.mjs` 與雙視口 E2E 驗收。
