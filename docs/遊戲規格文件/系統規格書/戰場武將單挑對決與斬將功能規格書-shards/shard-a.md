# 戰場武將單挑對決與斬將功能規格書（分片索引） — 1–5 設計哲學、發起接受模型、拒絕懲罰、回合結算、介面契約與驗收

> 這是 `戰場武將單挑對決與斬將功能規格書.md` 的「1–5 設計哲學、發起接受模型、拒絕懲罰、回合結算、介面契約與驗收」分片。完整索引見 `docs/遊戲規格文件/系統規格書/戰場武將單挑對決與斬將功能規格書.md`。

<!-- doc_id: doc_spec_1548 -->
# 戰場武將單挑對決與斬將功能規格書 (Battlefield Duel & Execution System)

> **所屬分類**：系統規格書 (System Spec)  
> **關聯總目錄**：[`docs/cross-ref/cross-ref-進度.md (doc_index_0017)`](file:///c:/Users/User/3KLife/docs/cross-ref/cross-ref-進度.md)、[`docs/cross-ref/wbs-progress-inventory-matrix.md (doc_index_1054)`](file:///c:/Users/User/3KLife/docs/cross-ref/wbs-progress-inventory-matrix.md)  
> **對應 WBS 工作包**：`NUM-01`（單挑發起判定）、`NUM-02`（單挑接受判定 score $\ge 0.58$ 與拒絕懲罰）、`NUM-03`（單挑結算戰力影響）  
> **關聯母規格**：[`戰場策略相剋與即時將階晉升功能規格書.md (doc_spec_0309)`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/戰場策略相剋與即時將階晉升功能規格書.md)、[`虎符套裝羈絆與戰場部署調配規格書.md (doc_spec_0313)`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/虎符套裝羈絆與戰場部署調配規格書.md)、[`數值系統.md (doc_data_0001)`](file:///c:/Users/User/3KLife/docs/遊戲規格文件/系統規格書/數值系統.md)  
> **制定版本**：v1.0（權威定案，整併 AI 決策與斬將晉升鏈條）

---

## 1. 系統目標與設計哲學

單挑（Duel）是三國演義中最具戲劇性的武勇對決，也是戰場局勢瞬間逆轉的關鍵樞紐：
1. **臨陣亮劍的高風險博弈**：拒絕單挑有恥辱性的軍心代價，接受則以命相搏。
2. **客觀綜合決策模型**：AI 與玩家依主將生命、部隊兵力與總戰力計算接受分數（`DuelScore`）。
3. **拒絕單挑嚴懲（畏戰懲罰）**：膽怯拒戰導致全軍攻防與主將 HP 減半。
4. **斬將晉升即時閉環**：單挑勝利斬將立刻提供 $+15$ 點即時功業名聲，驅動 `InBattleAscension` 觸發即時升階！

---

## 2. 單挑發起與接受決策模型 (NUM-01 + NUM-02)

### 2.1 接受評分公式 (Duel Score Formula)
$$\text{DuelScore} = 0.45 \times \text{HpRatio} + 0.35 \times \text{SquadRatio} + 0.20 \times \text{PowerRatio} + \text{Jitter}$$
- $\text{HpRatio} = \text{CurrentHP} / \text{MaxHP}$（主將當前生命比，權重 0.45）
- $\text{SquadRatio} = \text{SquadTroops} / \text{MaxTroops}$（分隊現存兵力比，權重 0.35）
- $\text{PowerRatio} = \text{CombatPower} / \text{EnemyPower}$（總體戰力對比，權重 0.20）
- $\text{Jitter} \in [-0.05, +0.05]$（依確定性亂數注入之隨機抖動）

### 2.2 接受閾值 (Thresholds)
- **NORMAL / HARD / HELL 難度**：$\text{Threshold} = 0.58$（分數 $\ge 0.58$ 接受，否則拒絕）。
- **EASY 難度**：$\text{Threshold} = 0.45$（防守方更容易迎戰）。

---

## 3. 拒絕單挑之懲罰機制 (Cowardice Penalty)

防守方若拒絕單挑，全軍士氣崩潰並受到嚴厲戰場懲罰（2026-11-17 使用者裁決：維持程式現況，整場有效、沒有回合期限）：
1. **全軍攻擊與生命減半**：防守方在場全體部隊攻擊力 $-50\%$、生命上限 $-50\%$、當前生命 $-50\%$（至少留 1），持續到本場戰鬥結束。不影響防禦力。
2. **主將受挫懲罰**：主將因軍心渙散與威名掃地，當前生命值扣減 $-50\%$（至少留 1）。
3. **戰場廣播提示**：UI 播報拒絕方「攻擊力與生命力減半」。

---

## 4. 單挑對決回合與勝負結算 (NUM-03)

單挑進入獨立對決演出，雙方輪流交手（普攻、格擋、暴擊、武將戰法），不限回合數（2026-11-17 使用者裁決）：
- **一般戰鬥**：任一方主將生命掉到上限 $20\%$ 以下即落荒而逃，分出勝負、戰鬥繼續；只有一擊直接把生命打到 0 才算斬將。
- **教學戰**：主將生命掉到上限 $50\%$ 即分出勝負，不會被斬；勝方照 4.1 取得獎勵，敗方不套用 4.2 的代價。

### 4.1 勝利方福祉 (Victory Spoils)
- **即時功業名聲**：獲勝主將立刻獲得 $+15$ 點斬將戰功名聲，計入 `InBattleAscension` 晉升門檻。
- **全軍士氣如虹**：勝方全軍士氣拉滿至 $100$，獲得暴擊率 $+15\%$ 加成持續 2 回合。
- **斬將神效**：若單挑中直接擊殺敵將，敵全軍陷入【潰散混亂】，直接喪失當回合行動。
- **斬主將後士氣下降**（使用者 12/05 選擇題裁決「演出加士氣下降」，數值由總 PM 定）：單挑一擊斬殺敵方主將後，剩餘敵軍攻擊力 $-20\%$，持續到本場戰鬥結束；不重複疊加；下一場重置。只套敵軍，移動與勝負判定不變。數值放 `assets/scripts/battle/shared/army-rout.json`。演出：敵兵潰散動作＋【潰散】橫幅（四語系 i18n，排版走相對比例）。
- **待裁決（本段未定案，不擅自處理）**：① 「斬掉」是否含擒獲、敗逃、戰場 HP 打到 0 的主將；② 玩家方主將被斬是否對稱套用；③ 上列「喪失當回合行動」與本裁決是否並存；④ 敵主將被斬時戰鬥即由 checkVictory 結束，本效果當場不會被後續回合觀察到，是否改為戰鬥續行。

### 4.2 戰敗方代價 (Defeat Penalty)
- 若我方主將被斬殺：視同被擒（PROG-2-9140，2026-11-17 裁決），改由擒獲方君主處置，見 `doc_spec_0021` §L；**只有被斬首才進入陣亡結算**，依 `doc_spec_0313` 產出對應品質之傳承虎符卡，其餘結果（投降、關押、釋放）不陣亡。戰場端尚未回報被擒紀錄時，維持舊行為（直接陣亡）。無君主關卡只當一般戰敗，不處罰。
- 若負傷落荒而逃：當前 HP 歸 1，分隊兵力崩潰 $50\%$。

---

## 5. TypeScript 介面契約與驗收

```typescript
export interface DuelScoreInput {
  hpRatio: number;
  squadRatio: number;
  powerRatio: number;
}

export interface DuelResult {
  accepted: boolean;
  score: number;
  winnerGeneralId?: string;
  isKilled?: boolean;
  prestigeGained: number; // 單挑勝 +15
}
```

### 驗收條件 (Acceptance Criteria)
- [ ] **TC-DUEL-01**：決策分數精準依 $0.45\text{HP} + 0.35\text{兵力} + 0.20\text{戰力} \pm 0.05$ 計算。
- [ ] **TC-DUEL-02**：分數 $\ge 0.58$ 接受單挑；拒絕時防守方全軍攻防減半、主將 HP 減半。
- [ ] **TC-DUEL-03**：單挑獲勝精準提供 $+15$ 點功業名聲並推動將階晉升。
- [ ] **TC-DUEL-04**：斬將死亡時正確調用虎符卡產出與陣亡遺書流程。

---
