# 武將成長循環走查（cloud/v66-r22 4805deed1f）

走法：正式接線的 `services()`（名冊、培育、生育、宿命、教官卡），開 personalSortie、gearDrop、prisonerGear、troopCommand、heirArts。親自出征直接給勝負；學府用測試的 36 回合模擬器跑完，再走真的 `graduateFromAcademy`；退役前直接把年齡改成 62。統軍係數在測試裡暫設 0.05（出貨值全是 0）。跑一條固定種子，做到第二代結業與存讀檔。

## 接得上的
收俘虜（占城、戰場裝備）→ 勸降／招募入隊 → 結緣生子 → 15 歲培育 → 學府結業（評等寫入歷史）→ 出征拿戰功與裝備 → 穿上（`equipGain` 0→9，存檔保留）→ 退役（裝備移給繼承子嗣、產生教官卡）→ 第二代培育、學府（繼承的裝備有算進 `equipGain`）→ 存讀檔一致。

## 斷線

### 1. 培育過的孩子，學府成長在戰場上完全讀不到（最嚴重）
培育是結業前必經（培育結業會掛 `needs-academy`），所以走這條路的孩子都會遇到。

| 同一人（武、智、統、政、魅） | 值 |
|---|---|
| 學府結業寫入 | 230、243、145、500、154 |
| 培育寫入 `prowess`（只練武、統） | 317、7、112、7、0 |
| **戰場實際** | **120、4、56、4、0** |
| 同一人若只看學府那份 | 76、80、48、120、51 |
| 血統計算用（`percentStatOf`） | 120、120、120、120、120（全部頂到上限） |

- 原因：`core/systems/StatLayers.ts:89` 有 `general.prowess` 就一律當培育層；`core/systems/nurture/AcademyGraduation.ts:154-166` 只寫頂層與 `dualLayerStats.prowess`，不動 `general.prowess`。
- 血統全頂：`StatLayers.ts:104`（`nurtureAptitudeOf`）把學府的大數值當天生資質 → `BreedingSystem.ts:193` 遺傳讀到 120。
- 另外（靜態看到、沒實跑）：學府入學起始值讀頂層五維（`ui/core/AcademyFlowController.ts:1174`），培育成長沒帶進去。

**沒附補丁**（怎麼合併兩份是戰鬥數值規則），請裁：
- A（建議）：逐項取兩份較高者。沒有人會比現在弱。
- B：學府結業後只看學府那份。沒練的屬性恢復正常，但重練的那項會變低（本例武 120→76）。
- C：結業時把兩份換算相加寫回。要定公式。

### 2. 當場勸降／招募的俘虜仍屬敵國 → 附補丁
`GameSession.resolvePrisoner` 入隊沒改 `faction`（大牢招降 `persuadeImprisoned` 有改）。影響：子嗣繼承敵國陣營（`BreedingSystem.ts:632`）、夫妻不同陣營計算（`MarriageVitality.ts:248`）、教官卡陣營（`LegacyService.ts:160`）。
`captive-faction-r22.patch`：一行改成 `Faction.Player`＋測試。沒鎖開關；舊存檔已入隊的不回溯。

### 3. 家傳奧義永遠算 0
`battle/shared/TroopCommandInputs.ts:91` 只數帶 `inheritedFromGeneId` 的奧義格，但沒有任何地方寫這個欄位（`core/systems/UltimateSlotUnlock.ts:70-86` 併入時沒帶）。係數目前是 0，畫面評等會受影響。要先定「哪些算家傳」（只算父母傳的？培育覺醒的算不算？），沒附補丁。（靜態看到，走查中沒有擲出奧義。）

## 看到但可能是刻意的（列給你判斷）
- 入隊俘虜（成年、沒有宿命紀錄）不能培育也不能入學（`NurtureService.ts:315-325`、`AcademyFlowController.ts:786`）；所以「俘虜 → 培育」這一步不存在，實際路線是俘虜 → 結緣 → 子嗣。
- 父母的戰功、稱號、學府評等不傳給子嗣。
- 戰功分數 `battleRecord.merit` 不進統軍，只看稱號數 `milestones`；`MeritBadge.ts:40` 的加成只顯示在徽章文字。
- 剛出生的嬰兒可以繼承並「穿著」武器。
- 出陣後體力不足時 `getBattleConfig` 回 null（正常）。

## 沒驗
- 學府因子代代傳承（本次沒擲出因子；既有 AcademyLineageSim 另有覆蓋）。
- 畫面、手動戰場、學府畫面的入學流程（只走資料層）。
- 只跑一條種子線。

## 附補丁的驗證
`captive-faction-r22.patch` 直接套 r22；新測試＋俘虜／牢／女將／生育／兵符／傳承相關 170 套件全綠，型別 0。全套沒跑。
