# 陸軍棋 Stratego (`stratego`) — 專案知識庫

> 最後更新：2026-12-25（v001 初建）

## 🏛️ 第一層：憲法原則（不可動底線）
- 遵守 [二人對戰類共通規範](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md) 全部 9 項強制核對清單，零省略。
- **零洩漏底線**：單人 AI、電腦輔助、`◎ 評估` 與 P2P 觀戰封包在終局前一律嚴格通過 `Engine.sanitizeStateForViewer` 過濾，絕不可讀取或外洩對手未揭露棋種與加密 `nonce`。
- **防作弊底線**：線上 P2P 必用純 JS FIPS 180-4 SHA-256 逐格 Commit-Reveal，單次接戰僅揭露當格證明，終局完整稽核。

## ⭐ 第二層：核心重點與現行決策
- **規則定案**：經典西方 Stratego（10×10 雙湖泊、標準 40 子／快速局 10 子），現代斥候長衝可同一步攻擊、Two-Square Rule 禁連續第 3 次往復。
- **AI 演算法與避坑**：
  - 採用 **Sinkhorn 貝氏機率追蹤 ＋ 3-ply 信念空間 Expecti-Alpha-Beta**（無 naive PIMC 策略融合幻覺）。
  - **關鍵避坑 1（Flag 期望值膨脹）**：未揭露敵子的預期軍旗價值絕不可乘以終局常數 `60000`／`12000`，否則 AI 會把盲撞任何暗棋評為高分；`evalBeliefBoard` 中己方軍旗與敵方暗旗須對稱計為 `1400`，僅對「已揭露軍旗」給 `+60000` 必勝分。
  - **關鍵避坑 2（緊急護旗攔截）**：L6 加入 `flagDefW` 滲透者偵測，當敵子進入我方軍旗距離 ≤ 4 格時高階子主動回防攔截。
  - **關鍵避坑 3（`qr.js` 參數）**：`@paulmillr/qr` 的 `ecc` 選項須傳 `'low' | 'medium' | 'quartile' | 'high'`（非 `'L'`／`'M'`），且須將 `qr.js` 頂端全域常數命名為 `QrEncode`。
  - **關鍵避坑 4（`verify.mjs` 靜態檢查）**：`engine.js`／`app.js` 內避免命名變數 `src =`（會觸發 `offline.html` 的 `/(?:href|src)\s*=/i` 檢查），改用 `sourceState`。

## 📥 第三層：近期討論收件區
- 2026-12-25：確認採經典西方 Stratego、純 JS 單一版達人類天花板、憲法 9 項全保留（含迷霧歷史保護與 P2P 禁單方悔棋）；完成 v001 開發、6 道驗收、L1–L6 校準與雙視窗實機 E2E。
