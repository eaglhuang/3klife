# 春-3「街上認識六少年」：現況與最小做法（只讀碼，沒改、沒實跑）

底：`cloud/stack-1228-b` 4529d8d9e；16 步表：`cloud/D-quality` 7ba2e5e39。`S`＝assets/scripts，`D`＝assets/resources/data。B 線的回覆尚未收到。

## 現況
1. **六人**：zhao-yun、huang-yue-ying、guo-jia、cai-yan、lu-su、sun-shang-xiang（`D/first-year-flow.json`），少年版 15 歲。
2. **開場**：新流程開關開時，開局名冊直接換成六人（`S/core/managers/GameSession.ts` `_startNewGameWithSixYouths`）；開關預設關（預覽 `?firstYear=1`）。但開場畫面的十連**照碼仍會出現**（`S/ui/core/DestinyOpeningController.ts` 只關掉紅顏），按確定後抽到的人不入冊（沒實跑）。和 16 步表「開局十連後」要一起對。
3. **大街**：名冊在世者會進大街名單（`S/ui/life/cocos/LifeStreetEntry.ts`）。現成「初識」是進街時挑一位名單內未見者（沒站出來的人也算）跳提示（`LifeProtoScene.ts` `meetFirstTimeGeneral`），寫入既有存檔欄位 `firstMeetGeneralIds`。**大廳看見武將也會跳同一句、寫同一欄位**，不能代表街上認識。
4. **缺圖（最大的洞）**：大街只用全身圖，六人只有趙雲、蔡琰有（`assets/resources/sprites/generals/chibi/`），其餘四人照碼不會站上大街（沒實跑）。
5. **訪客池** `life-street-visitor-pool.json`：六人中只有蔡琰，已擁有者會排除。**不用改**。
6. **目標卡**（`FirstYearGoals.ts`）沒有「認識六少年」這一張。

## 最小做法
**方案一（建議）：進街跳相遇對話**
- 第一年春、新流程：每次進大街取下一位還沒認識的少年，用現成街頭對話框放初見台詞（`D/recruit-lines/zh-TW/first_meet_protagonist.json` 六人都有），交情 +10。
- 要避免重複：現成提示用的是**同一組台詞**，六少年在新流程第一年應跳過它（大廳、大街兩處），否則同一句會出現兩次。
- 改檔：新增 `S/core/systems/FirstYearMeet.ts`（純邏輯）＋`LifeProtoScene.ts`、大廳初見接線＋測試。
- **不加存檔欄位**：在 `firstMeetGeneralIds` 記 `street:<id>`。查過讀它的只有兩處初見提示、存檔正規化（保留任何非空字串）與伺服器型別檢查（陣列），沒看到成就或圖鑑計數。**不動**訪客池。
- 交情用 `FriendshipService.add`：名冊武將可用、會進存檔；它本身不觸發存檔，要排在記「已認識」（會存檔）之前。
- 代價：要進街六次；缺全身圖者的對話頭像能否退用大頭沒驗。

**方案二：人站街上、點了才算認識**：改點人對話；要先補四張全身圖，否則只認得到兩人。

兩案都**不要**用「把少年從名冊拿掉」做逐一認識：蔡琰會以成年訪客版出現、年齡閘失效，名冊少於兩位少年時新流程也認不出。所以大廳一開始仍看得到六人，「初識」只是劇情層，需 PM 接受。

## 18 歲以下
- 提親、喜酒、酒宴、戀愛門檻在新流程百姓年已擋（依本版提交與 `AdultGate.ts`，未逐項實測）。
- 酒詞過濾是整句清單：郭嘉的抽卡台詞提到酒、魯肅的提到對飲（`general-gacha-lines.json`），都不在清單；開場十連是否會播到沒查，新寫台詞也不會自動擋。
- 郭嘉初見句「可以陪你聊到天亮」建議 PM 看過。
- 選美內容含三位少女，有沒有年齡閘沒查。

## 要裁定
方案一或二；大廳先看得到六人是否可接受。
