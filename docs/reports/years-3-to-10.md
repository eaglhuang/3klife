# 第 3～10 年每季盤點（origin/cloud/stack-1227-b @ 794fd5192d）

注意：8 年 × 4 季＝32 格（題目寫 40 格＝整個十年），下表涵蓋第 3～10 年全部 32 格。
【跑】＝以 `startNewGameWithStarters` 開新局、用服務層連過 40 季（不出戰、不接任務、不結緣、不按畫面）；【碼】＝讀碼推論；沒寫者皆為【碼】。路徑省略 `assets/`，GS＝scripts/core/managers/GameSession.ts，L＝scripts/ui/scenes/LobbyScene.ts。

## 結論
1. 照預設玩（不結緣），第 3～10 年「一次性新鮮事」只有：成長小事 3 則（第 3、4、5 年春）、守城換檔 2 次（第 3、5 年冬）、左慈解鎖（第 5 年）、天下大亂 1 次（第 6 年春，只有一行提示）、趙雲滿 20 可結緣、幼苗滿 15（未證實可用）。第 6 年春之後幾乎全是重複。
2. 有結緣生子的話，第 N 年生的孩子第 N+5 年同季開獎（第 6～10 年），是後半段最主要的新鮮事，但要玩家自己做。
3. 【跑】十年內沒有任何退休或老死（首批老化事件在第 11 年春），開局武將 28～30 歲到第 10 年才約 40 歲。

## 每季固定重複（下表「重複」欄代號）
| 代號 | 內容 | 依據 |
|---|---|---|
|事|武將性格自發事件；天下大勢世界事件（69 種抽）與季報；治理事件每季 10%|GS:9452～9468、12042；data/world-stage/world-event-catalog.json；core/systems/GovernanceEvents.ts:35、52|
|任|任務牆到期結算換新、閒置提案、府庫發薪、入學令 +1|GS:9341、9400、9432 前後（_runMissionSeason）|
|家|春：媒人上門（配偶未滿、每年 2 次）；年末：可能有人提親|core/systems/MatchmakerGuideManager.ts:55；data/family-config.json:5；GS:9495～9498|
|生|逛街、打工、街頭人物（無年份條件，只抽查）；春季節慶 3 種依年份輪流，夏秋冬沒有|scripts/ui/life/LifeFestival.ts:19～30|
|戰|主線 6 關已打完，只剩重打第一關；極限挑戰、名將挑戰賽走現實週／月，不隨遊戲年|L:12578～12592；data/stage-season-schedule.json；core/systems/ExtremeTaskBoard.ts:16|
|冬|年終守城＋頒獎典禮、月旦／年報|core/systems/YearEndDefense.ts:65 附近；L:9115|

## 32 格表（「空」＝沒有新東西；任務、官階、征戰三類在全部 32 格都是「空」，不另列欄）
| 格（年-季） | 格數 | 事件 | 家族 | 學府 | 生活圈 | 守城 | 重複 |
|---|--:|---|---|---|---|---|---|
|3-春|1|空|★成長小事 y3（要有孩子；【跑】幼苗有排入）|空（門檻表寫第 3 年開江東，畫面仍「即將開放」）|空|空|事任家生戰|
|3-冬|1|空|空|空|空|★換二檔敵軍（一次）|事任戰冬|
|4-春|1|空|★成長小事 y4|空（洛陽同上，未接）|空|空|事任家生戰|
|4-冬|1|空|空|空|空|空|事任戰冬|
|5-春|1|★左慈可占卜（年份≥5，一次）|★成長小事 y5（最後一則）|空（隆中同上，未接）|空|空|事任家生戰|
|5-冬|1|空|空|空|空|★換三檔（最後一次換檔）|事任戰冬|
|3、4、5-夏、秋|6|空|空|空|空|空|事任生戰|
|6-春|1|★天下大亂（第 20 季，只跳提示）|★第 1 年春生的孩子開獎→培育→可出戰；★趙雲 20 歲可結緣|空|空|空|事任家生戰|
|6～10-夏、秋|10|空|條件式：該季生子滿 5 年者開獎，否則空|空|空|空|事任生戰|
|6～10-冬|5|空|同上|空|空|空（沿用三檔）|事任戰冬|
|7、8、10-春|3|空|同上（條件式開獎）|空|空|空|事任家生戰|
|9-春|1|空|條件式開獎；幼苗滿 15（7＋0.25×32）|☆幼苗依年齡可入學（未證實）|空|空|事任家生戰|

### 觸發條件與依據
- 成長小事：遊戲年份＝3/4/5 才排入，不看孩子年齡；第 5 年後出生的孩子一則都沒有。data/master/bloodline-y3y5-events.json:6、26、46；core/systems/BloodlineY3Y5Events.ts:222；GS:9493。彈窗已接（L:4991）。【跑】三次都有排入。
- 守城檔位 fromYear 1／3／5：data/year-end-defense.json:4～6。第 7 年起沒有新檔。
- 天下大亂：季數是 20 的倍數（core/systems/EraReset.ts:30、44）；GS:9535～9541 只保留官階，L:3368 只跳一行 toast。EraReset.ts:39 列的領土／外交重置沒看到任何人執行。下一次是第 40 季＝第 11 年春，在範圍外。另有「某勢力領土≥90%」的年度諸侯重組（RivalRiseFall.ts:60），【跑】未驗是否觸發。
- 開獎：≥5 歲且 status=Mystery，每季 +0.25 歲（core/systems/Unveiling.ts、GeneralAging.ts:17）。親生子要 15 歲才能入學＝出生後 15 年，十年內不可能。
- 開局幼苗缺 status，永遠不開獎（core/services/StarterSeedlingService.ts:160～196；【跑】40 季無任何開獎）。及冠彈窗也要求開過獎（core/systems/LineageMilestones.ts:113～121），第 9 年不會有通知。
- 左慈：core/systems/SageFavor.ts:30（或占卜 100 次，SageDivination.ts:50）。龐統為官階 3（通常第 2 年內）。
- 官階：5 階門檻 0/100/260/520/920（data/officer-tiers.json:3～47），檔內註記估計第 2 年到頂。【碼，未實跑任務】→ 第 3 年起官階解鎖全空。
- 年末榜 NPC 分數第 5 年後沿用第 5 年（data/master/year-end-ranking-config.json npcBaseScoreByYear 註記）。
- 家族里程碑 G2～G4、門閥升格要成年後代（core/systems/ClanTier.ts:165～170），十年內大概到不了（推論，未跑）。

## 最便宜的填法（不寫新劇情；工時＝代理實作＋單元測試分鐘，未含實機驗收）
| # | 是什麼 | 證據 | 分 | 裁定 | 能填哪幾格 |
|--|---|---|--:|---|---|
|1|打開季報「市井奇遇二選一」（4 種）|data/season-chronicle-config.json:4 `streetEncounterEnabled:false`；core/systems/SeasonChronicle.ts:81 起|20|要（12/16 刻意關掉，改由街上任務承接）|32 格都可能出，屬重複不是新鮮事|
|2|成長小事改按「孩子出生後第 3/4/5 年」觸發，沿用現有 3 則|BloodlineY3Y5Events.ts:222|60|要（改規格、舊檔）|後生的孩子在 6～10-春有內容（條件式）|
|3|守城加第 4、5 檔（第 7、9 年），複製三檔改敵將與數值|data/year-end-defense.json:4～6；data/encounters.json defense-tier-3|60（不含平衡模擬）|要（難度）|7-冬、9-冬|
|4|武將年度願望（年初三選一、年末結算），資料 9 個、邏輯與選單控制器都寫好，沒人呼叫|data/master/hero-wishes.json；core/systems/HeroWishes.ts；ui/core/HeroWishPickController.ts（無任何 import）|180～240|要（新存檔欄位、獎勵值；各條件有沒有統計來源未查）|每年春（8）＋每年冬（8），每年可選不同願望|
|5|美女大會固定每年秋辦、夏預告；排程邏輯寫好沒人呼叫，才藝資料未接|data/world-stage/beauty-contest-schedule.json（holdSeasonOfYear 3）；core/systems/world/BeautyContestSchedule.ts（無 import）；data/beauty-contest-acts.json note「未接程式」|120～180|要（與現有隨機大會事件怎麼並存）|每年夏＋秋（16）|
|6|君主親征（盟友請援時君主親自來）|core/systems/RoyalExpedition.ts:79（無呼叫）；data/royal-expedition-config.json（結盟≥8 季）|90|要（介面註明暫定）|第 3 年起條件式，任何季；有結盟才看得到|
|7|學府隱藏事件 5 則、奧義事件 3 則打開|data/academy-hidden-events.json:4、academy-secret-grant-events.json:4 `enabled:false`|30～60|要（PM 數值；奧義還要入學時開 secretEvents）|不綁年季；只在送人入學時有|
|8|學府另外四所開放（第 2～5 年＋名聲＋屆數）|data/academy-school-unlock.json；ui/core/AcademyFlowView.ts:342；ui/core/AcademySchoolSelectView.ts（無 import）|300 以上（粗估，特色玩法接線未查）|要（現行裁決只開潁川）|3、4、5-春各一次性|

建議順序：先 3、2（便宜且直接補後半空格），再 4（覆蓋最廣、每年有選擇）。1 只增加重複量。
不建議：給幼苗補 status（會讓它第 1 年就開獎，反而不補後半）。hero-requests.json（26 件煩惱）只有資料、註明尚未接程式，接起來不便宜。

## 未查與限制
- 沒開畫面；「有彈窗／有入口」只代表程式有呼叫。
- 【跑】沒有出戰、任務、結緣、結盟，所以敵襲、任務、開獎、官階升級都沒驗到；結緣開獎時點沿用 B 線 feature-completeness.md 的實跑結果，未重跑。
- B 線三份報告只抽查到：幼苗不開獎（本次重現）、五所學府只開一所（讀碼確認）。street-empty-slots 談的是第一週台詞密度，與本題無關，數字未覆核。
- 生活圈其他玩法（技能、交情、買賣）沒逐一查年份條件；市集／做菜／工坊打工三個開關也是關的（data/life-market-trade.json、life-cooking-shop.json、life-workshop-labor.json），屬隨時可玩內容，不綁年季。
