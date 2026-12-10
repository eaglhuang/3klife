# 教官系統（支援卡）規格（分片索引） — K–M 師友羈絆／好友借用／溢出轉化／MCQ 決策記錄

> 這是 `教官系統（支援卡）.md` 的「K–M 師友羈絆／好友借用／溢出轉化／MCQ 決策記錄」分片。完整索引見 `docs/遊戲規格文件/系統規格書/教官系統（支援卡）.md`。

## K. 師友羈絆系統

> **設計理念**：仿《賽馬娘》的組合事件，鼓勵玩家收集互補的支援卡組合，提升培育多樣性並創造抽卡目標。

### K-1. 羈絆觸發條件

同一場培育中同時放入**指定 2 張支援卡**（羈絆對），且其中一張的**曉蔭情誼** ≥ 一定閾值時，觸發一次性「師友羈絆事件」。

```
// 羈絆觸發判定（每次培育只判定一次，於回合 12 前）
if (session.card_A.template_id ∈ synergy_group.partners &&
    session.card_B.template_id ∈ synergy_group.partners &&
    session.card_A.friendship >= synergy_group.min_friendship):
    trigger_synergy_event(synergy_group.event_id)
```

### K-2. 羈絆效果類型

| 效果 | 說明 |
|---|---|
| 額外靈感率 +20% | 當回合兩張卡的靈感事件觸發率各+20% |
| 額外 TP +30 | 本場培育總 TP +30（一次性） |
| 解鎖隱藏對話 | 觸發兩教官間的特殊對話劇情 |
| 特殊靈感事件 | 只有此羈絆才能觸發的稀有戰法靈感（如「赤壁共謀」） |

### K-3. 預設羈絆對（範例）

| 羈絆名稱 | 卡 A | 卡 B | 觸發效果 |
|---|---|---|---|
| 龍鳳之誼 | SSR 諸葛亮 | SSR 龐統 | 特殊靈感：八陣圖·完整版；對話劇情解鎖 |
| 桃園遺烈 | SSR 關羽 | SSR 張飛 | 額外 TP +50；靈感率 +15% |
| 赤兔共主 | SSR 趙雲 | SSR 呂布 | 靈感率 +25%；隱藏對話 |
| 江東雙璧 | SR 孫策 | SR 周瑜 | 額外 TP +25；江東戰法靈感率 +15% |
| 軍神武聖 | SSR 關羽 | SR 張遼 | 額外 TP +20；靈感率 +10% |

### K-4. Schema
```json
{
  "Synergy_Group_ID": "SYN_ZHAO_ZHUGE_01",
  "Cards": ["SUP_ZHAO_SSR_01", "SUP_ZHUGE_SR_01"],
  "Min_Friendship": 30,
  "Trigger_Round_Limit": 12,
  "Effect": {
    "Type": "INSPIRATION_BONUS",
    "Bonus_Rate": 0.20
  },
  "Event_ID": "SYN_EVT_ZHAO_ZHUGE_01",
  "Flavor_Text": "「此番共事，老夫身旁若有子龍護衛，何愁戰法不傳？」"
}
```

---

## L. 好友借用教官機制

> **設計理念**：降低無課/小課的培育天花板，讓好友的 SSR 教官在借用期發揮價值，強化社交性。

### L-1. 規則

| 規則 | 說明 |
|---|---|
| 每日借用次數 | 每位玩家每日可借入 **1 張**好友教官 |
| 借用來源 | 好友清單中，好友已設定的「展示教官」槽位 |
| 借用上限 | 同一好友的同一張卡在同一天只能借 1 次 |
| 借用期間鎖定 | 被借入的卡在借用中不影響原主（快照機制複製屬性） |
| 原主限制 | 被借出的卡若原主此時正在使用，不影響借用方（快照獨立） |
| 借用回饋 | 被借出後，原主獲得少量「結義點數」×1 |
| 星等繼承 | 借入卡以**當下星等**生效，不繼承突破後效果 |

### L-2. 借用流程（UI 視角）

```
培育編組頁 → 「+ 好友借用」按鈕 → 好友清單（顯示對方教官名稱+星等） 
  → 選擇一張 → 確認 → 進入培育（借用卡佔第 6 教官槽）
```

> **實作狀態（2026-10-26，PROG-2-1138，PR #931）**
> - 借用改在**入學前**的開始頁「＋ 好友借用」進行；借用卡佔第 6 教官槽，以好友**當下星等**參與培育，會觸發靈感與爆發。
> - 入學成功後才寫借用紀錄（每日 1 張、結義點數照舊）；入學後不再能借用。
> - 只帶借用教官也可以入學。
> - 程式對應：`NpcFriendMentor.friendMentorCard`（組好友教官卡）、`NurtureFlowController.setBorrowedMentor`、`LobbyScene._onClickStartBorrow`。

### L-3. Schema
```json
{
  "Borrow_ID": "BRW_20260330_001",
  "Borrower_Player_ID": "P_001",
  "Owner_Player_ID": "P_002",
  "Support_Template": "SUP_ZHAO_SSR_01",
  "Snapshot_Star": 3,
  "Training_Session_ID": "TRN_20260330_A01",
  "Is_Active": true
}
```

### L-4. 學府支援卡來源：借用好友或他玩家武將（12/09 裁定）

> 支援卡來源除轉蛋池外，也可借用**好友或其他玩家**的武將。純邏輯見 `AcademyBorrowedSupport.ts`，數值見 `academy-borrow-rules.json`（建議值，待 PM 校準）。與 L-1～L-3 的好友展示教官槽（MENT-14，每日 1 次）是不同來源，互不取代。

| 規則 | 說明 |
|---|---|
| 借用來源 | 好友或他玩家的武將快照（羈絆、點撥戰法）；不限好友 |
| 不消耗對方 | 借用不消耗、不鎖定、不寫回原主存檔，只給借用者這次學府培育加成 |
| 羈絆上限降級 | 借來的卡羈絆 = min(原值, `bondCap`)，建議 3 |
| 每學年次數 | 每學年最多借 `yearlyBorrowLimit` 次（建議 2），學年 = 18 回合（兩學年共 36 回合，取 ACADEMY_YEAR_TURNS） |
| 同卡冷卻 | 同一原主的同一張武將借用後，隔 `sameCardCooldownTurns` 回合（建議 2，待 PM 校準）才能再借 |
| 點撥戰法 | 最多保留兩招（hintTactics） |
| 卡面倍率 | 固定 `borrowMult`（建議 1），不隨原主武將變動 |
| 擋下順序 | 快照不合法 → 借自己 → 本學年次數已滿 → 同卡冷卻中 |

Schema（借用紀錄，只存借用人端）：
```json
{
  "schema": "academy.borrowLedger.v1",
  "records": [
    { "borrowerId": "P_001", "ownerId": "P_002", "generalId": "GEN_ZHAO_YUN", "turn": 3 }
  ]
}
```

借用卡輸出（可序列化）：`schema: academy.borrowedSupport.v1`、`cardKey: borrowed:<ownerId>:<generalId>`、`bond`、`mult`、`hintTactics`、`borrowedAtTurn`。

> **實作狀態（PROG-2-11479）**：純函式與規則檔已完成，測試 11 案通過（`tests/AcademyBorrowedSupport.test.ts`）。尚未接線：畫面入口、ServiceLoader 載入 `academy-borrow-rules.json`、存檔欄位、與學府培育的支援卡站位對接，待後續卡處理。

**入學卡組轉接（PROG-2-11512）**：純邏輯見 `AcademyBorrowedDeck.ts`，不改 `AcademyBorrowedSupport.ts` 與 `MentorDeck.ts` 簽名。
- 借用卡不占自有 5 格（MentorDeck），放第 6 格；自有格與借用格分開輸出（`academy.enrollDeck.v1`：`ownDeck` 5 格＋`borrowedCard`）。
- 每局最多借 1 張（`ACADEMY_BORROWED_DECK_MAX_PER_RUN`）：超出或 cardKey 重複的借用卡不進可選清單，列為 dropped。
- 借用卡在清單中標記 `borrowed: true`，key 為 cardKey；羈絆再依 `academy-borrow-rules.json` 的 `bondCap` 夾限一次。
- 預設編成只放自有卡（依清單順序前 5 位），第 6 格不自動借用，由玩家選擇。
- 測試 12 案（`tests/AcademyBorrowedDeck.test.ts`）；學年以回合計（12/10 修正：原以季計，`seasonsPerYear` 改為 `turnsPerYear`＝18，對應 PR #3772 兩學年常數）。尚未接線：入學選卡畫面、ServiceLoader、存檔欄位。

---

## M. 溢出轉化系統

> **設計理念**：升星機制回歸純粹——只能靠重複抽到同名支援卡來突破，無碎片庫。滿星（★5）溢出時自動轉化為資源，避免重複卡「白送」的挫敗感，同時提供額外回報誘因（類似《FGO》的龍鱗/聖晶石回饋）。

### M-1. 突破規則

| 操作 | 觸發條件 | 效果 |
|---|---|---|
| 自動突破 | 獲得重複支援卡，Current_Star < 5 | Current_Star +1，播放突破動畫 |
| 溢出轉化 | 獲得重複支援卡，Current_Star == 5（已滿） | 轉化為溢出獎勵（Overflow_Reward） |

> **突破動畫（B5 確認）**：抽到重複卡時直接播放演出動畫（無需玩家選擇），突破完成後顯示新星等與新解鎖效果。

### M-2. 溢出獎勵（Overflow_Reward）

> 滿 ★5 後再抽到同名支援卡，無法繼續突破，改為轉化分配以下獎勵：

| 稀有度 | 溢出獎勵 | 說明 |
|---|---|---|
| SSR | 積分 ×500（點數商店） | 可在點數商店兌換道具/材料 |
| SR | 積分 ×100 | |
| R | 積分 ×20 | |

> 積分商店後續可視收益調整獎勵內容（道具、培育加速令、入學令等）。

### M-3. 溢出觸發流程

```
獲得重複支援卡
  → Current_Star < 5 → 自動突破：Star +1 → 播放突破動畫 → 顯示新解鎖效果
  → Current_Star == 5 → 溢出動畫 → Overflow_Reward 入帳 → Toast：「{CardName} 已滿突破，轉化為積分×{N}」
```

### M-4. Schema
```json
{
  "Support_Card": {
    "Current_Star": 5,
    "Overflow_Reward": {"Type": "Score_Point", "Value": 500}
  },
  "Player_Score_Vault": {
    "Player_ID": "P_001",
    "Score_Points": 3200
  }
}


---
## 🗳 MCQ 決策記錄（Q36）

- **問題**：首位後宮女官/參謀專屬事件
- **衝突說明**：培育期第一個後宮女官/參謀的加成方向尚未確定，不拍板則教官卡設計與UI預告文案無法落位。
- **裁決**：**選項 D** — 選項 D
- **回寫時間**：2026-04-12 11:28
- **來源**：由 `consolidation-doubt-mcq.js rewrite-all` 自動寫入

---


---
## 🗳 MCQ 決策記錄（Q40）

- **問題**：人才職能分流強制性
- **衝突說明**：討論稿 doc_spec_0131 強調「加入即決定武將或教官職能」，但正式規格書(doc_spec_0029)未明定此限制。這涉及人才庫的稀缺度管理，若不拍板，武將資料結構將無法確定是否需要職能互斥標記。
- **裁決**：**選項 C** — 退役切換：生前固定為武將，退休後才可選擇轉為教官（支援卡模式）。
- **回寫時間**：2026-04-12 12:37
- **來源**：由 `consolidation-doubt-mcq.js rewrite-all` 自動寫入

---


---
## 🗳 MCQ 決策記錄（Q48）

- **問題**：培育教官槽位定義
- **衝突說明**：鏡像時空育才系統設計(doc_spec_0157)寫入學時可快照6位教官；養成系統與教官來源定義(doc_spec_0151)又寫培育時有5個教官插槽；現行培育系統規格書(doc_spec_0026)則定義每輪可更換1名教官，計算式也採單一Mentor。三種結構會改變TP累積、支援卡價值、UI編排與教官重複使用限制，若不拍板，教官系統(doc_spec_0027)與培育UI契約無法實作一致。
- **裁決**：**選項 C** — 固定6教官槽（入學快照鎖定）
- **回寫時間**：2026-04-12 12:52
- **來源**：由 `consolidation-doubt-mcq.js rewrite-all` 自動寫入

---


---
## 🗳 MCQ 決策記錄（Q31）

- **問題**：重修代價機制
- **衝突說明**：培育系統規格書討論稿提出重修應有疲勞懲罰，但正式規格書未明定，若不拍板學年結算代碼無法確定重修是否有副作用。
- **裁決**：**選項 B** — 無代價版本（三張成績單純靠運氣，不附加負面因子）
- **回寫時間**：2026-04-12 13:16
- **來源**：由 `consolidation-doubt-mcq.js rewrite-all` 自動寫入

---


---
## 🗳 MCQ 決策記錄（Q32）

- **問題**：戰法提示隨機性保底機制
- **衝突說明**：培育系統正式規格書未定義戰法提示三段事件是否有保底，不拍板則支援卡設計價值與事件觸發代碼無法確定。
- **裁決**：**選項 D** — 世家血脈連動（姓氏匹配支援卡家族，60回合前保證觸發，PT-20%）
- **回寫時間**：2026-04-12 13:16
- **來源**：由 `consolidation-doubt-mcq.js rewrite-all` 自動寫入

---
