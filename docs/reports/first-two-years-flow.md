# 新存檔「按開始 → 第二年春」流程盤點（origin/cloud/stack-1227-b @ f9bfa3453c，只讀程式，沒有實機跑）
代號：L=assets/scripts/ui/scenes/LobbyScene.ts；GS=core/managers/GameSession.ts；OP=ui/core/LobbyOpeningPanels.ts（未寫前綴者都在 assets/scripts/）。工時＝代理實作加單元測試的分鐘估計。

## 一、逐步盤點
| # | 步驟｜現在行為（檔:行） | 判定 | 要改哪些檔 | 分 |
|---|---|---|---|---|
|1| 標題按開始→載入→大廳（ui/scenes/LoginScene.ts:197；L:1161 判新玩家） | 可沿用 | 無 |0|
|2| 第一幕自動長卷 4 段：古文／全息頭盔信／像素回憶／漩渦→「宿命轉蛋」（core/systems/NewPlayerOpening.ts:36-41；L:5681） | 衝突 | NewPlayerOpening.ts、OpeningIntroController.ts、語系 ui.opening.intro.*；等 Antigravity 劇本 |40|
|3| 「致你的一封信」整頁（L:5763；OP:256；語系 copy.letter.opening.*） | 衝突（收起不刪） | 新流程略過 openLetterThen，並把信記成已讀 |10|
|4| 選州→選出身，標題已是「你是在哪裡醒來的？」（ui/coreux/OriginRegionOpening.ts、OriginPickText.ts；預設豫州） | 可沿用（12 種出身的身分台詞要企劃看一遍） | 文字 |15|
|5| 六名將逐一登場說「主公…」（core/systems/InitialGeneralShowcase.ts:42；L:5763） | 衝突 | NewPlayerOpening.ts（新幕序不含 showcase） |15|
|6| 宿命轉蛋：免費十連、無限重轉（ui/core/DestinyOpeningController.ts；gacha-config.json destiny-pool） | 衝突（時機） | 移到黃巾戰後，見二① |（併入①）|
|7| 確定後彈「少年三選一」趙雲／關羽／諸葛亮（L:4384；data/starter-youth-config.json） | 衝突 | 移到第二年春，見五 |（併入⑤）|
|8| 開新局（GS:5256）：十將＋紅顏＋少年＋7 歲「X之少主」幼苗（GS:5280）；出身禮物在此發（OP:234） | **衝突（最大）**：一無所有的人有武將、紅顏、孩子 | GS、StarterRosterService.ts：新增不含轉蛋的開局（幼苗、紅顏關閉；六位少年以 youth 版入冊，不登記成義子） |150|
|9| 紅顏／幼苗 toast（OP:flushPendingBeauty） | 衝突 | 隨 #8 消失 |0|
|10| 直接進「幕府大堂」：金銀玉糧兵、任務牆、出征／武將／內政／培育／商城（L:6831） | **衝突（最大）** | 第一年主畫面改生活層（LifeProtoEntry.ts:131 已可開），大堂第二年才開 |180（含推進一季）|
|11| 三段引導：宿命之將→出征→武將（core/systems/OnboardingTutorial.ts；ui/core/OnboardingFlowController.ts） | 衝突 | 兩檔＋語系；第一年改用生活引導（ui/life/LifeFirstGuide.ts 可沿用） |40|
|12| 開場商品 29.99 彈窗：選主將觸發、首戰後出（data/opening-offers.json；core/systems/OpeningOffer.ts:132） | 衝突（首勝立刻推銷） | L:2015 加第一年閘 |（併入二②）|
|13| 出生就能進學府：少年 15 歲＝入學 15 歲，ACADEMY 階位 1（data/officer-feature-unlocks.json；ui/core/AcademyFlowController.ts:763、919） | 衝突 | 見④ |（併入④）|
|14| 首戰＝虎牢關 對呂布（data/stage-season-schedule.json；L:12529；BattleEntryParams.ts:244 教學戰） | 衝突 | 見③ |（併入③）|
|15| 生活鈕常駐；「出去逛逛」首戰後開、由「家臣」帶逛（L:1388/1390；data/life-street-open.json；ui/life/StreetFirstVisit.ts） | 要改：第一年春就要能逛，帶路人改撿到你的路人／少年 | StreetOpenGate.ts、life-street-open.json、StreetFirstVisit.ts、StreetEntry.ts |60|
|16| 找工作／小遊戲（ui/life/work/*） | 可沿用；「第一份工」「找住處」的劇情節拍沒看到 | 劇情節拍歸劇本與 F/D | 未估 |
|17| 茶館開場節拍（core/systems/newbie/TeahouseOpeningFlow.ts） | 有型別與資料、沒有任何畫面引用；內容未查 | 可評估接手開場 |未估|
|18| 推進一季：只在大堂右下（resources/ui-spec/layouts/lobby-hall-screen.json）；生活層只有除錯鈕（LifeProtoScene.ts:1402） | 要改 | 生活層加正式「過一季」，走 L 的 _advanceSeasonWithSalaries |（併入 #10）|
|19| 換季：府庫發薪與欠薪警告（L:9010）、季報／小報／事件／媒人（GS:9483）、入學令每季+1（GS:4542） | 衝突（普通人給少年發俸、被說親） | L、GS：第一年不發薪、不跑媒人與天下事件 |（併入二②）|
|20| 第 3 季季報預告守城；第 4 季末年終守城對夏侯惇（core/systems/YearEndDefense.ts；L:9076） | 衝突 | 新流程第一年跳過 |（併入二②）|
|21| 年末頒獎典禮，司儀「頭盔客服史小境」、家族排名（annual_ranking/CeremonyScriptAssembler.ts:102-105） | 衝突（洩底） | 第一年改成過年，不開典禮 |（併入二②）|
|22| 冬：「交情最深者想去學府」 | 目前沒有這段 | 生活層交情＋劇情（F 估交情） |60（只算接點）|
|23| 第二年春入學 | 要改 | 見④⑤ |（併入）|
已確認不用改：諸侯來訪面板第一年本來就不顯示（ui/core/LobbyPopupGuards.ts:10）。

## 二、專節
### ① 根據地保留、轉蛋移到打贏黃巾後
- 根據地：照舊寫 playerOriginId／playerSeatId（OriginRegionOpening.ts），不用動。出身禮物從 onNewGame（OP:234）改到新開局完成時發。
- 現在 confirm 會呼叫 startNewGameFromDestiny→startNewGame，**整局清空**（GS:5263）。戰後不能用這條路，要新增「把抽到的十位加入現有名冊、宿命名將設主將」的入冊方法。
- 抽法不變：destiny-pool 一次 10 位、恰 1 位宿命名將（張飛/魏延/夏侯惇/張郃/孫策/甘寧）、其餘 common/rare 男性、免費無限重轉。DestinyGacha/DestinyPool 不改；只改觸發點（戰後回大廳、clearedStageIds 含黃巾關、名冊尚無宿命名將）與標題「名聲傳開，有人來投靠」。
- 中途關遊戲要能接回：用 openingPhase 同款字串或新旗標。
- 紅顏（support-pool 抽 1）要不要跟著移：**待裁定**。池內有黃月英、蔡文姬，會和六位撞人；排除就改了機率。
- 檔：OP、DestinyOpeningController.ts、DestinyPool.ts（只加入冊函式）、GS、L、語系。約 120 分。

### ② 第一年太早出現的東西（建議：新流程且第 1 年一律藏，第二年春解鎖）
| 項目 | 解鎖條件現值 | 建議 |
|---|---|---|
| 幕府大堂與底列（出征/武將/內政/培育/商城） | 開場結束即開（L:6831） | 第二年開；秋季黃巾戰由劇情事件進編制 |
| 任務牆／監獄／轉蛋／內政／商店／學府／結緣／祠堂 | 官職階位 1＝開局（officer-feature-unlocks.json） | 加年份閘，不動階位表 |
| 出征 | 開局即可，春季開虎牢關、長板坡（配額 [2,2,1,1]） | 第一年只有秋季黃巾戰；正式六關第二年起 |
| 推進一季 | 開局即有 | 保留，放生活層，不顯示發薪數字 |
| 首年目標牌（首勝→招募→內政→結親→親子談話→榜前三；data/master/year1-goals.json） | 第 1 年開局即掛（L:1189；LobbySeasonPanels.ts:175） | 新流程整組不掛（6 項有 4 項衝突）；要另寫生活版目標屬企劃 |
| 今天三件事（推進一季／派任務／看名冊） | 第 1 年首勝後（LobbySeasonPanels.ts:111） | 第一年不出 |
| 開場商品 | 有主將且非教學戰 | 第二年後 |
| 日報、市井趣味彈窗、紅顏展示、媒人 | 非新玩家就開（L:1296、GS:9483） | 第一年關 |
| 年終守城／典禮 | 第 1 年第 4 季（YearEndDefense.ts） | 新流程第一年跳過 |
| 風雲榜入口、天下局勢、諸侯事件 | 風雲榜入口條件未查 | 第一年藏 |
建議做一個共用判斷「isCivilianYear(session)」集中使用。約 200 分。

### ③ 首戰改城外黃巾小仗
現有 12 關（data/encounters.json）沒有任何黃巾關。
| 候選 | 地圖（5 路×8 格） | 敵將（武/統/HP） | 敵開場兵 | 備註 |
|---|---|---|---|---|
| theme-night-ruxu 濡須（**地圖最接近**） | 幾乎全平地，僅 2 格林 | 張遼（未查數值） | 騎、步、盾 | 夜戰霧天、night-raid 要改掉 |
| encounter-002 長板坡 | 林＋河共 7 格 | 曹操 82/99/1728 | 弓、步、弓 | 太硬 |
| defense-tier-1 | 全平地 | 夏侯惇 | 工×3、步、盾 | 是守城規則，不適用 |
作法：新增一關 yellow-turban-outskirts：抄 ruxu 地形、bg_normal_day、SUNNY、battleTactic normal、battleKind field，不放進 stageOrder，但排在 encounters 清單最前（L:12529 取第一個未通關）。
- 敵將用現有 zhang-liang-enemy 張梁（武84 智70 統78 HP1520）或另做「黃巾小頭目」（要立繪）。開場兵步×2；教學戰本來就不擺開場兵（EnemyInitialDeployment.ts:42）。
- 兵種數值固定（troops.json 血/攻/防：步 120/35/25、騎 100/40/20、盾 150/20/35、弓 80/30/15）。
- 我方主將只能是少年：趙雲 0.8 倍約 武79 統77 HP1292，孫尚香 武56 HP1086，都低於張梁原值。85% 首勝率要靠 A 線模擬決定是否降敵將數值。教學戰另有保護：敵將必應單挑、單挑血量下限 0.5、每回合可派 2 隊、兵源下限 5000（core/config/Constants.ts:88-157；5000 兵是否配合「小仗」要看手感）。
- 檔：encounters.json、語系、L（秋季觸發）、BattleEntryParams（不用改）。約 90 分。

### ④ 第二年春保證一張入學令
- 現況：item-config.json periodicGrants「academy_admission_season」每季結算 +1、封頂 3、溢出折 5000 金（GS:4542；ItemCommands.ts:230）。起始庫存沒有入學令。
- 第一年只要鎖住學府，推到第二年春自然有 1～3 張；仍建議在進第二年春時「若 count<1 就 item.grant 1」（冪等旗標），防舊季發放失敗。第一年滿 3 張後的溢出金是否要停發：待裁定。
- 另一道門檻：入學至少要 1 位教官（AcademyEnrollRules.ts:enrollBlockReason）。第一年沒轉蛋、戰後才抽，**要確認第二年春手上一定有教官**（新存檔是否自帶教官卡／教官券：未查）。
- 年齡：少年 15 歲、每季 +0.25，第二年春 16，可入學。學府 36 回合期間外界時間凍結（GS advanceSeason 開頭），「同學」不需各自入學。
- 檔：AcademyFlowController.ts、L、GS。約 60 分。

### ⑤ 六選一（取代三選一）
| 武將 | generals.json | 少年 0.8 倍 武/智/政、HP | 立繪／頭像／半身／Q 頭／chibi |
|---|---|---|---|
| 趙雲 zhao-yun | 有 | 79/66/59、1292 | 有/有/有/有/有 |
| 黃月英 huang-yue-ying | 有 | 22/70/62、948 | 有/有/有/有/無 |
| 郭嘉 guo-jia | 有 | 21/79/78、1180 | 有/有/**無**/**無**/**無** |
| 蔡文姬 cai-yan（資料名「蔡琰」、faction=enemy 非魏） | 有 | 9/61/64、855 | 有/有/有/**無**/有 |
| 魯肅 lu-su | 有 | 45/77/76、1089 | 有/有/**無**/有/**無** |
| 孫尚香 sun-shang-xiang | 有 | 56/46/45、1086 | 有/有/有/**無**/**無** |
- **少年圖六位都沒有**（少年版沿用同 id 成人圖，資料原年齡多為 30）。要出六張少年立繪（衣著端莊），不含在工時。生活層走動需要的 Q 版圖缺哪些，請 F/D 再對生活層素材表（本次只看 sprites/generals）。
- 畫面：youth-pick-main.json／.portrait.json 只有 5 列（BtnYouthPick0～4、卡高 760、列距 104）；加第 6 列要卡高約 864，直橫要各看，或改 3×2。L:4384 一帶的 [0..4] 改 [0..5]。
- 資料：starter-youth-config.json candidates 換六人；DEFAULT_STARTER_YOUTH_CONFIG（StarterYouthService.ts）同步；語系四份加 card.<id>、popup_speaker.youth-pick.by-id.<id> 各 5 組，subtitle「三位少年…其他兩位以後靠轉蛋」改寫。
- 流程：選的不是「收進名冊」（六位第一年已在），而是「誰先入學」，交情最深者預設選中。
- 約 90 分。

### ⑥ 需要的新存檔欄位（只列清單，不寫；請總 PM 問過再加）
1. storyFlow（版本號）：新流程存檔的記號。
2. storyStage：醒來／黃巾戰前／戰後待投靠／第一年冬／入學，用於中途接回（也可沿用 openingPhase 字串，上限 32 字，但開場結束會清成 null）。
3. 入學令保底已發旗標（或用 item.grant 的 sourceRef 冪等，可免欄位）。
4. 六位少年交情：生活層現有 lifeBonds 能不能用，未查（F/D 估）。
- 舊存檔判別：有存檔且沒有 storyFlow → 一律照原流程，所有年份閘不生效。只有「完全沒存檔」走新流程。舊流程開場走到一半的存檔（openingPhase 非空、無 storyFlow）照舊幕序接回，所以舊幕序程式要保留。

## 三、照新流程走一遍（做完後的預期）
| 順序 | 玩家看到 | 工作 | 分 |
|---|---|---|---|
|1| 開始→失憶醒在城裡的長卷（無信、無頭盔） | 開場幕與文字 |50|
|2| 選州、選身分 | 文字校 |15|
|3| 直接進生活層，被路人撿到；無名將登場、無轉蛋 | 略過 showcase、引導重寫 |55|
|4| 一無所有開局（六少年在城裡） | 新開局路徑 |150|
|5| 春夏：逛街、工作、過一季 | 生活層當主畫面＋過季 |180|
|6| 帶逛改由路人／少年 | 首訪改接 |60|
|7| 第一年看不到大堂、目標牌、商品、守城、典禮 | 年份閘 |200|
|8| 秋：城外黃巾小仗 | 新關卡＋觸發 |90|
|9| 戰後「名聲傳開」十連 | 轉蛋移位 |120|
|10| 冬：過年、交情最深者想去學府 | 劇情接點 |60|
|11| 第二年春：六選一、入學令、大堂開放 | 六格、入學閘與保底、解鎖轉場 |210|
|12| 舊存檔不受影響；新存檔真點擊走一遍、直橫截圖 | 相容測試＋驗收 |150|
**合計約 1340 分**（約 22 小時代理工時）。不含劇本、六張少年立繪、缺的 Q 版圖、生活層六人作息與交情（F/D）、首勝率模擬（A）。

## 四、要裁定／未查
- 裁定：紅顏是否一起後移；第一年是否停俸祿與入學令溢出金；第一年首戰主將由誰（建議交情最深的少年，或玩家任選）。
- 未查：實機畫面（全部由程式推得）、新存檔的教官卡來源、生活層的交情欄位與六人素材、風雲榜入口條件、出身台詞是否合「普通人」、張遼數值。


---

## 附錄：按開始到第一堂課逐下點擊

### 新存檔「按開始 → 學府第 1 堂課」逐下點擊盤點
基準 origin/cloud/stack-1227-b @ 794fd5192d。全部是讀碼推算，沒有實機點過。
路徑前綴 assets/scripts/：L=ui/scenes/LobbyScene.ts；AF=ui/core/AcademyFlowController.ts；GS=core/managers/GameSession.ts；OP=ui/core/LobbyOpeningPanels.ts。分＝代理實作加單元測試的估計分鐘。
不用點：開場長卷 4 段約 4.8 秒自動播完（ui/core/OpeningIntroController.ts:66；「略過」可按可不按）。

## 一、逐下清單（一定；最少路徑 20 下）
| 下 | 畫面｜按什麼 | 檔:行 | 能不能省 | 怎麼省（分） |
|---|---|---|---|---|
|1| 標題｜開始 | ui/scenes/LoginScene.ts:197 | 不能省 | |
|2| 致你的一封信｜關信鈕 | OP openLetterThen；L:5822 | 需裁定 | 併進長卷或收信箱（15） |
|3| 選州（預設豫州）｜下一步 | ui/coreux/OriginPickPage.ts:64 | 需裁定 | 州、出身、確認併成一頁一鈕，省 2（40） |
|4| 選出身（預設當地第一個）｜下一步 | 同上 | 可合併 | 併入第 3 下 |
|5| 確認頁｜是 | 同上 action=yes | 可直接省 | 併入第 3 下 |
|6| 六名將登場（一頁六人）｜繼續 | L:5928；ui/core/InitialShowcaseController.ts | 需裁定（信→登場→轉蛋是既有裁決） | 併進宿命池或自動進下一幕（15） |
|7| 宿命池十連｜確定（揭曉自動播） | ui/kit/UiTenPull.ts:241 | 不能省 | |
|8| 少年三選一｜選一位（預設趙雲） | L:4411、4453 | 需裁定 | 用預設、日後可換（10）。下方建議保留 |
|9| 新手引導 1/3｜下一步 | core/systems/OnboardingTutorial.ts；OP nextTutorial | 可直接省 | 純說明（20） |
|10| 引導 2/3｜下一步 | 同上 | 可直接省 | 同上 |
|11| 引導 3/3｜開始遊戲 | ui/core/OnboardingFlowController.ts | 可合併 | 改成一張卡，鈕直接是「送他上學」 |
|12| 幕府大堂｜推進一季（新局入學令 0 張，季結才發 1 張） | GS:9400、4561；L:9337 | 需裁定 | 開局送 1 張入學令，12、13 兩下都省（15） |
|13| 換季合一頁／收入畫面｜收下 | L:9398（_seasonWrap.show） | 需裁定 | 同上 |
|14| 大堂底列｜培育 | ui/core/LobbyCityHubController.ts:44 | 可合併 | 引導卡直達學府（40） |
|15| 子選單｜學府 | 同上；L:2836 | 可合併 | 併入第 14 下 |
|16| 入學畫面（預設子嗣與教官）｜確認入學 | AF:622、1001 | 不能省 | |
|17| 支援編組｜確定 | AF:1019、2511、2602 | 可直接省 | 首次或只有客卿時不開（20） |
|18| 阿米歡迎框（第 1 回合）｜知道了 | data/academy-guide-steps.json welcome；AF:650、2877 | 可直接省 | 改成畫面內台詞列（20） |
|19| 修業畫面｜點課程（看預估） | AF:750 tapCourse | 可合併 | 第一堂點一下就練（15） |
|20| 同一課程｜再點一下，上第 1 回合 | AF:751-757 | 不能省 | |

## 二、可能出現（不算在 20 下內）
| 彈窗／分支 | 條件與位置 | 多幾下 | 能不能省 |
|---|---|---|---|
| 每日靈玉領獎 | 新玩家先扣住，開場、信、引導走完才跳（L:1763、4965） | +1 | 可直接省（收信箱，15） |
| 登入黃金／糧草領獎 | 有入帳才跳（L recordLoginAt 後 reward） | +0～1 | 未查首日是否有值 |
| 開場商品彈窗 | 選主將觸發（core/systems/OpeningOffer.ts:123；L:1405） | +1 | 未查新局當下是否會開 |
| 換季性格事件／諸侯來訪／小報等 | 推進一季後（L:9398 起） | +0～3 | 有選項的要選 |
| 第 13 下改走商城買入學令（起始精元 1500，令 20） | AF:1333；L:2546；core/systems/ItemShopPricing.ts:38 | 取代 12、13：進商城、點品項、再點確認、關閉＝4 下 | 比推進一季多 2 下 |
| 結算確認（第 1 回合練完後） | AF:680 btnAcConfirm | +1（不算「上到課」） | 可合併 |
| 紅顏／少年投靠訊息 | OP flushPendingBeauty，toast | 0 | |
| 十連「略過」、長卷「略過」 | 玩家自選 | 各 +1 | |

## 三、合計
- 現在最少：**20 下**（與總PM實測約 20 下相符）。常見情況加靈玉領獎等約 21～24 下。
- 只做「可直接省／可合併」，不需裁定：拿掉引導 1、2（-2）、培育學府併一下（-1）、編組（-1）、阿米（-1）、首堂單點（-1），確認頁（-1）→ **13 下**。約 135～155 分。
- 加上需裁定項：信（-1）、地區出身再併（-1）、登場（-1）、開局送入學令（-2）、引導第 3 下併入「送他上學」鈕（再 -1）→ **7 下**：開始、出身一頁確定、十連確定、選少年、送他上學、確認入學、點課程。合計約 215～235 分（不含裁定等待與實機驗收）。
- 少年也用預設則 6 下，但會少掉唯一的「選人」決定，不建議。
- 建議先做：開局送 1 張入學令（15 分省 2 下，也免掉新手看到「入學令不足」）。

## 四、未查／需實機確認
- 支援編組在只有客卿教官時，「確定」是否一定可按；手機直版按鈕配置。
- 引導卡是否擋住底列（能否不看完直接點培育）。
- 換季後實際跳幾頁（_seasonWrap 是否啟用）；首日領獎彈窗實際張數。
- 參考的 origin/cloud/B-intel docs/reports/first-two-years-flow.md 是「改版流程」規劃，不含點擊數。
