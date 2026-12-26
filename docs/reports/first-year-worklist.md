# 第一年改造工單（底版 origin/cloud/stack-1228-a @ 120504ebb1；只讀程式，未實機、未跑測試）

縮寫：S=assets/scripts；GS=S/core/managers/GameSession.ts；L=S/ui/scenes/LobbyScene.ts；OP=S/ui/core/LobbyOpeningPanels.ts；D=assets/resources/data。
「讀碼推論」＝看程式推得、沒有跑過。工時＝代理實作加相關單元測試的分鐘數，粗估。

## 一、定案與已完成

定案：玩家本人不上戰場，由六位少年裡交情最深的武力型帶隊（預設趙雲）另帶 1～2 位；少主是出征武將託付的孩子，守城夜由玩家收養，父親＝那位武將、血統天賦照生父、舊存檔少主不動；打贏後來投的名單排除八位少年角色成年版；第一次十連由阿米在打贏黃巾當天傍晚登場；春夏不出現阿米；舊存檔一律不變；不拆現在能玩的流程，開關並存，整條走得通才切換。
線索季事件框架（260 分）已准，**不屬本工單**。首戰新底圖與不畫格子（R28）由本機做，雲端只收。

1228-a 已完成（不再列工時；沒有重跑它的測試）：
- 出戰要滿 15 歲且學府結業（`needs-academy` 旗標，S/core/systems/BattleRoster.ts:145-167），舊檔能出戰的不收回；大廳任務不看結業。
- 滿 15 歲才能培育（S/core/services/NurtureService.ts:304 一帶）。
- 少主進入學名單、滿 15 歲跳及冠彈窗；下一代整條路列為出包必跑（tests/run-release-gate.ts）。
- 第一次入學少點幾下（阿米歡迎改放台詞列，B-intel 的 opening-fewer-taps 已併入）。
- 六少年一週劇情資料（D/life-weeks/index.json）已在遊戲底。
還沒接：劇情場特許 `storyExemptIds` 只有接口、沒人傳（BattleRoster.ts:125）。**現在新送的少年帶這個旗標，黃巾戰上不了場**（工項 6）。

## 二、開關與「新存檔」判定

- 新設定檔 D/first-year-flow.json：`firstYearRework`（預設 false）、`academyTakesOneYear`（預設 false）。驗收用網址參數 `?firstYear=1`。倉庫沒找到現成旗標機制。
- 切換日兩個開關一起拿掉，同一筆刪掉下表「切換日同筆刪除」欄。
- 新存檔＝讀不到存檔（L:1186 `_isNewPlayer`），或有存檔但名冊是空的（開場中途；宿命確定前名冊是否為空：未查）。
- 中途讀檔不加欄位的判法（讀碼推論）：名冊帶 youth 標記者 ≥2，或 `clearedStageIds` 含黃巾關。偏脆弱，**建議加選填欄位 `storyFlow`（新增欄位，先給 Duet 看）**。
- 確定要加的欄位：`pendingAcademyYearSeasons`（0～4，舊檔缺值＝0）。「阿米名帖先放著」可由「已贏黃巾且名冊沒有宿命名將」推得，不加欄位。

## 三、工項表（依施工順序）

| # | 工項 | 做什麼（位置） | 分 | 依賴 | 開關／可否先進 | 切換日同筆刪除 | 需要誰決定或提供 |
|--|--|--|--|--|--|--|--|
|1|開關與判定|`isReworkSave()`、`isCivilianYear()`（新流程第 1 年）|30|無|可，預設關|開關讀取|加不加 storyFlow（使用者、Duet）|
|2|新開局|GS:5284 旁新增：只送六少年（youth 版、不登記義子）；不送十將、紅顏、少主；預設帶隊趙雲（GS:5294、5308 兩個分支）|130|1|可；firstYearRework|舊開局、include* 選項、三選一（starter-youth-config candidates、youth-pick-main*.json）|六少年 0.8 倍能力是否沿用|
|3|開場幕序與講話人|略過六將登場與轉蛋：S/core/systems/NewPlayerOpening.ts:36-41、L:5660 一帶、OP:214；開場與大廳教學的講話人做成資料欄位（開場資料加 speaker），新流程填街坊（劇本：陳伯）|60|2|可|InitialGeneralShowcase、開場信（劇本不用的話）|劇本、翻譯鍵|
|4|第一年畫面閘|藏：首年目標牌（Year1GoalsController、LobbySeasonPanels）、今天三件事、開場商品、舊三段引導、任務牆、招募入口、日報與媒人|150|1|可|舊引導文字|大廳留哪些鈕（使用者）；生活版目標（企劃）|
|5|黃巾關資料|D/encounters.json 加 yellow-turban-outskirts（抄 theme-night-ruxu 地形，改白天晴天、battleKind field），不放進 stageOrder；**必須按新流程過濾**（風險 1）|60|無|可|無|敵將名與數值（暫用 zhang-liang-enemy 下修）、底圖由本機|
|6|黃巾戰觸發與出戰|L:12669 `_currentEncounter` 新流程秋季只回這關；出戰＝趙雲（或交情最深武力型：趙雲、孫尚香）＋1～2 位，上限 3；傳 `storyExemptIds`＝六少年；`resolveLeadGeneralId`（GS:8711）沒主將會退回寫死的 zhang-fei，要堵住；敗北可重打|130|2、5|可|S/shared/BattleEntryParams.ts 預設 zhang-fei 改掉|劇本秋-2/3 台詞槽；交情怎麼算（lifeBonds 能否用：未查）|
|7|代打守得住驗收|固定種子跑 2 人、3 人多場委任代打（tools_node/battle-qa/play-full-battle.js），含最弱組合（蔡琰、黃月英）；不過就降敵或加民兵|90|6|不需|無|門檻（建議 100 場全勝）|
|8|打贏後加入名冊|新增「加入現有名冊」方法，**不可走** startNewGame（GS:5094 清整局）；抽法沿用 DestinyPool／DestinyOpeningController；紅顏排除 huang-yue-ying、cai-yan（剩大喬、小喬、甄姬，OP:225）；八人防呆加測試（宿命池現況抽不到，見四）|130|6|可|OP:235 開新局段、DestinyOpening 開場幕|抽到的宿命名將是否自動當主將|
|9|阿米名帖（R29）|只包在現有招募外面：打贏當天傍晚跌倒、十封灑地逐封點開（L:4416 `_presentDestinyPool` 前面包一層）；之後單抽＝信袋抽一封、十連＝倒十封（GachaFlowCoordinator 呈現層）；可略過、可「先放著」；圖未到用封著的名帖＋人形輪廓。**機率、價格、保底、抽獎順序不碰**（加測試：同種子有無演出結果相同）|180|8|可|舊宿命結果畫面的直開路徑|阿米台詞、名帖與輪廓圖；重轉鈕留不留；信袋套哪些池|
|10|阿米不早出現|依附錄逐項改：講話人名改由 `guideKeyFor(存檔, 時點)` 查資料，新流程打贏前回街坊角色的鍵，之後與舊檔回 ui.guide.name；委任、代打、敗戰卡、生活提示四類最先|100|3、6|可|寫死「阿米」的 7 處常數|街坊由誰講（代打、敗戰卡、生活提示各一位）；四語文字|
|11|少主：守城夜收養|打贏後守城夜入冊（不在開局送）；StarterSeedlingService 加 `birthFather`（取 generals.json 模板），能力、適性、因子、hp 照生父；faction 改用玩家方；名字改掉「{父}之少主」；家族登記 kind=adopted（FamilyService.ts:208 已是）；養育者＝玩家為顯示文字，不加欄位|90|8|可|starter-seedling-config 的 nameByGender 舊式|生父三位人選（Antigravity）、少主名字、是否仍 7 歲|
|12|生父不在名冊|加一個共用查法「名冊 → generals.json 模板」（GS:1405 `adultTemplateOf`），改下面第五節列的 6 處；血統圖登記生父人物記錄|100|11|可（舊少主父親在名冊，行為不變）|無|生父算不算「祖先」進血親禁婚（建議算）|
|13|成年版／少年版衝突|見按第四節：付費池抽到少年同 id 時結果卡的提示、教官不可與學員同 id；機率不改|80|8|可|無|第四節方案|
|14|少年結業恢復成年值|恢復成年能力只接在舊培育（NurtureService.ts `_promoteIfYouth`），學府結業路徑沒看到呼叫（讀碼推論）；補接 promoteYouthToAdult|40|2|可|無|確認是否要恢復|
|15|第一年不打年終守城|新流程第 1 年第 4 季跳過（L:9201），典禮同跳|45|1|可|無|使用者確認（生父人選若是夏侯惇等更需要）|
|16|學府念完過一年|結業後 pendingAcademyYearSeasons=4，逐季呼叫 L:9144 那層（不能只叫 GS:9336）；中斷續跑；排在期末加點之後；修典禮學府分窗|125|欄位經 Duet|可；academyTakesOneYear|「外界時間靜止」文案與語系|年度摘要版面|
|17|守城代守＋離開類保護|修業年的守城由城裡代守；欠薪不下野、傭兵試用日不扣、掛著任務不過期|55|16|同上|無|代守勝敗與獎勵（使用者）|
|18|生活主畫面與過一季|春夏秋冬能在生活層過季、逛街、工作；帶逛改路人或少年（D/life-street-open.json openAfterFirstBattle，否則秋前逛不了）|180|4|可|家臣帶逛首訪舊分支|劇本春夏做到哪|
|19|第二年春銜接|大堂解鎖；保底 1 張入學令；確認有教官（新開局教官來源未查）|60|6、18|可|無|關羽、諸葛亮當同學是否本輪|
|20|引導、playtest、測試|tools_node/playtest-online.js 開場序列重排；portrait-shots.js、qa/fun-stage-qa.js 檢查；新舊兩套測試|150|2～17|切換前並存|舊 openingSeq 與舊流程測試|無|
|21|切換|開關轉正、刪舊、新檔真點擊走到第二年春、直橫截圖、舊檔讀檔驗收|90|全部|切換|上表刪除欄|使用者點頭|

**工時合計約 2,075 分（約 35 小時代理工時）**。不含台詞撰寫、立繪與 Q 版圖、生活層六人作息與交情、六選一畫面（約 90 分，未定案）、線索框架 260 分。
先做三件：①工項 1＋2（新開局能用 `?firstYear=1` 開出六少年、沒有十將）②工項 5＋6＋7（黃巾仗與代打，最大不確定）③工項 8＋11＋12（打贏後送人與少主）。阿米演出排在 8 之後。

## 四、成年版與少年版：名冊會不會打架

事實：少年版沿用成人同一個 id 與名字（StarterYouthService `buildStarterYouth`）。入冊以 id 去重（GS:10601-10620），**同一人不會出現兩個**，不會壞名冊、編組、好感、血統（都以 id 為鍵）。八人 id：zhao-yun、guan-yu、zhuge-liang、huang-yue-ying、guo-jia、cai-yan（資料名「蔡琰」）、lu-su、sun-shang-xiang。

|情形|現況|建議|
|--|--|--|
|打贏後十連|destiny-pool 必出六人與 common/rare 男性；八人皆 epic/legendary，抽不到|保留現況，加測試鎖住|
|開局紅顏|support-pool 含黃月英、蔡文姬|只在贈送時排除|
|之後付費抽到同一人（hero-pool 有趙雲、關羽、諸葛亮、郭嘉；紅顏池有兩位）|當重複卡：少年直接 +1 轉、可能提早開奧義戰法（GS:10620 起）|機率不動（R29）；照轉生算，但結果卡寫明「少年 X 得到成長」|
|第一年抽到或招到關羽、諸葛亮（不在六人內）|以成年版入冊，之後學府又當同學|第一年招募入口本來就藏（工項 4）；第二年起照抽，學府同學名單遇到名冊已有就不重複生成（接法未查）|
|試用傭兵、俘虜|已在名冊者排除（GS:1876 `trialHirePoolIds`）|不改|
|教官卡池含趙雲、關羽、諸葛亮、郭嘉|教官卡另存，可能自己教自己|入學時濾掉與學員同 id 的教官（現有沒有濾：讀碼沒看到，未查實）|
|敵方同名武將|戰鬥敵將可與名冊同 id|黃巾關不用這八人|

## 五、生父不在名冊：各處會怎樣

「傳承頁」指武將詳情的傳承 7 格（L:10390 一帶 → LineagePagesView.ts:101），畫的是師承不是血緣，**不受影響**。下面皆讀碼推論，沒看到會拋錯的地方。

|畫面／計算|位置|生父不在名冊時|做法|
|--|--|--|--|
|道場頁（父母欄）|S/core/systems/LineageHouseModel.ts:145-160|當未知，父親格空白|用共用查法顯示生父名（標「生父」）|
|血統樹面板|S/core/services/BreedingService.ts:145-155、S/ui/panels/BloodlineTreePanel.ts|連線有登記但沒人物記錄，席位空白；生父的祖先也沒有|登記生父人物記錄與虛擬祖先|
|武將詳情「父母」文字|GeneralDetailBloodlineChild.ts:113（讀 parentsSummary）|照文字顯示，不壞|改文案「生父：X／養育：你」|
|立繪借用|GeneralArtPaths.ts:215-226|借生父 id 的圖，正常|不改|
|祠堂（聲望、堂號）|S/core/systems/ClanHall.ts:25-45|聲望不看父母；堂號按名冊後代深度，生父不在就不算他|不改|
|出生能力、適性、因子|StarterSeedlingService.ts:165-197|建立當下由父物件抄入，之後不需在名冊|建立時傳生父模板|
|結業奧義繼承|NurtureService.ts `parents` 由名冊找（:640 一帶）|**拿不到生父的奧義**|共用查法|
|入學儀式祖先列|S/core/systems/EnrollmentRites.ts:64-80|父親一列消失|共用查法|
|潛力條歷代均值|S/core/systems/PotentialBar.ts:36-55|沒有祖先、不顯示均值|共用查法|
|學府血脈爆發、祖位星|AcademyFlowController `_ancestorRecord`、AcademyInheritAndMarks.ts:176|名冊與教官卡都沒有就沒有加成|共用查法|
|血親判定|LifeBonds.ts:180、ClanMarriageRule.ts:31|以 id 比對，有效|不改|

生父人選注意：若選的是宿命池或其他招募池抽得到的人，之後他會「回來」入冊並顯示為父親。建議選三位都不在招募池的；否則要決定這算不算劇情。

## 六、關鍵風險與要問的事

風險
1. 黃巾關直接加進 encounters.json 會漏給舊存檔（`_currentEncounter` 挑第一個未通關且不受季節限制的關）。
2. 少年現在帶「未結業不能出戰」旗標，特許沒接線前黃巾戰沒人能上。
3. 打贏後送人若重用開新局函式，會清掉第一年全部進度。
4. 阿米散在戰鬥、生活、任務多處且有寫死字串，漏一處就在春夏露臉。
5. 出戰上限讀到的是戰鬥紀錄檢查 ≤3（S/shared/battle/BattleInputLog.ts:58），與「帶隊＋1～2 位」相符。

要問
- A 十連現在可免費無限重轉，名帖演出要保留重轉嗎（保留＝「抽獎順序不動」）。建議保留，放在十封看完後。
- B 「之後招募頁單抽＝信袋」是否含紅顏池、教官池、限定池。建議只套名將招募。
- C 少主收養時幾歲（先前定 7 歲、滿 15 入學）。建議維持 7。
- D 抽到的宿命名將是否自動當主將。建議是。
- E 第一年是否跳過年終守城與典禮。建議跳過。
- F storyFlow、pendingAcademyYearSeasons 兩欄先給 Duet。

## 附錄：阿米出現處（zh-TW 鍵在 assets/resources/i18n/zh-TW.json:行；en／ja／zh-CN 同鍵）

「秋前」＝新流程第一年打贏黃巾以前會不會看到（讀碼推論）。

|處（檔:行）|內容／鍵|秋前|新存檔處理|
|--|--|--|--|
|S/ui/life/cocos/LifeProtoScene.ts:1074-1078；D/life-first-visit-hint.json:20；zh-TW:6218|生活圈首訪提示 life.first_hint.step_1「阿米提醒」|**會（春）**|改街坊|
|S/core/systems/AutoPlay.ts:11；BattleUIBridge.ts:2136；zh-TW:10208|代打開啟 battle.autoplay.on|**會（黃巾戰）**|改|
|S/ui/components/DeployPanel.ts:882|委任開啟提示（寫死組字）|**會（黃巾戰）**|改|
|BattleUIBridge.ts:2288-2316、ResultPopupComposite.ts:666、ui-spec/layouts/result-popup-main.json:131-195、D/ami-defeat-tutor.json|戰敗教學卡與免費重打|**會（黃巾戰敗）**|改講話人與卡片名、頭像字|
|MissionDetailPresenter.ts:275、MissionContext.ts:37、HallMissionDialogState.ts:39；zh-TW:3142、3162、3204、1155|任務委任（assign.sub、need_general、ai_hint、AI_ASSIGN）|任務牆若照工項 4 藏起則不會；沒藏會|跟著藏，仍改|
|HallDetailActionStates.ts:76、HallMissionActionRouter.ts:27|寫死「委任交給阿米」|同上|改走資料欄位|
|ui-spec/content/lobby-mission-detail-dialog-states-v1.json:30、61|版面預設文字「委任：由阿米…」|同上|改|
|ui-spec/layouts/gacha-shop-ds3*.json:4145；zh-TW:3206|招募頁「阿米通知」|招募入口藏起則不會|不改（打贏後就是阿米）|
|GuideName.ts:5；zh-TW:3207|ui.guide.name 本身與後備字|（來源）|不改鍵值，改「用哪個鍵」|
|LordsBoardLayout.ts:99、LordsBoardText.ts:10|諸侯榜講話人（大廳「更多」可開）|未藏就會|第一年藏入口|
|YearEndLayout.ts:60、189、YearEndText.ts:10|年終結算講話人|冬季，秋後|不改|
|CeremonyScriptAssembler.ts:261、CeremonyDrawModel.ts:41、CeremonyDrawText.ts:7|典禮司儀稱「頭盔阿米客服」、抽籤|冬季且工項 15 跳過|第二年起照舊；「頭盔」字樣另請劇本看|
|HeroWishes.ts:13、85；HeroWishPickController.ts:118；D/master/hero-wishes.json:3 起 11 處；ui-spec/layouts/hero-wish-pick-main.json:52|年初許願|**不會**：沒找到任何畫面引用這個控制器|之後接上時用資料欄位|
|D/newbie/teahouse-opening.json:26-33|茶館開場「阿米出場」|不會：沒找到畫面引用|之後接上要排到秋後或改人|
|D/antigravity-1217/newbie-guide.json；zh-TW:12946-12953|大廳巡覽 ui.newbie.guide.*（lobby.1 自稱阿米、sortie.2、academy.2）|不會：程式沒引用|接上前改人|
|D/dialogue/lines-1210-teahouse.json（11 處）|茶館台詞庫|載入者未查|開工先查|
|D/academy-guide-steps.json、academy-onboarding-guide.json；zh-TW:6228、6250、6927-6935；AcademyHomeView.ts:19|學府導覽、歡迎台詞列（opening-fewer-taps 那行也在內）|不會（第二年）|照舊阿米|
|AcademyFlowController.ts:817、AcademyFlowView.ts:89；zh-TW:1528|ami_hint「選好少主和教官」|不會|照舊|
|AcademyFlowController 期中回顧；i18n/parts/ACADAMIRECAP.*.json|ami_recap|不會|照舊|
|D/academy-whimsy-config.json:62；AcademyWhimsyPaperView.ts:46|學府怪考卷 amiIntro|不會|照舊|
|D/life-school-random-events.json:41、51、111|學府隨機事件（學府引擎使用）|不會|照舊|
|EnrollmentBeautyEvent.ts:62-63|入學日女師事件（寫死）|不會|照舊（順手改走資料欄位）|
|zh-TW:12104 life.marriage.host|婚事主持|不會（成年後）|照舊|
|LifeSkillPresenter.ts:54-67|同好提示的引導官鍵|畫面只用了另一個鍵，沒看到顯示阿米|不改|
|ui-spec/content/lobby-main-states-v1.json:32、battle-hud-states-v1.json:17|版面樣本文字|是否會實際顯示未查|開工先查|
|D/hero-requests.json、idle-proposals.json|只有註解提到|不會|不改|

三步生活引導（LifeFirstGuide，zh-TW:7180-7183）沒有阿米。


## R30：第一年不寫死洛陽（城名用玩家自選的出生城）

### R30 盤點：寫死「洛陽」（origin/cloud/stack-1228-a @ 1a11c96c4d）

路徑省略 `assets/`。結論：第一年誤用共 3 處畫面（街景標題、城市地圖標題、大廳城池卡），另有 2 處不顯示城名的寫死預設。

| 檔:行 | 原文 | 第一年看得到 | 該換 | 做法 |
|---|---|---|---|---|
| scripts/ui/life/cocos/LifeProtoScene.ts:43,4965 | `${cityNameJson.name}・${place}`（=洛陽・市井大街） | 會（出去逛逛頂欄） | 換 | 改用 homeCityName() |
| scripts/ui/life/cocos/LifeCityMapPanel.ts:9,353 | `${this.city.name}城`（=洛陽城） | 會（城市地圖） | 換 | 標題改 homeCityName()；分區、景點資料照用 |
| resources/data/life-city-map.luoyang.json:3-4 | cityId luoyang、name 洛陽 | 經上兩列顯示 | 資料不改 | 當共用城市骨架，只是不再讀它的 name |
| scripts/ui/scenes/LobbyScene.ts:3115-3116 | 城池卡起點＝profiles[0]（洛陽） | 會（大廳城卡） | 換 | 起點改出生城；沒有該城 profile 時蓋掉 cityName、藏「換城」 |
| resources/data/city-profiles.provisional.json:6-7,27 | 只有洛陽、許昌兩城 | 同上 | 資料不改 | 補各出生城 profile 另案（特產、物價需企劃） |
| i18n 四語 `ui.cityHub.name.luoyang`（zh-TW.json:5784） | 洛陽／Luoyang | 同上 | 鍵保留 | 出生城名改走 `world.city.<id>` |
| scripts/ui/life/LifeMarketRunner.ts:42（呼叫端沒帶 cityId） | 退回第一座（洛陽）物價 | 只影響數值 | 建議換 | 傳出生城；無 profile 仍退回第一座 |
| resources/data/street-passerby-backfill.provisional.json:5（用在 LifeProtoScene.ts:3917） | defaultCityId luoyang | 只影響路人數 | 可不動 | 不顯示城名 |

## 不用換
| 類別 | 位置 | 理由 |
|---|---|---|
| 地圖城點 | world-geo.v1.json、world-city-*owner*.json、CityZhNames.ts:7、`world.city.luoyang` | 真正的洛陽城 |
| 洛陽太學 | Academy*/Luoyang* 程式、academy-*.json、`ui.academy.*`、ACAD* parts、NurtureSkillDefs | 學府名；解鎖要第 4 年（academy-school-unlock.json:8），鎖住的名稱第一年可能看到但屬地名 |
| 歷練卡 | outing-cards.json:424,450「洛陽清匪」 | 地點是司隸洛陽，非玩家城 |
| 角色台詞 | lord-lines、lobby-lines、season/autumn、gift、sun-jian、hall-chat、npc-pool elder:54,690／innkeeper:718、storytelling | 談史事或「別處的洛陽」；出生在司隸的玩家聽「走過洛陽」略怪，可接受 |
| 史事／成語／列傳 | SeasonChronicle.ts:126、ChronicleText.ts:34、generals*.json、紙貴洛陽 | 史實 |
| 未上畫面／非成品 | SeasonShowDemoData.ts:18（UI 無引用）、tests、docs、scratch、artifacts | 玩家看不到 |

## 出生城怎麼取
- **沒有「出生城」欄位**。開局只選州與出身：`GameSession._playerSeatId`（GameSession.ts:1483，getter 5827；存檔 `playerSeatId`，PlayerSaveService.ts:462）、`playerOriginId`。
- 有效州：`session.playerHallMapSeat`（GameSession.ts:5831）；舊檔沒選過退回出身對應州，再退荊州。
- 主城：`resources/data/world-city-start-owner.v1.json` 的 `playerCities[州][0]`（檔內註明第一座是主城）。讀表模組 `core/world/CityStartOwners.ts`，目前沒有匯出取主城的函式。此表不受 worldTableOn 開關影響即可直接查。
- **沒有現成的「取出生城顯示名」函式**。可用零件：`cityZhFallback(id)`（CityZhNames.ts 末段）＋ `tr('world.city.<id>')`。`pickHomeCity`（ui/world/WorldMapPortrait.ts:64）只吃大地圖的歸屬資料，不適合。
- 建議在 CityStartOwners.ts 加：
  `homeCityId(seat) = TABLE.playerCities[seat]?.[0] ?? 'xiangyang'`
  `homeCityName(seat, t) = t('world.city.' + id, cityZhFallback(id))`
- 各州主城：司隸洛陽、豫許昌、兗陳留、徐下邳、青臨淄、冀鄴、幽薊城、并晉陽、涼武威、益成都、荊襄陽、揚建業、交番禺。

## 要總 PM 知道
- 玩家選的是州不是城；「自選出生城」目前等於該州主城。選司隸者出生城就是洛陽（顯示洛陽正確），但開局表另把洛陽列給董卓（playerCities 會覆寫）。
- 同類問題（非洛陽）：LobbyCityHubController.ts:93-97 寫死 `新野／荊州／蜀漢舊部`，城卡的陣營欄仍顯示它，建議一併處理。

## 工時（粗估）
helper＋測試 10、街景與城市地圖標題 10、大廳城卡 20、市場 cityId 5、實機看四語 10 ＝ **約 55 分鐘**（不含補各城 profile；新野欄位另加約 10 分鐘）。
