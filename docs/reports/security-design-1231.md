# 治安設計試算（1231）

## 現況
- 治安只出現在出巡的州郡數值（OutingWriteback.ts:11、15、107，冷落判定 :88 讀它）。存檔沒有治安欄位；出巡寫回只入民心（LobbyScene.ts:3093-3100），治安增減被丟掉。CityEconomy.ts:135 寫死 security:0。CityProfile 的 baseStability 只做資料驗證（CityProfile.ts:146），玩法不讀。
- 沒有民變判定。world-event 的 unrest 是他國季事件（world-event-catalog.json 4 筆），玩家只會被扣民心 −1。RivalHegemony.ts:48 的 shouldApplyRebellionPressure 沒有呼叫者（死碼）。
- 為何不會變：治安沒存；唯一會動的是民心。季末糧足 +3（GameSession.ts:9987-9989），戰敗 −3（BattleAftermath.ts:41、137）。驅動 10 年，民心在第 5 年起釘在 100；缺糧門檻 food<50（SortieDeploy.ts:87）從未觸發（糧草 300→7856）。重稅沒有系統（SeasonModifiers.ts:13 寫明尚未接線）。

## 三案（只用民心、守軍、糧草、既有 內政 任務）
| 案 | 規則（一句話） | 十年民變中位數 | 0 次 | 1～3 次 | 4 次以上 |
|---|---|---|---|---|---|
| 現行 | 民心：糧足 +3、缺糧 −5、戰敗 −3，無民變 | 0 | 100% | 0% | 0% |
| A 守軍空虛扣分 | 現行上，季末守軍<1500 再 −4；民心<60 擲骰民變（最高 50%，一年最多一次） | 0 | 98% | 2% | 0% |
| B 巡察才回補 | 同 A，但糧足的 +3 只在「市集巡察」（內政 commerce）那季才給 | 1 | 45% | 52% | 3% |
| C 缺糧／重稅 | 未模擬：驅動軌跡 0 季缺糧，程式沒有重稅操作 | — | — | — | — |

- B 的首次民變中位數是第 2 年。
- 玩家看到的原因文字（新增字串，不是新存檔欄位）：A「守軍只剩 {n} 人，城中無兵可守，民心跌到 {m}，民變。」B「市集無人巡察，民心不再回升（{m}），民變。」沿用既有 season_show.parade.unrest「{city}民變，人心不安」。

## 要改的檔（B 案）
- assets/scripts/core/systems/CityEconomy.ts：加民變判定純函式（機率、一年一次）。
- assets/scripts/core/managers/GameSession.ts：_settleCityEconomySeason（:9986）加巡察條件；季末呼叫點 :10278 接民變判定。
- assets/resources/i18n 四語：兩句原因文字。
- tests：民變判定與巡察回補的單元測試。
- 存檔：不需新欄位（民心、守軍、domesticLog 都已存）。

## 建議
推薦 B（門檻 60，一年最多一次）。風險：首年靠農田、不巡察，民心停在 60 附近，第 2 年就可能民變。建議首年（firstYearRework）免民變，或先用 55（1～3 次只有 29%）。數字是暫定。

## 假設與限制
- 玩家行為：只有一條軌跡（TenYearPlayDriver，10 年、預設種子 20261227）。多種子（500 次）只換民變擲骰，沒換軌跡。
- 「市集巡察」以軌跡中的 內政:commerce 代替（假設對應 DOM_COMMERCE_01）。
- 民變後果只扣民心 −10，人口 −3% 未追蹤；軌跡不隨玩家反應改變。
- 戰敗每季只扣一次 −3（軌跡 Y9S4 兩場敗仗只扣一次，未查明原因）。第一季不結算。
- 民變判定與三案規則是本次試算的假設，遊戲裡不存在。
- 重跑：`GAME_ROOT=<含 assets 的工作樹> TRACE=<TEN_OUT 的 JSON> node -r ts-node/register/transpile-only tools_node/cloud-sim/security-sim.ts`；REVOLT_LINE、COOLDOWN、SEEDS 可用環境變數改。
