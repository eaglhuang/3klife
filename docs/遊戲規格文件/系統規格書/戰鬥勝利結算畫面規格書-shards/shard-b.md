# 戰鬥勝利結算畫面規格書（分片索引） — 5–9 戰報折疊與按鈕、資料來源與 API、i18n 鍵、記憶體預算、減少動態

> 這是 `戰鬥勝利結算畫面規格書.md` 的「5–9 戰報折疊與按鈕、資料來源與 API、i18n 鍵、記憶體預算、減少動態」分片。完整索引見 `docs/遊戲規格文件/系統規格書/戰鬥勝利結算畫面規格書.md`。

## 5. 戰報折疊區與按鈕

### 5.1 戰報折疊區

- 位置：獎勵區下方的一條折疊條（收合高 28），文字「▸ 戰報（首功：○○　勝因：○○）」；點開向上展開 ≤120 的浮層，沿用 `ResultDetailSections` 的分區與「戰後紀事」，並可再展開既有「詳細戰報」。
- 首功、勝因文字來自既有戰報產生端，不改產生端。

### 5.2 按鈕

- 「返回首頁」「再來一場」並列，高 ≥48；沿用 `styleBattleDialogButton`。援兵救場等特殊狀態的按鈕規則維持現行（PROG-2-10601），不在本規格改。
- 勝利窗不放「戰術建議」鈕（敗北版才有）。

### 5.3 「全部」格

- 戰利品超過可見格數時，「全部」格開**獲得面板**（`RewardPresenter.show(grants, ctx)`，見獎勵系統 Base 框架規格書 §14），顯示本場所有入帳項目；面板不入帳、只回放已定結果。

## 6. 資料來源與 API

原則：**先入帳、後顯示**（獎勵 Base 規格 §3.4）；畫面只吃 API 回傳的結果，不直接改數值、不寫存檔（`check-api-bypass`）。

### 6.1 資料結構 `battle-victory-result.v1`（結算結果，純資料）

```ts
interface VictoryResultView {
  schema: 'battle-victory-result.v1';
  grantKey: string;              // 例 battle:<battleId>:victory，防重送（冪等）
  outcome: 'win' | 'draw' | 'loss';
  stars: 0 | 1 | 2 | 3;
  starChecks: Array<{ star: 1|2|3; id: string; met: boolean }>;
  exp: Array<{
    generalId: string; role: 'commander' | 'deployed' | 'reserve';
    gained: number; levelBefore: number; levelAfter: number;
    expBefore: number; expAfter: number; expToNext: number;
    mvp: boolean; levelUp: boolean;
  }>;
  loot: Array<{ type: 'currency' | 'item' | 'treasure'; id: string; qty: number; rarity: 'N'|'R'|'SR'|'SSR'|'UR'|'LR'; truncated?: number }>;
  prestige: { fame: number; rankUp?: { generalId: string; titleKey: string };
              cityCaptured?: { cityId: string }; factionShift?: Array<{ factionId: string; delta: number }>;
              worldInfluence: number };
  report: { mvpGeneralId?: string; causeKey?: string; lines: string[] };   // 折疊戰報區
}
```

### 6.2 產生與入帳流程

1. 戰鬥結束事件（既有 `_onBattleEnded`）→ `GameSession` 取統計，呼叫**純函式** `planVictoryResult(stats, config, rng)`（`core/systems/`，不依賴 cc；config 為 `battle-victory-result.json`）。
2. 結果經共通 API 本機 adapter 命令（建議 `battle.settleVictory`，放 `core/api/localserver/`，仿 `RewardCommands.ts`）：以獎勵框架 `RewardBundleDef` 動態套件入帳（糧草、黃金、物品走既有 grant；武將經驗走 EP 入帳）；`grantKey` 重送原樣回傳。
3. 回傳 `VictoryResultView` 給 `ResultPopupComposite` 勝利分支渲染；`toAcquireGrants()` 轉出獲得面板資料（「全部」格用）。
4. 離線／斷線重進：用同一個 `grantKey` 從帳本回放，不重複入帳。
5. 亂數：沿用伺服器持有的 `DeterministicRngSession`（同種子同步數同結果），畫面不擲骰。

### 6.3 欄位來源對照

| 畫面項 | 欄位 | 來源 |
|---|---|---|
| 星數條件 | 戰損率、回合比、陣亡數、主將存活 | 戰場結束統計（`BattleVictoryResolver`／戰績，只讀） |
| 經驗 | 出戰名單、身分、首功 | 戰場 roster（`_settleRosterBattle`）與戰報首功 |
| 戰利品 | 固定與擲骰結果 | `planVictoryResult` ＋ 獎勵框架入帳回傳 |
| 名聲／將階 | 名聲增量、晉升 | `GeneralRankProgress` |
| 城池／勢力 | 奪城、勢力 delta | 戰後世界結算（既有） |
| 戰報 | 首功、勝因、明細行 | 既有戰報產生端與 `ResultDetailSections` |

## 7. i18n 鍵清單（四語系：zh-TW、zh-CN、en、ja）

鍵前綴一律 `ui.result.victory.`；繁中預設文案在 `battle-victory-result.json` 的 `i18n` 區（單元測試守衛：前綴、非空、佔位符成對）。其餘三語由 `ui-i18n-localize` 流程補，英日長度風險在實作卡 8 盤點。

`title`、`title.stars`、`section.exp`、`section.loot`、`section.prestige`、`exp.gain`、`exp.levelup`、`exp.near`、`exp.mvp`、`loot.empty`、`loot.more`、`prestige.fame`、`prestige.rankup`、`prestige.city`、`prestige.faction`、`star.cond.victory`、`star.cond.low_losses`、`star.cond.swift_flawless`、`star.hint`、`report.toggle`、`report.collapse`、`btn.home`、`btn.again`、`btn.skip`、`a11y.stars`。

規則：參數用 `{name}` 佔位；道具名、武將名、城名走既有各自的 i18n 鍵，不在本鍵組重複；畫面不寫死任何中文。

## 8. 手機記憶體預算

- 節點：整個勝利窗節點全部預先建好重用（頭像 4、戰利品 8＋全部 1、星 3、右欄 4 列、折疊條、2 按鈕），演出中不新增節點。
- 紋理：**不新增大圖**。頭像用既有載入器且只載本場出戰者（最多 4＋1 主將）；物品圖示走既有圖集；彩帶用 Graphics／既有白色單色小圖粒子池；星星用既有星圖或向量繪製。
- 粒子上限：預設 36、低階 16、減少動態 0；演出結束立即回收（粒子池歸零）。
- 預算目標（實作卡 10 量測並記錄）：開窗到演出結束，JS 堆與紋理增量合計 ≤ 8 MB；開窗到可點擊 ≤ 0.5 秒；關窗後記憶體回到開窗前 ±1 MB。
- 勝利窗關閉時釋放主將勝利姿勢的額外資源，再回大廳。

## 9. 減少動態與無障礙

- 設定「減少動態效果」開啟：見第 3 章，所有動畫瞬間完成，資訊不減。
- 星星提供文字替代（`a11y.stars`：「N 顆星，滿分三顆」）；升級、稀有、星數**不只靠顏色**表達（升級有文字徽章、稀有度另有發光強度與外框、星有填滿與輪廓差異）。
- 觸控目標 ≥48（星星點擊區 ≥44）；跳過演出＝點任意處。
