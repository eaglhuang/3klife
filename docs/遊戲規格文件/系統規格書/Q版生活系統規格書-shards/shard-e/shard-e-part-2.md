  "meetTypes": [
    { "id": "couple",   "when": { "relation": ["spouse", "courting"] },            "symbol": "S_HEART",   "fd": 2,  "mood": 4,  "bond": 1 },
    { "id": "friend",   "when": { "friendshipMin": 20 },                            "symbol": "S_LAUGH",   "fd": 2,  "mood": 3,  "infoChance": 0.1 },
    { "id": "acquaint", "when": { "friendshipMin": -19, "friendshipMax": 19 },      "symbol": "S_TALK",    "fd": 1,  "mood": 1,  "introChance": 0.1 },
    { "id": "rival",    "when": { "friendshipMax": -20 },                          "symbol": "S_SPARK",   "fd": -1, "mood": -3, "peaceMaker": true },
    { "id": "enemy",    "when": { "relation": ["nemesis", "feud"] },               "symbol": "S_SPARK",   "fd": -2, "mood": -5 }
  ],
  "dailyPairCap": 1,
  "perGeneralSeasonFdCap": 6,
  "cooldownRealSec": 15,
  "dialogue": {
    "topic": "pickplace_meet",
    "params": ["speakerGender", "listenerGender", "relationTags", "favorability", "mood", "scene", "season", "worldEvent"],
    "fallbackLinesKeyPrefix": "life.pickplace.meet",
    "fallbackVariants": ["mm", "mf", "ff", "fm"],
    "fallbackLinesPerType": 6
  }
}
```

> 文字一律 i18n key（第 8 章規則），上例只用 id。`life_pickplace_*` 行為代號實作時補進 `friendship-action-weights.json`（各帶 `label`）；`perSeasonCap` 合計 ≤ 6。

#### 6.8.8 驗收

1. 長按 0.35 秒抓起、拖曳、放下，手機拇指單手可操作；短按仍開圓形選單。
2. 張飛放酒館 `love`（開心符號＋台詞＋留 1 時段），放藏書閣 `hate`（抱怨後走回）；諸葛亮反過來；`neutral` 走「？」演出。連放同一討厭場景 3 次後拒絕被抓。
3. 打烊、滿員場景放下都視為 `neutral`，不扣次數。
4. 放到另一位武將身上：夫妻（愛心）、好友（大笑）、普通（對話泡）、宿敵（吵架）各走一次；台詞經台詞框架，帶性別參數，離線備援四種性別變體都有。
5. 同一對武將同日第 2 次相遇不再加友誼；每武將每季因本玩法友誼總量 ≤ +6；15 秒冷卻、60 秒 8 次上限有效。
6. 被占用中武將、5 歲以下、傷重者、主角代理頭不能抓；他國訪客可抓但不加友誼。
7. 抓放本身不扣每季 6 次；放到武將身上且友誼有變動才扣 1 次；被季上限擋下不扣。
8. 所有友誼變動經 `FriendshipService.add`；客戶端不直接改值；重新登入後一致。

### 6.9 抓起放下延伸玩法 `pickPlaceExt`（使用者 11/28 本人勾選：6 項全做；數值由 PM 暫定，全放 JSON）

> 來源：6.8 原列 5 個延伸點子，使用者本人勾選全部要做，並新增「放小孩進私塾」「抓小偷給治安官」兩項。本節把「待使用者勾選」轉為正式規格。**只有規格，不含程式**；實作卡由總 PM 另開。

#### 6.9.0 六項總表與共用規則

| # | 代號 | 玩法 | 放下對象組合 | 接哪個既有框架 |
|---|---|---|---|---|
| 1 | `rivalBrawl` | 宿敵大吵：勸架或煽風 | 武將 → 宿敵武將（meetType `enemy`／`rival`）| FRD、6.4 單挑邀約 |
| 2 | `drinkContest` | 酒館拼酒小遊戲 | 武將 → 武將，或雙方都在酒館 | FRD、RWD（小）、舉止簿 |
| 3a | `pat` | 摸頭 | 成年武將 → 0～4 歲幼童 | FRD、幼年環境（`結緣生育輔助道具與幼年環境功能規格書`）|
| 3b | `matchmaker` | 媒人撮合 | 單身男 → 單身女（或反之）| 既有姻緣流程（FEM-03，11/26 裁決已併單一姻緣流程），**不另開流程** |
| 4 | `trainDrop` | 練兵場對練 | 武將 → `mil_arena`／`mil_barracks`／`mil_range` | SKL（小經驗）、FRD |
| 5 | `tutorEnroll` | 把小孩放到武將旁邊，機率加入其私塾 | 5～14 歲孩子 → 有開班的武將 | 武將私塾補習班（`doc_spec_1280`）、ITM（推薦卡）|
| 6 | `thiefCatch` | 把小偷放到治安武將旁邊，機率破案 | 小偷 NPC → 治安武將 | RWD、QST（治安巡查）、城池治安（`CITY-RIOT-01`）|

**共用規則（六項皆適用，6.8 的限制全部沿用）**

1. **判定順序**：放手後先判定 6.8.3 的 `meetType`／場景，再依下表「觸發條件」看是否進入延伸玩法；條件不符則退回 6.8 原本的相遇聊天或建築反應，不丟錯誤。
2. **友誼防刷（合併上限）**：6.8 基本相遇的「每武將每季 ≤ +6」不變；**延伸玩法另設合計每武將每季 ≤ +4**（`perGeneralSeasonFdCapExt`），兩者互不佔用，總上限 +10。同一對武將（無序）每日（生活時鐘轉 1 圈）對**同一種延伸玩法**只有第 1 次加友誼，之後只有演出與台詞。
3. **次數成本**：沿用 6.8.4——抓放本身不扣每季 6 次；只有「友誼有變動」的那一步才扣 1 次；被季上限擋下不扣。`pat`、`tutorEnroll`、`thiefCatch` 的結果不是武將間友誼，**不扣**每季 6 次，改用各自的每日／每季上限（見各項）。
4. **占用（OCC）**：延伸玩法**不新增占用類型、不寫占用**；被 OCC 占用中的武將不能抓、也不能當放下對象（6.8.5）。一切「停留／自動對練」都是 6.8.6 的 `lifeClock` 覆寫（最長 1 個時段）。出征、學府、閉關、待產者全數排除。
5. **伺服器權威**：所有友誼、經驗、獎勵、報名經伺服器 API，單機版走本機 adapter；客戶端只播演出。位置覆寫不存檔。
6. **台詞**：全部走台詞共用框架 `dialogue.request`，共用參數同 6.8.3（`speakerId`、`listenerId`、`relationTags`、`favorability`、`mood`、`scene`、`season`、`worldEvent`），**必帶性別參數**（`speakerGender`、`listenerGender`，用於稱呼與語尾；幼童與小偷也要帶性別）。離線備援罐頭句每個 `topic` ≥ 6 句，含 `mm／mf／ff／fm` 四種變體，進 `life-pickplace-ext.json` 的 `fallbackLinesKeyPrefix`（i18n key，不存中文字面）。
7. **性別與年齡一致性**：稱呼與演出以性別參數決定（例如「大叔／大姐」「小弟弟／小妹妹」），不寫死男性。懷孕待產、傷重者不能參與（6.8.5）。
8. **他國訪客**：只做演出，不加友誼、不給獎勵、不計報名；`thiefCatch` 若治安者是訪客則不成立（只有我方家臣可擔任）。

#### 6.9.1 宿敵大吵 `rivalBrawl`

| 項目 | 規則 |
|---|---|
| **觸發條件** | 6.8.3 判定為 `enemy`（宿敵／仇人）或 `rival` 且友誼 ≤ −30；雙方都在畫面、未被占用；`rivalBrawl` 當日該對尚未結算過 |
| **演出** | 兩人頭頂閃電連線（`S_SPARK`），Q 頭互推、對吼 4～6 秒；畫面下方出現兩顆大按鈕：**【勸架】**、**【煽風】**（≥ 44 像素，6 秒不點視為放任：吵完各自走開，友誼 −1、心情 −3，同 6.8.3 `rival`）|
| **勸架機率** | `p_calm = clamp(0.30 + 0.5 × (1 − (stubbornnessA + stubbornnessB) / 200) + 0.10 × avgFriendLevelToPlayer, 0.05, 0.90)`；`avgFriendLevelToPlayer` 為雙方對主角友誼級別平均（0～1，≥ +20 為 1）。成功：兩人友誼 **+1**（`life_pickplace_calm`）、心情 ±0、旁邊跳「謝了」；失敗：友誼 −1、心情 −3。任一方 `stubbornness` ≥ 90 勸架一律失敗（頭上「哼」）|
| **煽風機率** | `p_duel = clamp(0.30 + 0.004 × (stubbornnessA + stubbornnessB) / 2 + 0.20 × (任一方 Brave) − 0.20 × (任一方 Loyal 且對主角友誼 ≥ +40), 0.05, 0.90)`。成功：兩人說「來打！」，**只發出單挑邀約**，由 6.4 的接受率與流程接手（單挑的次數、傷勢、友誼規則全部照 6.4，本節不重複）；失敗：兩人瞪一眼各自走開。煽風本身友誼 −1（`life_pickplace_provoke`），**對雙方好感都扣**，不扣主角每季次數 |
| **上限** | 每對每日 1 次大吵結算；每季「煽風」最多 2 次（`provokeSeasonCap`）；勸架無季上限但加友誼受 6.9.0 合併上限；每次大吵冷卻同 6.8.4 的 15 秒 |
| **台詞** | `topic: "pickplace_brawl"`，子類 `brawl_calm`、`brawl_provoke`、`brawl_fail`；性別參數決定罵人用語強度（台詞框架出，不寫死）|
| **占用／友誼** | 不寫 OCC；友誼走 `FriendshipService.add`；煽風接 6.4 單挑時，輸方傷勢規則由 6.4.1 決定 |

#### 6.9.2 酒館拼酒小遊戲 `drinkContest`

| 項目 | 規則 |
|---|---|
| **觸發條件** | 場景為 `mkt_tavern`，且：①兩位武將**都被放進酒館**，或 ②一位在酒館、另一位被放到他身上；雙方皆成年（≥ 16 歲）、未被占用、不是「滴酒不沾」（`life-profile.json` 新增旗標 `abstain`，預設 false）、`mood` ≥ −20；酒館營業中、人數未滿 |
| **玩法** | 自動進入 5 拍節奏拼酒（約 12 秒）：每拍玩家點一次「乾杯」鈕，**點在節拍視窗內**＝替雙方加油，視窗外＝不加分；玩家可點任一方頭像「站台」，該方 `hits` 加權 ×1.5 |
| **勝負公式** | `drinkPower = 40 + 0.3 × vitality + 15 × likesWine − 10 × fatigueFlag + rand(0,10)`（`likesWine`＝`affinityTag.wine ≥ 70`）；`pWinA = clamp(0.5 + (drinkPowerA − drinkPowerB) / 200 + 0.05 × (hitsA − hitsB), 0.1, 0.9)`，亂數由 `seed` 決定可重現 |
| **結果** | 贏家：心情 +3，**雙方友誼 +2**（`life_pickplace_drink`，輸贏皆加，因為是一起喝）；輸家：頭上酒氣符號，心情 −2，並進入「微醺」旗標——下 1 個時段作息改去 `home_general` 睡覺（`lifeClock` 覆寫）；雙方都是 `likesWine` 時多 1 句專屬台詞，且**稀有舉止機率 ×2**（沿用 6.8.2 `propBonus`）|
| **上限** | 同一對每日 1 次；每武將每日最多參加 2 場（第 3 場說「喝不下了」）；每季每武將因拼酒獲得友誼 ≤ +4（含在 6.9.0 合併上限內）|
| **獎勵** | 無實體獎勵（只有友誼與舉止簿）；舉止簿觸發後照 5.8 規則 |
| **台詞** | `topic: "pickplace_drink"`，子類 `drink_win`、`drink_lose`、`drink_both_like`；參數加 `drinkResult`、`likesWine` |
| **占用／友誼** | 不寫 OCC；微醺只是生活層旗標；友誼成功扣 1 次每季互動（有友誼變動）|

#### 6.9.3 摸頭 `pat` 與 媒人撮合 `matchmaker`

**摸頭 `pat`**

| 項目 | 規則 |
|---|---|
| **觸發條件** | 被抓的是**成年**武將（≥ 16 歲、未被占用），放到 **0～4 歲幼童**身上或旁邊（幼童本身不能被抓，6.8.5）；幼童所在場景為 `home_nursery`、家宅、庭院或市井街道；幼童必須是我方家族／家臣子嗣或本城訪客的孩子 |
| **演出** | 大人蹲下（`crouch`），摸頭 2 秒，頭上愛心；幼童反應二選一：笑（拍手跳）或怕生（躲到家長身後）|
| **機率** | `p_like = clamp(0.50 + 0.004 × charm + 0.20 × isKin + 0.10 × hasOwnChild − 0.30 × (Brave 且 好戰 tag), 0.10, 0.95)`；`isKin`＝是該幼童的親人（父母／祖輩／兄姊）；`charm` 為魅力屬性（欄位名以 GeneralConfig 為準）|
| **結果** | `like`：幼童親近值 +1（`childCloseness`，幼年環境既有欄位；親人 ×2），大人心情 +2；`shy`：無加成，大人頭上汗滴「怎麼哭了」，不扣不加 |
| **家長感謝** | 若幼童家長武將在線：友誼 **+1**（`life_pickplace_pat_thanks`），**每家長每季 1 次**；家長對放置的大人（非親人）也友誼 +1，但不另算——只算家長對主角的 +1 |
| **上限** | 每幼童每日 1 次加親近、每季親近 ≤ +6（`patChildSeasonCap`）；家長感謝每季 1 次；不扣每季 6 次 |
| **台詞** | `topic: "pickplace_pat"`，子類 `pat_like`、`pat_shy`；性別參數＝大人性別＋幼童性別（「小弟弟／小妹妹」）；備援罐頭句含幼童稱呼變體 |
| **占用／友誼** | 不寫 OCC；占用中（待產、哺乳）的家長不能被抓，但仍可收到感謝（走信箱）|

**媒人撮合 `matchmaker`**

| 項目 | 規則 |
|---|---|
| **觸發條件** | 被抓的單身武將放到另一位單身異性武將身上（雙方皆成年、未婚、未被占用）；**資格判定一律呼叫既有結緣資格檢驗**（`結緣資格十一項排他檢驗與精力待產扣減狀態機規格書`＋血統／性別結緣條件 FEM-03），不在生活層重寫條件 |
| **演出** | 符合：兩人間出現「紅線」符號（`S_REDTHREAD`，占 1 個符號名額）＋雙方臉紅，並跳出按鈕**【去提親】**；不符合：只當一般相遇聊天（6.8.3，`acquaint`／`friend`），台詞用性別參數表達「只是朋友」之感，**不顯示紅線、不洩漏不符原因** |
| **接姻緣流程** | 點【去提親】＝打開既有「相親／結緣」單一姻緣流程，**預選這一對**，其後的資格確認、聘禮、受孕、待產全部照原流程與費用，**不另開流程、不新增結緣分支**。生活層只提供「入口＋加成」 |
| **加成** | 帶入既有媒人加權公式（11/22 裁決）的輸入欄位 `matchmakerBonus`（預設 +0.05；雙方友誼 ≥ +20 時 +0.10；雙方皆 `likes` 同一場景 tag 時 +0.03；總上限 +0.15），**不改公式本身** |
| **上限** | 每對每季 1 次紅線提示；每季全部撮合提示 ≤ 3 次（`matchmakerSeasonCap`）；已拒絕過同一對則該對本季不再出現；不扣每季 6 次（友誼不變）|
| **台詞** | `topic: "pickplace_matchmaker"`，子類 `match_ok`、`match_no`；性別參數必帶（男男／女女放到一起時一律走 `match_no`，台詞自然帶過，不指責）|
| **占用／友誼** | 不寫 OCC；提親後待產等占用由姻緣流程自行寫入；友誼本身不變 |

#### 6.9.4 練兵場對練 `trainDrop`

| 項目 | 規則 |
|---|---|
| **觸發條件** | 被抓的武將放進 `mil_arena`、`mil_barracks`、`mil_range`；該武將評價為 `love` 或 `neutral`（`hate` 者直接走 6.8.2 走回）；場景營業且未滿；非傷者（輕傷可對練但經驗減半，重傷不行）；**必須有對手**：放下時場景內有另一位武將，或同時放兩位 |
| **演出** | 兩人自動對練 1 個時段（生活層約 10 秒演出，可跳過）：交叉武器（S49）＋火花；主角不介入 |
| **機率與結果** | 無輸贏機率。結算：兩人各得「生活層訓練經驗」+（`trainExpBase` 2，上限為當日 NORMAL 官職經驗底數的 10%，`doc_spec` 官職經驗規格），並獲得一個**疲勞旗標**（`fatigueFlag`，只影響生活層 `mood −2` 並在下 1 時段 `drinkPower` −10，**不影響戰場、不影響任何數值**）；兩人友誼 +1（`life_pickplace_train`，雙方皆 ≥ 10 歲才加）；若其一是教官、另一是子嗣學員，經驗 ×1.5（取代，不疊加）|
| **上限** | 每武將每日經驗最多 1 次、每季 ≤ 6 次（`trainSeasonCap`）；每對每日友誼 1 次；每季每武將練兵友誼 ≤ +3；友誼有變動才扣 1 次每季 6 次 |
| **台詞** | `topic: "pickplace_train"`，子類 `train_start`、`train_end`、`train_tired`；性別參數必帶 |
| **占用／友誼** | 不寫 OCC（避免與出征／學府排程衝突）；占用中者不能被抓；經驗走 SKL 框架的「小量經驗」端點，不直接寫屬性 |

#### 6.9.5 把小孩放進武將私塾 `tutorEnroll`（使用者新增）

接 `武將私塾補習班系統規格書`（`doc_spec_1280`，shard-a 第 3、4 章）。

| 項目 | 規則 |
|---|---|
| **孩子資格** | 本節把 6.8.5 的「5 歲以下不能被抓」放寬為：**5～14 歲的孩子可被抓**（開蒙後），條件＝私塾學生資格（shard-a 3.2）：活著、非 `academy`／`expedition`／重傷、非外國敵對、未已在某私塾。0～4 歲仍不能被抓（走 6.9.3 摸頭）。**15 歲起進學府，不再適用**。孩子可為我方子嗣、家臣子嗣；本城訪客的孩子不適用 |
| **武將資格（被放到的對象）** | 必須是**已開班**的我方武將（shard-a 3.1，且該期班級未滿 `capacity`、未處於「休課」）。沒開班的武將：只有普通相遇聊天（6.8.3），台詞可帶一句「我沒開班」。他國 AI 的虛擬私塾**不適用**（避免玩家替他國招生）|
| **演出** | 孩子被放到老師身旁：老師彎腰看他、頭上「？」，翻看他的資質（簡短浮出資質小圖示）；成功時老師拍孩子的頭、頭上「歡迎」符號，孩子頭上出現小書包；失敗時老師搖頭、說「還沒到時候」，孩子被輕輕送回 |
| **成功機率** | `p_enroll = clamp(0.20 + 0.003 × teacherCharm + 0.15 × childTalentTag + 0.15 × isKinOfTeacher + 0.10 × (老師對主角友誼 ≥ +20) + 0.05 × (季節為開學季) − 0.20 × (班級容量剩 1 位), 0.05, 0.85)`；`childTalentTag`＝孩子有任一 ≥ 60 的專長屬性（0／1）；`isKinOfTeacher`＝老師的子嗣／親屬（0／1）|
| **成功後** | **不自動扣款、不直接入班**：發出一張「**試聽邀請**」，視同 shard-a 4.3 推薦卡的虛擬等價物（`ITEM_TUTOR_TRIAL`，不佔背包，當日未使用即消失）；玩家點【報名】才開啟既有報名／學費 escrow 彈窗（第 4 章原流程，學費照原價，**減免首期 20%**，`trialDiscount` 放 JSON）；點【不用】則作廢，不影響友誼。入班後的上課、教室、友誼推算、休課全部照 shard-a／shard-b 原規則 |
| **上限** | 每孩子每季最多被放 2 次（失敗 1 次後同老師本季不再試）；每位老師每季最多收 3 位「放進來」的學生（`tutorEnrollSeasonCap`）；每日全玩家最多 6 次抓小孩；不扣每季 6 次，**也不給友誼**（避免洗好感）；成功報名後老師對家長（主角）友誼 +1（`life_pickplace_enroll`），每老師每季 1 次，計入合併上限 |
| **台詞** | `topic: "pickplace_tutor"`，子類 `tutor_welcome`、`tutor_decline`、`kid_nervous`；參數加 `childAge`、`childGender`、`schoolLevel`（私塾級別）；孩子的話按年齡分短句與長句 |
| **占用／友誼** | 入班後上課占用 `tutorLearn`（OCC 既有類型，見 doc_spec_1280 第 10 章），由私塾系統寫入，不由生活層寫入；友誼同班同學推算走私塾友誼公式，不經 6.8 |

#### 6.9.6 把小偷放到治安武將旁邊 `thiefCatch`（使用者新增）

**(一) 小偷 NPC `npc_thief` 出現條件**

小偷不是名冊武將，是生活層的臨時**路人 NPC**（無友誼、無名冊、無性別以外的資料），不存檔，只存在於當季當日的場景。

| 條件 | 規則 |
|---|---|
| **地點** | 只在市井／市集類場景現身：`mkt_*`（街道、市集、客棧、酒館、商鋪）與 `gov_gate` 附近；不在宅邸、牢房、戰場 |
| **治安條件** | 依本城治安指數（`publicOrder`，城池治安規格書）：`ORDERLY（≥ 80）` 出現率 0%；`60～79` 每時段 2%；`UNREST（40～59）` 每時段 8%；`RIOTOUS（20～39）` 每時段 18%；`< 20` 暴動中不刷小偷（改走黃巾流寇事件）。`spawnChance` 放 JSON |
| **數量與壽命** | 同一城同一時段**最多 1 隻**；每日最多 3 隻；出現後存活 1 個時段，之後自行逃離；被放下失敗也會逃離 |
| **外觀** | 蒙面或縮頭的小人，頭上 `S_THIEF`（偷偷摸摸符號，新增，掛 5.x 符號組），可被抓（本玩法的 6.8.5 例外：小偷是**可被抓**對象，**不受 15 秒冷卻限制，但同一小偷只能被放 2 次**）；性別隨機（帶性別參數給台詞）|
| **為何會出現** | 玩家看得到小偷「偷錢袋」小演出（5 秒），被偷的是隨機路人（無實際損失），給玩家一個抓的理由；若玩家沒抓，小偷逃離時城池治安**本季** −0（不扣，避免處罰；只有任務與事件才扣治安）|

**(二) 治安職位判定 `peaceKeeper`**

只有我方家臣、且符合下列**任一**條件的武將，才算「負責治安」的武將（`life-pickplace-roles.json` 的 `peaceKeeper` 規則，PM 暫定）：

| # | 條件 | 說明 |
|---|---|---|
| 1 | 本城**太守**（`gov_office` 主官；官職規格書的城守職位）| 一座城只有 1 位 |
| 2 | **郡城縣令**（`magistrate`，成年子嗣內政職位，見 `非培育子嗣內政職位加成與未成年減半模型規格書`）| 成年才算，未成年子嗣不算 |
| 3 | 本季正**承接「治安巡查」類任務**（大廳 `HALL_DOM_*`、tag `security`，如 `HALL_DOM_003` 治安巡查）的武將 | 任務進行中（`Is_Accepted=true`、未完成）才算 |
| 4 | 將階 ≥ 校尉（Rank ≥ 1）**且**專長 tag 含 `guard`／`patrol`（巡邏、守衛）| 沒掛 tag 者不算；避免所有軍官都成治安官 |

> 第 1、2 項是**官職**身分，不占用 OCC；第 3 項由 QST 框架提供任務狀態，不新增占用。判定一律查「官職系統權限快照」與 QST 狀態，不在生活層另存。被占用中（出征、學府、閉關、待產、重傷）者**不算治安武將**，放下時視為普通相遇聊天。

**(三) 觸發與機率**

| 項目 | 規則 |
|---|---|
| **觸發** | 小偷被放到 `peaceKeeper` 武將身上；兩人皆未被占用；小偷本時段尚未被放第 2 次；武將**不是**被抓的一方（放的是小偷）|
| **演出** | 治安武將大喊「站住！」（走台詞），小偷掙扎；成功：武將一把拎起小偷、頭上「得意」符號、小偷被綁起「押去府衙」走場；失敗：小偷滑脫跑掉，武將跳字「跑了！」並追 2 秒 |
| **機率** | `p_catch = clamp(0.25 + 0.004 × (war + int) / 2 + 0.10 × (publicOrder < 40) + 0.05 × (場景為 gov_gate／mil_city／mkt_street) + 0.05 × (官職為太守或縣令), 0.10, 0.85)`；`war`、`int` 為武力、智力（欄位名以 GeneralConfig 為準）|
| **失敗** | 小偷逃離，**可再被放一次**（給另一位治安武將）；第 2 次也失敗或換地點則小偷消失；不扣次數、不扣友誼 |

**(四) 破案獎勵（接獎勵框架 RWD）**

成功破案發 `reward-bundle.v1` 加 `reward-pool.v1` 的組合（`BUNDLE_LIFE_THIEF_CAUGHT`＋`POOL_LIFE_THIEF_LOOT`，放 JSON；機率與數值 PM 暫定）：

| 項目 | 內容 |
|---|---|
| 固定獎 | 該城治安**本季 +1**（`publicOrder`，季結算時加；每城每季 ≤ +3）；治安武將官職經驗 +2（不超過 `NORMAL` 底數 18 的 10%，沿用官職經驗規格）；武將對主角友誼 +1（`life_pickplace_thief`，計入 6.9.0 合併上限）|
| 獎池 `POOL_LIFE_THIEF_LOOT` | 權重抽 1 項：N 銀兩 20～60（60%）；R 小件物品（贓物退還，如藥草、糧袋，30%）；SR 稀有小件或「線索」（情報 +1，9%）；SSR 稀有道具（1%）；`disclosure.public=false`（非付費抽取，不需公開機率表）；無 pity |
| 展示 | `presentation: { type: "chest", args: { skin: "wood" } }`——小木箱彈出，不跳全螢幕 |

**(五) 上限防刷**

| 項目 | 上限 |
|---|---|
| 小偷刷新 | 每城每日 ≤ 3 隻、每時段 ≤ 1 隻（見(一)）|
| 破案獎勵 | **每日 ≤ 2 次**、**每季 ≤ 6 次**（`thiefRewardSeasonCap`）；超過仍有演出與台詞，但不發獎池與治安加成 |
| 同一治安武將 | 每日 ≤ 2 次獎勵；友誼加成每季 1 次 |
| 不扣每季 6 次 | 是（結果不是武將間友誼）|

**(六) 台詞與占用／友誼**

- 台詞 `topic: "pickplace_thief"`，子類 `thief_catch`、`thief_escape`、`thief_plead`（小偷求饒）；參數加 `thiefGender`、`publicOrder`、`peaceKeeperRole`（太守／縣令／巡查／校尉）；治安武將的性格決定語氣（`Brave` 大喝、`Loyal` 公事公辦、`Gentle` 勸其自首）。
- 不寫 OCC；治安職位判定只讀官職快照與 QST 狀態；友誼只有破案 +1 一項；獎勵走 RWD 的 `reward.grant` 端點（伺服器權威、冪等、帶 `sourceType: "life.thiefCatch"`、`dedupeKey: 小偷ID`），重送不重複發獎。

#### 6.9.7 資料驅動：`life-pickplace-ext.json`（新增，實作時一併補 `life-pickplace-roles.json`）

```json
{
  "schema": "life-pickplace-ext.v1",
  "common": { "perGeneralSeasonFdCapExt": 4, "perPairDailyOnce": true },
  "rivalBrawl": {
    "calm":    { "base": 0.30, "stubbornnessWeight": 0.5, "friendLevelWeight": 0.10, "min": 0.05, "max": 0.90, "fd": 1, "stubbornBlock": 90 },
    "provoke": { "base": 0.30, "stubbornnessWeight": 0.004, "braveBonus": 0.20, "loyalPenalty": 0.20, "min": 0.05, "max": 0.90, "fd": -1 },
    "provokeSeasonCap": 2, "idleSec": 6
  },
  "drinkContest": {
    "minAge": 16, "beats": 5, "basePower": 40, "vitalityWeight": 0.3, "likesWineBonus": 15, "fatiguePenalty": 10,
    "winMood": 3, "loseMood": -2, "fd": 2, "dailyPerGeneral": 2, "seasonFdCap": 4, "tipsyNextSlot": "home_general"
  },
  "pat": {
    "maxChildAge": 4, "minAdultAge": 16,
    "base": 0.50, "charmWeight": 0.004, "kinBonus": 0.20, "ownChildBonus": 0.10, "braveHostilePenalty": 0.30,
    "closenessGain": 1, "kinMul": 2, "childSeasonCap": 6, "parentThanksFd": 1, "parentThanksSeasonCap": 1
  },
  "matchmaker": {
    "eligibility": "FEM-03", "bonusBase": 0.05, "bonusFriend": 0.10, "bonusSharedLikes": 0.03, "bonusMax": 0.15,
    "pairSeasonCap": 1, "allSeasonCap": 3, "entry": "marriage.flow.preselect"
  },
  "trainDrop": {
    "scenes": ["mil_arena", "mil_barracks", "mil_range"], "slotOverride": 1, "expBase": 2, "expMaxRatioOfNormal": 0.10,
    "instructorMul": 1.5, "injuredMul": 0.5, "fatigueMood": -2, "fd": 1, "minAgeForFd": 10, "dailyExp": 1, "seasonExpCap": 6, "seasonFdCap": 3
  },
  "tutorEnroll": {
    "minAge": 5, "maxAge": 14, "base": 0.20, "charmWeight": 0.003, "talentBonus": 0.15, "kinBonus": 0.15, "friendBonus": 0.10,
    "enrollSeasonBonus": 0.05, "lastSeatPenalty": 0.20, "min": 0.05, "max": 0.85,
    "trialItem": "ITEM_TUTOR_TRIAL", "trialDiscount": 0.20, "childSeasonTries": 2, "teacherSeasonCap": 3, "dailyPickCap": 6, "fd": 1
  },
  "thiefCatch": {
    "spawn": { "orderly": 0.0, "calm": 0.02, "unrest": 0.08, "riotous": 0.18, "perCityDailyMax": 3, "perSlotMax": 1, "lifeSlots": 1 },
    "retryMax": 1,
    "catch": { "base": 0.25, "statWeight": 0.004, "lowOrderBonus": 0.10, "hotSceneBonus": 0.05, "officeBonus": 0.05, "min": 0.10, "max": 0.85 },
    "reward": { "bundle": "BUNDLE_LIFE_THIEF_CAUGHT", "pool": "POOL_LIFE_THIEF_LOOT", "order": 1, "orderSeasonCapPerCity": 3, "officeExp": 2, "fd": 1, "dailyCap": 2, "seasonCap": 6 }
  },
  "dialogue": {
    "topics": ["pickplace_brawl", "pickplace_drink", "pickplace_pat", "pickplace_matchmaker", "pickplace_train", "pickplace_tutor", "pickplace_thief"],
    "params": ["speakerGender", "listenerGender", "relationTags", "favorability", "mood", "scene", "season", "worldEvent"],
    "fallbackLinesKeyPrefix": "life.pickplace.ext", "fallbackVariants": ["mm", "mf", "ff", "fm"], "fallbackLinesPerTopic": 6
  }
}
```

**`life-pickplace-roles.json`**（`peaceKeeper` 判定，不存人名）：

```json
{
  "schema": "life-pickplace-roles.v1",
  "peaceKeeper": {
    "anyOf": [
      { "office": "city_governor" },
      { "childPost": "magistrate", "adultOnly": true },
      { "questTag": "security", "state": "accepted" },
      { "rankMin": 1, "skillTagsAny": ["guard", "patrol"] }
    ],
    "excludeOcc": ["campaign", "expedition", "academy", "medical", "retreat"]
  }
}
```

> 行為代號補進 `friendship-action-weights.json`（各帶 `label`）：`life_pickplace_calm`、`life_pickplace_provoke`、`life_pickplace_drink`、`life_pickplace_pat_thanks`、`life_pickplace_train`、`life_pickplace_enroll`、`life_pickplace_thief`。新增符號 `S_THIEF`、`S_REDTHREAD`（掛 5 章符號組；總數 50 → 52，符號預覽頁驗收數同步）。文字一律 i18n key。

#### 6.9.8 延伸驗收

1. **宿敵大吵**：宿敵放到一起出現閃電連線與【勸架】【煽風】；勸架成功友誼 +1，煽風成功只發單挑邀約（由 6.4 接手）；6 秒不選視為放任；煽風每季 ≤ 2 次；`stubbornness` ≥ 90 勸架必失敗。
2. **拼酒**：兩人在酒館出現 5 拍拼酒；贏家心情 +3、雙方友誼 +2（同日同對只加 1 次）；輸家微醺下時段回家睡；未成年、`abstain` 者進不了拼酒。
3. **摸頭**：成年武將放到 0～4 歲幼童身旁觸發；親人親近值 ×2；家長感謝每季 1 次；幼童本身不能被抓、5～14 歲孩子才可被抓。
4. **媒人**：符合 FEM-03 條件才出現紅線與【去提親】；不符合不洩漏原因；點【去提親】進既有姻緣流程並預選該對，無任何新分支；`matchmakerBonus` 有上限 +0.15。
5. **對練**：演武場／兵營放進兩人對練 1 時段，各得小量經驗與疲勞旗標（只影響生活層心情）；每武將每季練兵經驗 ≤ 6 次、友誼 ≤ +3。
6. **私塾**：5～14 歲孩子放到已開班武將旁，依 `p_enroll` 成功後發「試聽邀請」，玩家點【報名】才扣學費（減免 20%）；沒開班、班級已滿、0～4 歲、15 歲以上都不觸發；每老師每季 ≤ 3 位。
7. **小偷**：治安 ≥ 80 不出現小偷；`UNREST` 起依機率出現，每時段 ≤ 1 隻；小偷放到太守／縣令／治安巡查中／帶 `guard` tag 的校尉身上才判定破案；被占用者不算；成功發獎池與治安 +1，每日 ≤ 2 次、每季 ≤ 6 次；失敗小偷可再放一次。
8. **共通**：六項台詞皆走台詞框架且帶性別參數，離線備援四種性別變體齊全；友誼變動全經 `FriendshipService.add`；延伸友誼合計每武將每季 ≤ +4；不寫 OCC；重新登入後結果一致。
