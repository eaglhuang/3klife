<!-- doc_id: doc_spec_1520 -->
# Q版生活技能深化與配方作品風雲榜規格書（分片索引） — 0–2 一句話、技能資料架構、配方發現

> 這是 `Q版生活技能深化與配方作品風雲榜規格書.md` 的「0–2 一句話、技能資料架構、配方發現」分片。完整索引見 `docs/遊戲規格文件/系統規格書/Q版生活技能深化與配方作品風雲榜規格書.md`。

# Q版生活技能深化與配方作品風雲榜規格書（QLIFE-05）

> **規格代碼**：`QLIFE-05`　**任務卡**：PROG-2-10353　**狀態**：規格＋資料骨架（數值 PM 暫定、全放 JSON、fail-fast；本卡不碰畫面程式）
> **裁決來源**：使用者願景（2026-11-29）：每位武將（含主角，**主角不另立系統**）都能練生活技能，未來 20～50 項以上；技能影響個性、決定、台詞、互動對象、傳承；要有肉鴿式樂趣（獨特作品、半成品、炫耀、成就、收集）加很簡單明顯的解謎。使用者選定五個核心，本書一次寫齊並分批。
> **上游（只引用、不修改）**：`doc_spec_1499` QLIFE-03（六項技能、經驗、`LifeSkills`）、`doc_spec_1496` QLIFE-02（精力）、`doc_spec_1356` QLIFE-01（場景、符號、說書場 `mkt_story`）、`doc_spec_1495` 家族傳承（傳承儀式、`heirloom`、`life_*` 預留）、台詞系統（`doc_spec_0640` 引用慣例，同 QLIFE-03）、`doc_spec_1382` 友誼行為權重、共用框架（`doc_spec_1182` 總綱、`1184` 物品庫存、`1186` 獎勵、`1248` 人員占用、`1254` 任務、`1188` 劇情演出、`1187` 技能 Base、`1350` 神秘圖鑑、`0433` 寶物圖鑑；收藏／圖鑑 COL 框架）。
> **不碰的檔案（另有卡在改）**：生活技能畫面程式與其 UI JSON。（PM 裁決 2026-11-29：作品表 `life-skill-works.json` 與配方表已合併為同一張，配方併入其 `recipes[]`，不再有 `life-recipes.json`。）本書的新檔名一律以 `life-skill-catalog`／`life-recipes`／`life-work-affixes`／`life-tendency`／`life-showcase` 開頭，接點見 §10。
> **戰場數值**：本書所有效果只作用在生活層（友誼、精力、名聲、台詞、決定權重）。凡要進戰場者一律標「**暫定，需戰場專家確認**」，本書不開任何戰場效果。
> **文案**：白話；UI 與台詞不出現「AI」「系統」「血統」「遺傳」（改用「傳承」「家傳」「世家」）。

## 0 一句話

每位武將都有自己的手藝：練什麼，就慢慢變成什麼樣的人；兩三位手藝不同的人湊在一起，可能做出全世界獨一無二的作品；作品能命名、刻名字、傳給孩子，每季拿去市井風雲榜比一比，年底被說書人編進評書。

## 1 技能資料架構（核心 1）

### 1.1 設計原則

- **新增技能只加 JSON**：`life-skill-catalog.json`（新檔）列出所有技能的「分類、標籤、場景、個性增長、怪癖、起始推導權重」。程式不寫死任何技能 id。
- **第一批 6 項不搬家**：`smithing`、`cooking_brew`、`fishing`、`chess_art`、`herbal`、`music_tea` 的經驗、白因子、場景仍以 `life-skills-config.json`（QLIFE-03）為準；目錄裡只補它們的「分類＋標籤＋個性＋怪癖」，以 `legacy: true` 標示，不得重複填經驗欄位（載入時檢查，重複即報錯）。
- 第二批之後的新技能（`legacy: false`）在目錄內自帶 `scenes`、`festivals`、`statWeights`，經驗規則直接沿用 `life-skills-config.json` 的 `baseExp`／`hobbyMul`／`levelExp`／`energyMul`（不另立一套）。**PM 裁決 2026-11-29：第二批技能要產生活白因子**（`factorKey`／`factorNameKey`／`factorEffect` 必填，載入驗證；效果數值上線逐項填，戰場效果需戰場專家確認，暫空）。
- 場景 id 找不到時規則同 QLIFE-03：既不在 `life-scenes.json`、也不在 `plannedScenes` 才報錯。
- 手機省記憶體：目錄是純資料（20～50 項約數十 KB），啟動讀一次；圖示走共用 UI 圖集，**一個分類一張圖示**，不為每項技能各備一張。

### 1.2 分類（`categories`，8 類）

| id | 名稱 | 一句話 | 第一批技能 |
|---|---|---|---|
| `craft` | 工藝 | 動手做東西 | 鍛造 |
| `food` | 飲食 | 吃喝與廚藝 | 釀酒烹飪 |
| `nature` | 山水 | 親近田野山河與牲畜 | 垂釣 |
| `letters` | 文藝 | 書畫詩文與推演 | 弈棋書畫 |
| `medicine` | 醫藥 | 草藥與調養 | 岐黃採藥 |
| `music` | 雅樂 | 琴笛歌舞與茶道 | 音律茶道 |
| `martial` | 武藝 | 弓馬槍棒的功夫 | （第二批） |
| `market` | 市井 | 買賣、說唱、人情世故 | （第二批） |

### 1.3 屬性標籤（`tags`，每技能 2～3 個，取自固定 10 個）

`patience` 耐心、`focus` 專注、`strength` 力氣、`craft` 巧手、`social` 好客、`calm` 沉靜、`bold` 豪邁、`wit` 機靈、`caring` 細心、`daring` 膽大。
標籤的用途：（1）§2 配方提示與圖鑑分組；（2）§4 個性增長的預設；（3）§3 詞條偏好；（4）同標籤的武將互相有話聊（§4.4）。標籤表放 `life-skill-catalog.json` 的 `tags[]`，新增標籤只加 JSON。

### 1.4 第一批 6 項的分類與標籤

| 技能 | 分類 | 標籤 |
|---|---|---|
| 鍛造 `smithing` | craft | strength、focus、craft |
| 釀酒烹飪 `cooking_brew` | food | bold、social、caring |
| 垂釣 `fishing` | nature | patience、calm |
| 弈棋書畫 `chess_art` | letters | wit、focus、calm |
| 岐黃採藥 `herbal` | medicine | caring、patience、wit |
| 音律茶道 `music_tea` | music | calm、caring、social |

### 1.5 第二批 14 項候選（三國味、白話；`batch: 2`，先放目錄、上線時逐項開）

| id | 名稱 | 分類 | 標籤 | 場景（接 QLIFE-01 場景或新增） | 三國味 |
|---|---|---|---|---|---|
| `weaving` | 紡織刺繡 | craft | craft、caring | 織坊（新）、後院 | 蜀錦、織席販履 |
| `carpentry` | 木工機關 | craft | craft、wit、focus | 工坊（新） | 木牛流馬、連弩 |
| `horse_care` | 養馬相馬 | nature | caring、patience、bold | 馬廄 | 名駒、相馬 |
| `farming` | 屯田耕種 | nature | patience、strength、caring | 田邊（新） | 屯田養兵 |
| `hunting` | 狩獵 | nature | daring、focus、bold | 深山、獵場（新） | 圍獵、射鹿 |
| `poetry` | 詩賦對句 | letters | wit、social | 書院、茶館 | 銅雀台賦詩 |
| `divination` | 卜卦觀星 | letters | calm、wit、focus | 觀星台（新）、占卜攤 | 借東風、夜觀天象 |
| `acupuncture` | 針灸推拿 | medicine | caring、focus | 醫館 | 華佗針法 |
| `sword_dance` | 舞劍 | music | bold、wit | 校場、酒館 | 鴻門宴舞劍 |
| `archery` | 騎射 | martial | focus、daring | 校場 | 轅門射戟 |
| `spear_drill` | 槍棒操演 | martial | strength、bold | 校場 | 長坂槍法 |
| `storytelling` | 說書說唱 | market | social、wit | 說書場 `mkt_story` | 評書、與 §6 年末說書場連動 |
| `trading` | 行商議價 | market | wit、social、daring | 市集、客棧 | 糜竺商隊 |
| `snacks` | 點心小吃 | food | caring、craft | 小吃攤（新） | 夜市吃食 |

- 以上「新」場景只在目錄寫 id，列入 `plannedScenes`，未建場景前不報錯，上線自動生效。
- 目標容量：目錄 20 項（6＋14）先做完；上限預留 50 項，**不改程式**。第三批之後的候補：製茶、釀醋、剪紙、風箏、養蠶、蹴鞠、投壺、鬥蟋蟀、觀雲識天氣……由企劃直接補 JSON。

### 1.6 主角

主角與其他武將**走同一張技能簿**（`LifeSkillBook`，QLIFE-03），沒有專屬技能、專屬欄位。主角練技能同樣用抓起放下指導／自己去場景；「主角不死不老」只影響傳家寶的持有鏈（§3.5），不另做特例。

## 2 配方發現（核心 2）

### 2.1 一句話

兩～三位武將**各自拿手的技能（加上材料）**一起動手，可能做出新作品。沒發現的配方在「作品圖鑑」顯示**剪影＋一句很明顯的提示**；試錯不心疼；第一個發現的人被記名。

### 2.2 配方資料（`life-skill-works.json` 的 `recipes[]`，PM 裁決合併為同一張）

每條配方：`id`、`nameKey`（作品名）、`hintKey`（提示句）、`silhouette`（剪影圖示 key，共用圖集）、`participants[]`（2～3 項技能，每項 `skillId`、`minLv`）、`materials[]`（可空）、`steps`（1＝一次做完，2～3＝可接力，見 §5）、`kind`（`display` 擺設／`gift` 禮物／`tool` 工具，生活層用途）、`baseScore`、`needBatch`（需要第二批技能者標 2，否則 1）、`affixBias`（詞條偏好，§3）。

- **比對規則**：只比「技能集合」，不比哪位武將、不比順序；同一位武將一次只能佔一格。每格要求該武將該技能 ≥ `minLv`（第一批配方預設 `minLv: 2`，三人大作品 `minLv: 3`）。
- **提示句規則（很簡單明顯）**：提示句必須**直接點名兩（三）個技能的口語名**＋一個結果的感覺。範例：「鐵匠和釀酒的一起打一把會冒酒香的刀？」「採藥的和泡茶的湊一起，調一壺讓人想睡的茶？」。載入時檢查：提示句需含所有參與技能的 `shortName`（口語名，如 鐵匠、釀酒的、釣魚的、下棋的、採藥的、彈琴的），不合格即報錯。
- **剪影**：圖鑑格顯示黑色剪影＋提示句＋「需要 N 人」＋每格一個分類圖示（工藝／飲食…，看得出缺哪種人，不揭露答案）。

### 2.3 試錯

- 在工坊（QLIFE-01 的工坊／鐵匠鋪／酒館等場景接點，UI 不在本卡）選 2～3 位武將、可放 0～1 份材料，按「試做」。
- **不符任何配方** → 得到「怪東西」（失敗作，有好笑名字，例：「歪掉的酒葫蘆」），**可收進圖鑑「怪東西」頁**（失敗也有收集樂趣，不空手）。試錯成本：只扣 `trialCost`＝**1 份最便宜的雜料**（`junk_scrap`），沒有材料就不扣、直接試；每時段精力照 QLIFE-02 每位 `workEnergyCost`（暫定 1 檔），不額外罰。
- **選對了技能組合但等級不夠** → 提示「差一點：{名字}還不夠熟」，不扣料、不出怪東西。
- **保底提示**：同一玩家家族對同一配方的「選對 1 項技能」連續失敗 3 次，提示句升級為更直白版（`hint2Key`，直接說出其中一項技能名）。
- 重複做已發現的配方：照常扣該配方 `materials`，每次產生一件**新的獨特作品**（§3）。

### 2.4 首位發現者記名

- 配方首次做成時寫入 `recipeBook[recipeId].firstFinder`：`{ generalIds[], familyName, year, season }`，**不覆寫**；圖鑑與作品都顯示「初創：{武將們}（{年}{季}）」。
- 單機：記本存檔家族。**全服首發（使用者裁決 2026-11-29，要做）**：首位做出某獨特作品者全服留名＋小稱號（`life_world_first`，獎勵包 `BUNDLE_LIFE_WORLD_FIRST`），圖鑑右上顯示「天下第一」。本批先做 `WorldFirstPort` 介面（`claim`／`holderOf`，伺服器 API 形狀）與單機 adapter（只記錄、`authoritative=false`、不發全服獎勵）；伺服器端之後接。
- 記名同時發獎勵（走獎勵框架 `1186`）：名聲 +`firstFindFame`（暫定 20）、一次性稱號「初創」；同一配方只發一次。

### 2.5 解謎的味道（只做很簡單的）

玩家只要：**看提示→挑兩三個人→試做**。沒有任何需要查攻略的謎。第二層小樂趣（可選、第三批）：
- 圖鑑 3 條關聯配方會互相暗示（例：看到「酒香刀」的人，會在「藥酒」提示句裡讀到「又是酒」）。
- 材料決定「變體」而不是能不能做出來（例：加梅花→外觀梅花紋），避免卡死。
