# 1228-b 第一年文字與流程驗收（a09be4803）

讀碼＋部分實跑文字解析，**沒有畫面**；限寬是估算。第一年改造出貨預設關（first-year-flow.json:2，預覽 `?firstYear=1`）。
路徑省略 `assets/`；S=scripts/、D=resources/data/。「覆」＝另一人試著推翻過。
zh-TW 清單內**沒看到露鍵名、未代入 {0}、「待寫」**。只收第一年專用、目標牌、行會句；大廳／戰鬥／市井／學府通用字串沒逐句盤。

## 最該修的 15 個
| # | 問題 | 檔:行 | 查證 |
|---|---|---|---|
| 1 | 酒館店主、醉漢路人對未成年當家邀酒（「坐下喝一杯？」「喝碗熱酒」），無年齡閘；進店必說 | S/ui/life/cocos/LifeProtoScene.ts:1360-1383、3927-3929；S/core/dialogue/PasserbyLineService.ts；D/dialogue/npc-pool-1217/tavern_owner.json:12 | 覆・成立 |
| 2 | 行會雜差入的是家族銀兩，鈕寫「工錢{0}金」、結果寫「收進私房錢」（私房錢是另一種錢） | S/ui/life/cocos/LifeProtoScene.ts:5212；resources/i18n/zh-TW.json:8234、8741 | 覆・成立 |
| 3 | 少年初見句有「你就是主角吧？」（趙雲、郭嘉、黃月英），另有「失憶的旅人」「四處走的旅人」與街坊開局不合 | D/recruit-lines/zh-TW/first_meet_protagonist.json；S/ui/coreux/FirstYearMeetPage.ts:27、36 | 覆・成立 |
| 4 | 歲末目標句重複：「過完冬天，看這一年的結算，推進到年底就會結算」 | S/ui/core/Year1GoalsController.ts:90-92；S/core/systems/FirstYearGoals.ts:107 | 覆・成立 |
| 5 | 出巡基礎卡「陣前飲酒／豪飲助興」不分年齡（地區卡選項才有濾） | D/outing-cards.json:160-164；S/core/outing/OutingRegionEvents.ts:481 | 覆・部分（見註） |
| 6 | 結緣任務（「親自斟了一杯酒給你」「送情書」）可派 15 歲；需官職 2 級，開局看不到 | D/missions/romance/ROM_MOON_POEM.json:105；S/core/managers/GameSession.ts:8396-8436 | 覆・成立 |
| 7 | 學府季事件叫學員「當場學釀酒」（第二年起，少年仍未成年） | D/academy-growth-rules.json:235；S/core/systems/nurture/AcademyTrainingEngine.ts:1427-1437 | 覆・成立 |
| 8 | 季報小報讓未成年講「慶功酒多斟半碗」 | D/season-gazette-pool.json:719；S/ui/scenes/LobbyScene.ts:9251-9271 | 讀碼 |
| 9 | 目標叫玩家「到行會接雜差」，招牌是「公會」、場景「傭兵公會」、鈕是「打工賺錢」 | S/core/systems/FirstYearGoals.ts:84、90 | 鍵值實跑 |
| 10 | 「看看阿米的名帖」的前往鈕開的是轉蛋（多半在名帖彈窗被擠掉時才按到） | S/core/systems/FirstYearGoals.ts:63；S/ui/scenes/LobbyScene.ts:11990 | 覆・成立（窄） |
| 11 | zh-CN／en／ja 缺第一年鍵，英文出現「Next: 到行會接雜差…」與整行中文 | year1.first.*、life.pancake.*、story.first_year*、sortie.* 等 | 實跑查表 |
| 12 | 學府校園事件「反過來問教官的初戀」限 16～18 歲，無 18 閘 | D/life-school-random-events.json:321 | 讀碼 |
| 13 | 街上點人「請他喝一杯」鈕不看年齡（回話有擋） | D/street-char-popup.json:51；S/ui/life/cocos/StreetQHeadProto.ts | 讀碼 |
| 14 | 進度條分隔 6 段、步數「第 N／9 步」對不上 | year1-goals-main.json（Y1BarDivider1-5） | 讀碼 |
| 15 | 橫拿精簡目標牌最長句可能縮到約 10 css（修 4 即消） | S/core/systems/Year1CardFit.ts | 推定 |

註 5：出巡選將清單是全武將表而非自家名冊（S/ui/outing/OutingFlow.ts:260-262、LobbyScene.ts:2895），六少年實際上選不太到——清單列出非自家人**本身可能是另一個缺陷**。

## 查過有擋
武將開口（isLineBlockedFor）、提親／結親／聯姻／喜酒、生育、知己與結義酒、送酒／名酒宴、酒館打工、作息喝酒、劇場、首年「迎娶配偶」目標（改造存檔換表）。

## 沒查完
年終典禮觀眾台詞、戰後閒話、內政派遣「多敬酒」；英日簡未逐句查年齡閘。
