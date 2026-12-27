# 第一、二年草稿對照：77 格對不上的鍵名回覆

對象：`docs/i18n-reports/first-year-copy-keymap-1228.md`（提交 `42fc2465a2`）。依據以 `origin/cloud/stack-1228-b` 加本次提交為準，路徑省略 `assets/scripts/`、`assets/resources/` 前綴。

「沿用鍵」只表示程式在這個位置讀的是該鍵，文字不一定等於草稿。「（若要做）」是建議鍵名，程式目前沒有，不要先併進主表。

## 統計

| 處置 | 格數 |
|---|---|
| 不需鍵（畫面沒有這一格） | 29 |
| 不需鍵（功能未做） | 25 |
| 沿用鍵 | 19 |
| 需改程式走鍵 | 4 |
| 合計 | 77 |

其中標「不確定」47 格。

## 逐格

| # | 列 id | 欄 | 草稿 zh-TW | 處置 | 鍵名 | 依據 | 確定度 |
|---|---|---|---|---|---|---|---|
| 1 | y1.春-1 | guide | 去餅攤吃口熱餅，再回小院歇會兒。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.spring1.guide` | 餅攤不是首年目標步驟；面板只有 `life.pancake.offer`／`after` 旁白 `ui/life/FirstYearPancakeEntry.ts:50` | 確定 |
| 2 | y1.春-1 | hint | 肚子餓了，先補滿力氣吧。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.spring1.hint` | 餅攤面板只有旁白與一顆鈕 `ui/life/FirstYearPancakeEntry.ts:50` | 確定 |
| 3 | y1.春-1 | result | 吃飽力氣全滿，多認識一位老鄰居。 | 沿用鍵 | `life.pancake.rested` | 歇完跳的提示就是這一格 `ui/life/FirstYearPancakeEntry.ts:66`；鍵文不含「認識老鄰居」，也沒有認識人的效果 | 不確定：文意不同 |
| 4 | y1.春-2 | guide | 去行會接份小差事，賺第一筆錢。 | 沿用鍵 | `year1.first.learn.errand` | 春季目標卡本季正事 `core/systems/FirstYearGoals.ts:47`；鍵文是「行會或店裡」二擇一 | 不確定：文意較寬 |
| 5 | y1.春-2 | button | 去行會接差事 | 沿用鍵 | `life.work.enter.left` | 行會店門頁的打工鈕（春夏雜差也走這顆） `ui/life/LifeWorkButtonPlan.ts:60`、`ui/life/cocos/LifeWorkZh.ts:41`；沒帶家臣時為 `life.work.enter.nobody` | 不確定：鈕文含工錢與次數 |
| 6 | y1.春-2 | hint | 挑一件順手的事做就行。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.spring2.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 7 | y1.春-2 | result | 領到第一筆工錢，荷包不空了。 | 沿用鍵 | `year1.first.learn.toast` | 接完雜差即完成「學一門手藝」目標 `core/managers/GameSession.ts:1713`；鍵文不提工錢 | 不確定：文意不同 |
| 8 | y1.春-3 | button | 去打招呼 | 沿用鍵 | `life.street.popup.greet` | 大街人物彈窗的打招呼鈕 `ui/life/cocos/StreetQHeadProto.ts:1112`（目標卡的鈕仍是 `year1.panel.go`） | 不確定：看草稿鈕指哪一顆 |
| 9 | y1.春-3 | hint | 街坊裡有六個很特別的少年。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.spring3.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 10 | y1.春-4 | guide | 這季都安頓好了，準備迎接夏天吧。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.spring4.guide` | 目標卡沒有「本季做完」專用句；本季沒事時改預告下一件 `ui/core/Year1GoalsController.ts:76` | 確定 |
| 11 | y1.春-4 | button | 進入夏天 | 需改程式走鍵 | 新鍵 `lobby.hall.advance_season` | 大廳右下鈕字寫死在版面 `ui-spec/layouts/lobby-hall-screen.json:982`、`ui/core/LobbyHallScreenBinder.ts:191`，鍵文是「推進一季」不是「進入夏天」 | 確定 |
| 12 | y1.春-4 | hint | 換季後會出現新的活動與天氣。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.spring4.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 13 | y1.夏-1 | button | 學一樣手藝 | 沿用鍵 | `life.work.enter.left` | 打工店門頁鈕 `ui/life/LifeWorkButtonPlan.ts:60`、`ui/life/cocos/LifeWorkZh.ts:41` | 不確定：鈕文不同 |
| 14 | y1.夏-1 | hint | 學會手藝後接差事賺得更多。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.summer1.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 15 | y1.夏-2 | guide | 再接一次差事，存點錢和乾糧備用。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.summer2.guide` | 引導句位置只有目標卡一行 `ui/core/Year1GoalsController.ts:95`，本步沒有對應目標 | 確定 |
| 16 | y1.夏-2 | button | 再去接差事 | 沿用鍵 | `life.work.enter.left` | 與夏-1 同一顆打工鈕 `ui/life/LifeWorkButtonPlan.ts:60`、`ui/life/cocos/LifeWorkZh.ts:41` | 不確定：鈕文不同 |
| 17 | y1.夏-2 | hint | 備一點乾糧，出門更安心。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.summer2.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95`；乾糧與打工無關 | 確定 |
| 18 | y1.夏-2 | result | 銀兩和乾糧都進袋了。 | 沿用鍵 | `life.work.pay` | 打工結算狀態列 `ui/life/LifeWorkButtonPlan.ts:68`；只報工錢，沒有乾糧；行會雜差付家族銀兩 `core/life/work/LifeWorkDesk.ts:111` | 不確定：雜差是否顯示同一句未實機確認 |
| 19 | y1.夏-3 | button | 找夥伴聊聊 | 沿用鍵 | `life.radial.chat` | 點人物的圓形選單「聊天」 `ui/life/cocos/LifeRadialMenuHost.ts:19` | 不確定：鈕文不同 |
| 20 | y1.夏-3 | hint | 送件小物或聊幾句都能變熟。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.summer3.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 21 | y1.秋-1 | guide | 黃巾逼近了，快去軍營排好隊形。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn1.guide` | 沒有「軍營整隊」這一步；秋季目標句已由秋-2 使用的 `year1.first.defend.sortie` 占用 `core/systems/FirstYearGoals.ts:60` | 確定 |
| 22 | y1.秋-1 | button | 去軍營整隊 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn1.btn` | 沒有軍營畫面或整隊步驟；編制在出征時自動開窗，確認鈕為「確認出戰」 `ui/scenes/LobbyScene.ts:2289` | 不確定：若草稿鈕指編制窗確認鈕，應改對 `sortie.confirm` |
| 23 | y1.秋-1 | result | 隊伍整頓完成，士氣滿滿。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn1.result` | 編制確認後直接接偵查／戰鬥，沒有結果句 `ui/scenes/LobbyScene.ts:2276` | 確定 |
| 24 | y1.秋-2 | button | 開始守城 | 需改程式走鍵 | 新鍵 `ui.scout.sortie` | 偵查頁出征鈕字寫死 `ui-spec/layouts/scout-panel-main.json:361` | 確定 |
| 25 | y1.秋-2 | hint | 夥伴都在身旁，穩穩打就對了。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn2.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 26 | y1.秋-2-擋 | result | 整好軍糧與夥伴，隨時再上。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn2_blocked.result` | 擋下窗只有標題、內文、兩顆鈕 `ui/scenes/LobbyScene.ts:9458` | 確定 |
| 27 | y1.秋-2-敗 | guide | 差一點就贏了，歇口氣再試一次！ | 沿用鍵 | `battle.log.season_gate_free_retry` | 敗北明細唯一的重打說明 `battle/views/BattleUIBridge.ts:2847` | 不確定：是說明句，不是鼓勵句 |
| 28 | y1.秋-2-敗 | button | 再戰一次 | 沿用鍵 | `ui.result.retry` | 結算窗重打鈕 `ui-spec/layouts/result-popup-main.json:283`（現為「再來一場」） | 不確定：劇情關敗北是否顯示此鈕未實機確認 |
| 29 | y1.秋-2-敗 | hint | 軍糧保底四十，重整隊形一定行。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn2_defeat.hint` | 結算窗沒有這一行；軍糧保底提示是開場的 `battle.log.neighbor_food` `battle/views/BattleSceneLoader.ts:473` | 確定 |
| 30 | y1.秋-2-敗 | result | 調整一下站位，這回準守得住。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn2_defeat.result` | 結算窗沒有這一行 `ui-spec/layouts/result-popup-main.json:283` | 確定 |
| 31 | y1.秋-3 | guide | 有個揹大信袋的小信差跑來找你。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn3.guide` | 名帖流程直接開信袋 `ui/coreux/AmiLetterBag.ts:166`；翻譯檔的 `story.first_year.ami_ten.arrive` 目前程式沒讀 | 確定（以本分支為準） |
| 32 | y1.秋-3 | button | 迎上前看看 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn3.btn` | 信袋前沒有入口鈕 `ui/coreux/AmiLetterBag.ts:166` | 確定 |
| 33 | y1.秋-3 | hint | 對方喘得滿臉紅，卻笑得很開心。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn3.hint` | 同上，信袋前沒有說明行 `ui/coreux/AmiLetterBag.ts:166` | 確定 |
| 34 | y1.秋-3 | result | 認識驛站小信差，拿到十封名帖。 | 沿用鍵 | `ui.ami_bag.joined` | 看完名帖的總覽副標 `ui/coreux/AmiLetterBag.ts:131`（秋-4 result 也對這個鍵，兩格擇一） | 不確定：兩步在程式裡是同一段 |
| 35 | y1.秋-4 | hint | 每封信都藏著一位成年好手。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.autumn4.hint` | 信袋標題是 `ui.ami_bag.title_first`，沒有第二行提示 `ui/coreux/AmiLetterBag.ts:56` | 確定 |
| 36 | y1.冬-1 | button | 查看今年收成 | 需改程式走鍵 | 新鍵 `lobby.hall.advance_season` | 沒有「查看收成」鈕；按右下「推進一季」先出歲末卡 `ui-spec/layouts/lobby-hall-screen.json:982`、`ui/core/LobbyHallScreenBinder.ts:191`、`ui/core/FirstYearMoments.ts:61` | 不確定：與春-4 共用一顆鈕 |
| 37 | y1.冬-1 | hint | 點開就能看見銀兩與手藝進展。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.winter1.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 38 | y1.冬-3 | hint | 只是小隊殘匪，快去守住百姓。 | 沿用鍵 | `story.first_year.winter_raid.due.body` | 跨年被擋時的內文 `ui/scenes/LobbyScene.ts:9457` | 不確定：講跨年條件 |
| 39 | y1.冬-4 | button | 答應收留孩子 | 沿用鍵 | `ui.season_digest.btn_ack` | 祖茂劇情卡唯一的鈕（知道了） `ui/core/SeasonStoryCardModel.ts:18`；沒有「答應收留」選項 | 確定 |
| 40 | y1.冬-4 | hint | 他轉身引開追兵，不見蹤影了。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.winter4.hint` | 內容已在卡片內文 `story.first_year.zumao.narration` `core/systems/FirstYearFlow.ts:99` | 確定 |
| 41 | y1.冬-4 | result | 孩子住進家裡，收下那條紅頭巾。 | 不需鍵（畫面沒有這一格） | （若要做）`year1.guide.winter4.result` | 卡片按掉後沒有結果句 `ui/core/SeasonStoryCardModel.ts:18` | 確定 |
| 42 | y1.二春-1 | button | 選一位入學 | 沿用鍵 | `ui.academy.flow.enroll.confirm` | 入學頁確認鈕 `ui/core/AcademyFlowView.ts:86` | 不確定：鈕文是「入學」 |
| 43 | y1.二春-1 | hint | 其他少年都會一起當你的同窗。 | 不需鍵（畫面沒有這一格） | （若要做）`year2.guide.spring1.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95` | 確定 |
| 44 | y1.二春-2 | hint | 看到亮光課程可以多多把握。 | 不需鍵（畫面沒有這一格） | （若要做）`year2.guide.spring2.hint` | 選課頁唯一的操作說明是 `ui.academy.mobile.pick_hint`（guide 已對） `ui/coreux/AcademyMobileLayout.ts:301` | 確定 |
| 45 | y1.二春-2 | result | 夥伴成長了一點，學府生活真有趣。 | 沿用鍵 | `ui.academy.stage.fx.success` | 上課結算的成功字 `ui/core/AcademyStageView.ts:56` | 不確定：短特效字；手機版結算用哪個鍵未逐一確認 |
| 46 | y2.二春-1 | button | 選一位入學 | 沿用鍵 | `ui.academy.flow.enroll.confirm` | 入學頁確認鈕 `ui/core/AcademyFlowView.ts:86`（第二年與 y1.二春-1 同一畫面） | 不確定：鈕文是「入學」 |
| 47 | y2.二春-1 | hint | 其他少年都會一起當你的同窗。 | 不需鍵（畫面沒有這一格） | （若要做）`year2.guide.spring1.hint` | 目標卡只有一行字加「前往」鈕，沒有第二行提示 `ui/core/Year1GoalsController.ts:95`（第二年與 y1.二春-1 同一畫面） | 確定 |
| 48 | y2.二春-2 | hint | 看到亮光課程可以多多把握。 | 不需鍵（畫面沒有這一格） | （若要做）`year2.guide.spring2.hint` | 選課頁唯一的操作說明是 `ui.academy.mobile.pick_hint`（guide 已對） `ui/coreux/AcademyMobileLayout.ts:301` | 確定 |
| 49 | y2.二春-2 | result | 夥伴成長了一點，學府生活真有趣。 | 沿用鍵 | `ui.academy.stage.fx.success` | 上課結算的成功字 `ui/core/AcademyStageView.ts:56` | 不確定：短特效字；手機版結算用哪個鍵未逐一確認 |
| 50 | y2.二春-3 | guide | 阿米送來老城陳伯的信，快打開看看。 | 不需鍵（功能未做） | （若要做）`year2.guide.spring3.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 51 | y2.二春-3 | button | 讀信並回信 | 不需鍵（功能未做） | （若要做）`year2.guide.spring3.btn` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 52 | y2.二春-3 | hint | 順手回半句話，報個平安吧。 | 不需鍵（功能未做） | （若要做）`year2.guide.spring3.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 53 | y2.二春-3 | result | 陳伯與阿米好開心，精神也恢復了。 | 不需鍵（功能未做） | （若要做）`year2.guide.spring3.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 54 | y2.二夏-1 | guide | 繼續在學府上課，和同窗切磋一回。 | 不需鍵（功能未做） | （若要做）`year2.guide.summer1.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 55 | y2.二夏-1 | button | 參加切磋 | 沿用鍵 | `life.radial.spar` | 點人物的圓形選單「切磋」 `ui/life/cocos/LifeRadialMenuHost.ts:22` | 不確定：學府內沒有這一步的目標 |
| 56 | y2.二夏-1 | hint | 多跟同窗互動，默契會越來越好。 | 不需鍵（功能未做） | （若要做）`year2.guide.summer1.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 57 | y2.二夏-1 | result | 夥伴屬性大增，同窗感情更深了。 | 不需鍵（功能未做） | （若要做）`year2.guide.summer1.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 58 | y2.二秋-1 | guide | 邊境來了一群精銳匪軍，先整頓隊伍。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn1.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 59 | y2.二秋-1 | button | 去軍營整隊 | 不需鍵（畫面沒有這一格） | （若要做）`year2.guide.autumn1.btn` | 沒有軍營畫面或整隊步驟；編制在出征時自動開窗，確認鈕為「確認出戰」 `ui/scenes/LobbyScene.ts:2289` | 不確定：若草稿鈕指編制窗確認鈕，應改對 `sortie.confirm` |
| 60 | y2.二秋-1 | hint | 試著把去年來投的夥伴編進來吧。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn1.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 61 | y2.二秋-1 | result | 陣容更強大了，準備迎戰強敵。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn1.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 62 | y2.二秋-2 | guide | 這回對手比較強，穩住陣腳迎戰吧！ | 不需鍵（功能未做） | （若要做）`year2.guide.autumn2.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 63 | y2.二秋-2 | button | 開始迎戰 | 需改程式走鍵 | 新鍵 `ui.scout.sortie` | 與 y1.秋-2 同一顆偵查頁出征鈕 `ui-spec/layouts/scout-panel-main.json:361` | 不確定：第二年匪軍戰本身找不到 |
| 64 | y2.二秋-2 | hint | 小心對方的弓手與側翼包抄。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn2.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 65 | y2.二秋-2 | result | 成功擊退匪軍，名聲更響亮了。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn2.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 66 | y2.二秋-3 | guide | 打完仗，寫封平安信讓阿米帶回老城。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn3.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 67 | y2.二秋-3 | button | 寫平安信 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn3.btn` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 68 | y2.二秋-3 | hint | 街坊們一直很掛念你們的安危。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn3.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 69 | y2.二秋-3 | result | 全城人都鬆了口氣，多備好乾糧。 | 不需鍵（功能未做） | （若要做）`year2.guide.autumn3.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 70 | y2.二冬-1 | guide | 第二年將盡，看看今年的學府成果吧。 | 不需鍵（功能未做） | （若要做）`year2.guide.winter1.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 71 | y2.二冬-1 | button | 查看今年成果 | 不需鍵（功能未做） | （若要做）`year2.guide.winter1.btn` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 72 | y2.二冬-1 | hint | 點開就能看見評級、勝戰與銀兩。 | 不需鍵（功能未做） | （若要做）`year2.guide.winter1.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 73 | y2.二冬-1 | result | 領到學府階段獎勵與歲末銀兩。 | 不需鍵（功能未做） | （若要做）`year2.guide.winter1.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 74 | y2.二冬-2 | guide | 除夕陪八歲孩子和同窗寫下新年木牘。 | 不需鍵（功能未做） | （若要做）`year2.guide.winter2.guide` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 75 | y2.二冬-2 | button | 寫新年心願 | 不需鍵（功能未做） | （若要做）`year2.guide.winter2.btn` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 76 | y2.二冬-2 | hint | 選一個你最在乎的新年願望吧。 | 不需鍵（功能未做） | （若要做）`year2.guide.winter2.hint` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |
| 77 | y2.二冬-2 | result | 大家更親近了，準備迎接第三年。 | 不需鍵（功能未做） | （若要做）`year2.guide.winter2.result` | 程式與資料裡找不到這一步的功能（關鍵詞搜尋無結果） | 不確定：只靠關鍵詞搜尋 |

## 需改程式走翻譯鍵（本次只列不改）

| 位置 | 現況 | 建議鍵 |
|---|---|---|
| `ui-spec/layouts/scout-panel-main.json:361` | 偵查頁出征鈕寫死「出征」，沒有 textKey | `ui.scout.sortie` |
| `ui-spec/layouts/lobby-hall-screen.json:982`、`ui/core/LobbyHallScreenBinder.ts:191` | 大廳右下鈕寫死「推進一季」，沒有 textKey（`lobby-hall-screen.layout.json` 同） | `lobby.hall.advance_season` |

另：`story.first_year.ami_ten.*` 三鍵已在翻譯檔，但程式沒有讀取處；要不要接由劇本與程式另定。
