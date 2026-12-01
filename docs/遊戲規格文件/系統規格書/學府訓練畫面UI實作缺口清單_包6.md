# 學府訓練畫面 UI 實作缺口清單（包 6）

> 狀態：`draft`｜任務：`PROG-2-10508`｜對照基準：`#2954`（包 1 UI 規格）× `#2956`（引擎純邏輯 `origin/master`）
> 說明：本文件為純缺口盤點與任務拆分清單，**不修改引擎數值與實作程式**。

## 一、實作缺口盤點（T1～T5）

| 編號 | 規格項目（#2954） | 引擎現況（#2956） | UI 現況（master） | 實作缺口與檔案 | 驗收截圖要求 |
| --- | --- | --- | --- | --- | --- |
| **T1** | 教官頭像座位（五訓練鈕只顯示當回合 1 位現身教官，空位隱藏） | `state.mentorPresence` 已每回合擲出 1 位（`burstRatePct: 60`） | `academy-session-main.json` 僅文字 `acSessMentors`；`AcademyFlowView.ts` 未讀 `mentorPresence` | 新增 5 個頭像座位節點並綁定 `mentorPresence` | 第 1、3 回合各 1 張，僅見 1 位頭像 |
| **T2** | 好感條（`0/100`，滿 `80` 切 `#FF8C1A`） | `mentor.bond` 已存在 | 僅文字 `ui.academy.flow.sess.mentor_entry`，無進度條 | 新增進度條元件與 `#FF8C1A` 門檻樣式（走主題 Token） | 好感 40 與 82 各 1 張，顏色需區分 |
| **T3** | 師承共鳴光暈（`#FF8C1A` 光暈＋提示條） | `lastTrainMentorEffect` 已回傳 `resonance` | `assets/scripts/ui` 與 `ui-spec` 皆無對應 | 新增光暈節點與 `ui.academy.friendship_ready` 提示條 | 觸發當回合與無觸發各 1 張 |
| **T4** | 12 回合導覽提示（阿米口吻，第一次上學顯示、可略過） | 無 | 無對應節點與劇本控制器 | `AcademyFlowView.ts`、`AcademyFlowController.ts` 新增阿米導覽氣泡 | 第 1、5 回合各 1 張 |
| **T5** | 版面相對比例與四語系鍵值（禁用「AI」「系統」） | — | 僅 `acSessTurn`，缺 `round_progress`、`train_btn.{stat}` 等鍵值 | 改相對比例錨點並補齊 `zh-TW/zh-CN/en/ja` 四語系 | 手機 16:9 與平板 4:3 各 1 張，文字不溢出 |

## 二、規格與引擎數值衝突（待 PM 裁決，不自行擇一）

1. **好感增量不一致**：`#2954` 規格寫「訓練 +12、清談 +8」；`#2956` 引擎設定寫 `bondGain: 5`、`specialtyBondMultiplier: 2`。
2. **設定檔重複**：`#2954` 有 `academy-mentor-bond-config.json`，`#2956` 引擎讀 `academy-mentor-training-config.json`，需定為單一來源（SSOT）。
3. **擅長格對應暫定**：`SKY → int`、`EARTH / PEOPLE → pol` 屬暫定，待 PM 確認。
