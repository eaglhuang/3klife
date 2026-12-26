# 「要趁早有孩子」的關心話（基準 origin/cloud/stack-1227-b，只讀碼）

## 時限查證
- 受孕當下入冊 0 歲，每季 +0.25（GeneralAging.ts:17、117），滿 5 歲開獎（Unveiling.ts:22、132）＝受孕後 20 季。
- 培育季每三季輪一次（GameClock.ts:26-30、107）。十年內最後可培育的是第 10 年第 3 季，故最晚第 5 年第 3 季受孕（與 B-intel feature-completeness.md 相符）。
- 受孕有機率，所以催促要留餘裕。這是「親生子十年內能出戰」的時限；學府路徑（15 歲）十年到不了。

## 候選（代號 A/B/C；條件中的年季只給程式用，不上畫面）
| | 說話人 | 台詞 | 出現條件（皆只出一次） |
|---|---|---|---|
| A | 街坊大娘 | 府上還沒聽見娃兒哭聲呢，我都替您惦記著。 | 第 2 年春起到第 3 年冬；有配偶、無子嗣、無人待產 |
| B | 族中長輩 | 孩子要趁早生養，大了才趕得上替您分憂。 | 第 4 年春到第 5 年春；有配偶、無子嗣、無人待產（之後留兩季可受孕） |
| C | 鄰家老翁 | 早些成個家、添個丁，往後也好有人幫襯。 | 第 2 年春到第 4 年冬；無配偶、無子嗣 |
- 第 5 年第 3 季後不再出（來不及，催了只添堵）。第 1 年不出（first-two-years-flow 建議第一年不跑媒人）。

## 可用欄位
- 年季：session.gameTime.currentYear／currentSeason／totalSeasonsElapsed。
- 配偶：GameSession.spouseIds()（:2259）。開局紅顏算不算配偶：未查，接線前要確認。
- 待產：pregnancySeasonsLeft > 0（GameSession.ts:4294 _pregnantMothers）。
- 子嗣：沒有現成 hasChild；用名冊 motherId 屬我方配偶／紅顏者判定（義子、開局幼苗不算）。
- 里程碑 milestoneStage（:5036）是功能揭露用，與生子無關，不建議用。
- 「只出一次」要新增存檔旗標（比照 matchmakerFirstVisitDone，:1326、11582、11646）。

## 掛點與工時（估改碼加單測，不含翻譯）
| 掛點 | 檔:行（assets/scripts/） | 分鐘 | 評 |
|---|---|---|---|
| 大廳侍從引導泡泡（媒人同一條） | core/systems/MatchmakerGuideManager.ts:43；core/managers/GameSession.ts:9501；ui/scenes/LobbyScene.ts:7650、7659 | 90 | 主動看得到；話要由侍從轉述；按鈕可直接開媒人 |
| 只換春季媒人詞（僅 C） | MatchmakerGuideManager.ts:33、54-62 | 45 | 最省；A、B 掛不上 |
| 道場頁空子嗣提示 | core/systems/LineageHouseModel.ts:104；i18n/zh-TW.json:4972 | 40 | 要玩家自己點進去才看得到 |
| 街頭路人（茶館段有 elder） | core/dialogue/PasserbyLineService.ts；ui/life/cocos/LifeProtoScene.ts:3892 | 120 | 台詞池沒有條件欄位，要加插句口；不逛街就看不到 |
| 生活圈 LifeWeek | stack-1227-b 的 assets/scripts 搜不到，只有 wk 內的 patch | 未估 | 等併入再說 |

## 建議
選 B，掛大廳侍從引導泡泡（約 90 分鐘）：唯一講出「趁早」與原因、又不帶數字，且玩家一定看得到。
若可多給一句，加 C（沒成家的人收不到 B），與 B 共用掛點約再 20 分鐘。
