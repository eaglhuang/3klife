# Q版生活系統規格書（分片索引） — 4 場景目錄

> 這是 `Q版生活系統規格書.md` 的「4 場景目錄」分片。完整索引見 `docs/遊戲規格文件/系統規格書/Q版生活系統規格書.md`。

## 4. 場景目錄

7 張大圖（區）：`gov` 官署區、`mil` 軍事區、`mkt` 市井大街、`edu` 文教廟宇區（原「廟宇區可併進文教區」，本書併入）、`home` 住宅區、`out` 郊外、`mtn` 深山秘境。另有第 9 區「節慶疊層」5 個。

框架代號：SHP 商店、ITM 物品庫存、QST 任務、RWD 獎勵、SKL 技能、STY 劇情演出、OCC 人員占用、FRD 友誼。符號欄指向第 5 章符號組。★＝使用者點名；☆＝連神秘圖鑑／現代道具。「一版」＝市井大街第一版（QSOC-01 第 9 章）要做的。

### 4.1 官署區 `gov`（8）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 |
|---|---|---|---|---|---|
| gov_hall ★ | 幕府議事廳 | 議事（S08） | QST、STY、OCC | 主公議事、官職任免；任務牆入口 | — |
| gov_office | 太守府 | 處理公文（S07） | QST、OCC（`governance`）、RWD | 內政加成、委任；政務事件 | — |
| gov_strategy | 軍師府 | 下棋推演（S06） | SKL、STY | 謀士推演、傳授戰法；棋局小事件 | 夢簿（軍師夢話）|
| gov_library | 藏書閣 | 讀兵書（S05） | SKL、ITM、QST | 學技能、借書；兵書研讀 | 勘誤頁（書中錯字）|
| gov_vault | 府庫 | 清點帳目（S27） | ITM（公庫）、SHP | 公庫存取（共用倉庫框架） | — |
| gov_dais | 點將台 | 集結（S08） | OCC（`campaign`）、STY、RWD | 任命、出征典禮 | — |
| gov_stable | 馬廄 | 養馬刷馬（S24） | ITM、SKL（騎術）、QST | 騎術練習、名駒事件任務 | — |
| gov_prison | 牢房 | 審問（S33） | OCC、RWD、STY | 審俘、招降；接俘虜處理 | — |

### 4.2 軍事區 `mil`（7）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 |
|---|---|---|---|---|---|
| mil_barracks ★ | 兵營 | 練武（S02） | SKL、OCC、FRD | 訓練場、士氣；與兵同練 | — |
| mil_range | 校場 | 騎射比賽（S03） | SKL、RWD、QST | 騎射小比賽、獎勵 | — |
| mil_arena | 演武場 | 切磋（S49） | FRD、SKL | **Q 頭單挑（QACT-01）**；觀戰 | — |
| mil_armory | 武器庫 | 保養武器（S14 輕） | ITM、SHP | 武器保養、換裝 | — |
| mil_city ★ | 城池／城牆 | 巡邏（S25） | OCC（`defense`）、QST | 守城處、城牆巡邏；守城事件 | 戰場殘影頁（夜巡見影）|
| mil_beacon | 烽火台 | 瞭望（S26） | QST、STY、情報 | 看敵情，連情報系統 | — |
| mil_granary | 糧倉 | 巡糧（S27） | ITM、QST | 抓老鼠小事件、糧草盤點 | — |

### 4.3 市井大街 `mkt`（23；一版做 14）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 | 一版 |
|---|---|---|---|---|---|---|
| mkt_street ★ | 街坊大街 | 逛攤（S16） | SHP、RWD | 攤販市集、隨機攤位 | — | ✔ |
| mkt_inn ★ | 客棧 | 睡覺（S01）、聽八卦（S29） | SHP、OCC、STY、情報 | 住宿、聽八卦，**情報來源** | 夢簿（夢話）| ✔ |
| mkt_tavern ★ | 酒館 | 喝酒（S04） | SHP、ITM、FRD、STY | 拚酒、發牢騷 | 言論頁（醉後說溜嘴）| ✔ |
| mkt_theater ★ | 聽曲戲館 | 看戲（S19）、奏樂（S18） | SHP、STY、FRD | 女子表演、點曲 | — | ✔ |
| mkt_teahouse ★ | 論道茶館 | 喝茶論道（S10） | SHP、STY、FRD | 論道辯論、結識 | 言論頁 | ✔ |
| mkt_tailor ★ | 布莊 | 縫製（S15） | SHP、ITM | 衣服鞋子、換裝 | — | ✔ |
| mkt_smithy ★ | 鐵匠鋪 | 打鐵（S14） | SHP、ITM、SKL | 打造、修理、改裝 | 近現代道具（鐵匠看不懂）| ✔ |
| mkt_carpenter ★ | 木材工具所 | 木工（S37） | SHP、ITM | 工具、材料 | — | ✔ |
| mkt_grocery ★ | 雜貨鋪 | 買東西（S16） | SHP、ITM | 日用品、隨機雜物 | — | ✔ |
| mkt_pharmacy | 藥鋪 | 配藥（S23） | SHP、ITM | 藥材、補品 | — | |
| mkt_clinic ★ | 醫館 | 看診（S23） | SHP、OCC（`medical`）、SKL | 療傷、解病；瘟疫事件 | — | ✔ |
| mkt_pawn ☆ | 當鋪 | 估價（S27）、異物閃（S42） | SHP、ITM、RWD | 當舊物；**偶爾收到現代道具** | **近現代道具冊**（懷錶、望遠鏡）| ✔ |
| mkt_bank | 錢莊 | 存取銀兩（S27） | ITM（銀兩）、SHP | 銀兩存放、借貸 | — | |
| mkt_rouge | 胭脂鋪 | 挑胭脂（S32） | SHP、ITM、FRD | 送禮好去處 | — | |
| mkt_bookshop ☆ | 書肆 | 看書（S05）、翻小報（S29） | SHP、ITM、QST | **每季小報在這裡賣**（`doc_spec_1345`），錯字梗 | **勘誤頁**（小報錯字）| ✔ |
| mkt_story | 說書場 | 聽書（S30） | STY、FRD | 武將聽自己的故事會害羞（紅暈） | 言論頁 | |
| mkt_gamble | 賭坊 | 擲骰（S17） | RWD（骰子、轉盤）、SHP | 骰子、轉盤，接獎勵框架 | — | |
| mkt_bath | 澡堂 | 泡澡（S22） | SHP、FRD | 澡堂閒聊、回心情 | — | |
| mkt_guild ★ | 傭兵公會 | 接案（S08 小）| QST、OCC（`mercenary`）、SHP | 傭兵契約、接案 | — | ✔ |
| mkt_escort | 鏢局 | 押運（S25）| QST、OCC、RWD | 護送任務 | — | |
| mkt_post | 驛站（馬市（一）的子活動，不獨立熱區） | 收信（S34） | STY、ITM（信箱） | 收信，接信箱 | — | 使用者 11/28 裁決：併入 `mkt_horse` |
| mkt_horse | 馬市 | 相馬（S24） | SHP、ITM | 買馬、名駒傳聞 | — | |
| mkt_match ★ | 媒婆館 | 說媒（S40） | STY、QST、FRD | 接姻緣流程 | — | ✔（11/28 裁決正式，見 QSOC-01 第 9.1 節）|

> 一版 14 個＝使用者點名的 11 個市井場景＋當鋪＋書肆（兩個連神秘圖鑑）＋媒婆館（11/28 定為正式）。其餘 9 個在大圖裡畫出店面，但先只顯示「未開張」招牌，二版啟用。大圖上的店面與場景 id 對照見 QSOC-01 第 10.5 節（`hotspotToScene`）；圖上兩棟馬市（`horse_market_a`、`horse_market_b`）都對應 `mkt_horse`，驛站（`mkt_post`）併成馬市（一）的子活動，場景總數維持 72 個（使用者 11/28 裁決）。

### 4.4 文教廟宇區 `edu`（12）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 |
|---|---|---|---|---|---|
| edu_academy ★ | 學府 | 上課（S05） | SKL、OCC（`academy`）、QST | 中央學校；入學、結業典禮 | — |
| edu_tutor ★ | 私塾 | 補習（S05） | SKL、SHP、FRD | 私人補習班（`武將私塾補習班`） | 童言頁（孩子怪答案）|
| edu_club ★ | 文人會館 | 喝茶讀書（S10） | STY、FRD | 吟詩對句 | 言論頁 |
| edu_music | 琴房 | 撫琴（S18） | SKL、STY | 琴曲、傳世名琴 | — |
| edu_chess | 棋社 | 下棋（S06） | FRD、RWD | 對弈，勝負換友誼 | — |
| edu_paint | 書畫院 | 揮毫（S28） | ITM、RWD | 書畫、送禮用作品 | 勘誤頁 |
| edu_hermit ☆ | 名士草廬 | 占卜（S21） | STY、RWD、QST | 抽籤、算命 | **怪籤冊**（怪籤梗）|
| edu_temple ★ | 寺廟 | 祈禱（S20） | STY、RWD | 上香、祈福、心情 +  | — |
| edu_daoist ★ | 道觀 | 打坐煉丹（S39） | SKL、STY | 修練、煉丹 | 夢簿 |
| edu_clan | 宗祠 | 祭祖（S41） | STY、FRD | 世家譜牒／傳承關係圖、祭祖 | — |
| edu_yuelao | 月老廟 | 求姻緣（S40） | STY、QST | 求姻緣、結緣 | — |
| edu_land | 土地廟 | 求豐收（S20） | RWD、STY | 求豐收、春耕前祈福 | — |

### 4.5 住宅區 `home`（4）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 |
|---|---|---|---|---|---|
| home_general ★ | 將軍自宅 | 睡覺（S01）、煮飯（S38） | ITM、FRD、OCC | 每位武將的家，依官職大小不同；拜訪、送禮 | 夢簿 |
| home_lord | 主角府邸 | 布置（S37） | ITM、STY | 可布置，接現代 UI 裝潢 | 近現代道具冊（可擺放）|
| home_garden | 後花園 | 賞花（S32） | FRD、STY | 賞花、談情；中秋賞月疊層 | — |
| home_nursery | 育嬰房 | 帶孩子（S31） | FRD、STY、OCC（`medical`） | 幼兒親子互動、滿月酒 | 童言頁 |

### 4.6 郊外 `out`（12）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 |
|---|---|---|---|---|---|
| out_river ★ | 河邊 | 釣魚（S11） | RWD、ITM | 釣魚；冬季冰湖釣魚疊層 | — |
| out_forest ★ | 森林 | 打獵（S12） | RWD、ITM、SKL | 打獵、野獸遭遇 | — |
| out_farm ★ | 農地 | 耕種（S13） | QST、ITM、RWD | 耕種、收成 | — |
| out_bamboo | 竹林 | 撫琴（S18）、隱士 | STY、FRD | 隱士事件、獨處 | 夢簿 |
| out_peach | 桃園 | 結義（S32）| FRD、STY | 結義、羈絆事件 | — |
| out_spring | 溫泉 | 泡湯（S22） | FRD、OCC（`medical`） | 療傷、回心情 | — |
| out_ranch | 牧場 | 養馬（S24） | ITM、SKL（騎術） | 養馬、馴馬 | — |
| out_tea | 茶園 | 採茶（S44） | RWD、ITM | 採茶、茶葉 | — |
| out_orchard | 果園 | 摘果（S44） | RWD、ITM | 摘果、秋收 | — |
| out_ferry | 渡口碼頭 | 撐船（S45） | OCC、SKL（水軍）、RWD | 漁獲、水軍訓練；端午龍舟疊層 | — |
| out_steppe | 草原 | 騎馬奔馳（S24） | SKL（騎術）| 騎術練習 | — |
| out_ruins ☆ | 古戰場遺跡 | 拾殘影（S43） | RWD、STY | **撿戰場殘影** | **戰場殘影頁** |

### 4.7 深山秘境 `mtn`（6）

| id | 場景 | 主要活動（符號） | 框架 | 互動與事件 | 神秘圖鑑 |
|---|---|---|---|---|---|
| mtn_deep ★ | 深山 | 探險（S35） | RWD、QST、STY | 冒險、遭遇；重陽登高疊層 | — |
| mtn_cave | 山洞 | 探洞（S46 火把） | RWD、QST | 探洞、寶藏 | — |
| mtn_falls | 瀑布 | 修練（S39） | SKL、STY | 瀑布下修練 | — |
| mtn_fort | 山寨 | 剿匪（S36） | QST、RWD、OCC | 剿匪任務 | — |
| mtn_cliff | 懸崖觀景台 | 眺望（S47） | STY、FRD | 賞景、談心 | 夢簿 |
| mtn_relic ☆ | 神秘遺跡 | 異物閃（S42） | RWD、ITM、STY | **撿現代道具零件** | **近現代道具冊** |

### 4.8 節慶限定疊層（5，疊在原圖上，不另開大圖）

| id | 疊在 | 季 | 效果（符號 S48 的變體） | 框架 |
|---|---|---|---|---|
| fest_lantern | 市井大街 | 春（元宵） | 掛燈籠、猜燈謎；街坊人數 +50% | RWD、STY |
| fest_dragon | 渡口 | 夏（端午） | 龍舟賽、粽子 | RWD、QST |
| fest_moon | 後花園 | 秋（中秋） | 賞月、月餅；談情加成 | FRD、STY |
| fest_climb | 深山 | 秋（重陽） | 登高、菊酒 | RWD、QST |
| fest_icelake | 河邊 | 冬 | 冰湖釣魚 | RWD、ITM |

合計 8+7+23+12+4+12+6＝72 個場景（其中文教廟宇區 12 含廟宇 5＋文教 7）＋5 個疊層。
