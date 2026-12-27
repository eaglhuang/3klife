# 未滿 18 歲角色的不合適台詞清單

只讀碼盤查，底 `cloud/stack-1228-b` 38041ad09。行號是 zh-TW；省略 `assets/resources/data/`。
只有郭嘉初見句有改（`docs/patches/minor-lines-1228b.patch`，四語改用他現有的 `affinity-lines/*/greet.json` 陌生人句；相關 13 測過）。其餘**只列、沒改**。

## 誰是未成年

| 角色 | 年齡 | 依據 |
|---|---|---|
| 趙雲、關羽、諸葛亮 | 15（開局少年版） | `starter-youth-config.json:2,5-7` |
| 趙雲、黃月英、郭嘉、蔡琰、魯肅、孫尚香 | 15（第一年新流程） | `first-year-flow.json:3`（預設關，`?firstYear=1`） |

少年版會長大，16～17 歲仍未成年；同一 id 在別的存檔是成人，所以**建議依年齡擋，不要直接刪句**。

## 根本原因

- 現有過濾 `core/systems/AdultGate.ts` 是整句黑名單，郭嘉、魯肅、孫尚香的酒句與邀約句大多沒收。
- 初見句（`recruit-lines`）完全不查年齡；三個入口都一樣。
- 點大廳頭像沒有孩童句那道閘（點立繪有，16 歲以下）。

## 表一之 A：現在就會播

| 角色 | 檔:行 | 原句 | 類 |
|---|---|---|---|
| 郭嘉 | lobby-lines/zh-TW/greet.json:753 | 來得巧，我這壺酒才剛溫好，一起嚐嚐吧。 | 邀酒 |
| 郭嘉 | lobby-lines/zh-TW/happy.json:748 | 主公今天笑得真好看，我心情也跟著好起來。 | 曖昧 |
| 郭嘉 | lobby-lines/zh-TW/happy.json:749 | 新得了一壺好酒，光是聞著就覺得人生圓滿。 | 酒 |
| 郭嘉 | lobby-lines/zh-TW/happy.json（約 745） | 天氣晴朗，心情舒暢，適合小酌兩杯。 | 酒 |
| 郭嘉 | affinity-lines/zh-TW/mission_done.json:790 | 成了！接下來要不要去喝一杯慶祝？ | 邀酒 |
| 郭嘉 | affinity-lines/zh-TW/thanks.json:2838 | 哈哈，還是你靠得住！欠你一頓酒。 | 酒 |
| 郭嘉 | dialogue/season/zh-TW/new_year.json:227 | 新年到了，大家都在放鞭炮，我卻只想找個安靜的角落喝杯酒。 | 酒 |
| 郭嘉 | general-gacha-lines.json:24 | 主公，酒先溫上，十勝十敗的道理我邊喝邊說。 | 對飲 |
| 郭嘉 | grabdrop/guo-jia.json:40 | 老朋友，陪我熬一夜吧，反正我也沒打算睡。 | 深夜邀約 |
| 魯肅 | lobby-lines/zh-TW/greet.json:1284 | 好久沒見了，我這兒的米酒都放香了。 | 酒 |
| 魯肅 | lobby-lines/zh-TW/happy.json:1270 | 難得清閒，我就多喝了兩杯，嘿嘿。 | 喝酒 |
| 魯肅 | lobby-lines/zh-TW/happy.json:1274 | 天氣暖暖的，酒香飄飄的，日子真不賴。 | 酒 |
| 魯肅 | dialogue/season/zh-TW/mid_autumn.json:416 | 賞月喝酒最暢快，只是別喝太多，明日還要巡視糧倉呢。 | 喝酒 |
| 魯肅 | general-gacha-lines.json:152 | 主公，江東的大計，咱們榻上對飲再細談。 | 對飲 |
| 孫尚香 | affinity-lines/zh-TW/thanks.json:3248 | 不錯嘛，這份人情我記住了，改天請你喝酒。 | 邀酒 |
| 孫尚香 | affinity-lines/zh-TW/greet.json:3979 | 你來啦，我剛還在想你會不會晚到呢，過來一起坐。 | 曖昧 |
| 孫尚香 | affinity-lines/zh-TW/greet.json:3981 | 見到你我就放心了，最近心裡有點亂，陪我待一會兒吧。 | 曖昧 |
| 孫尚香 | dialogue/life/zh-TW/chess_art.json:1072 | 哈，我贏啦！別愣著，認輸就痛快點，晚上的酒你請客！ | 酒 |
| 孫尚香 | dialogue/season/zh-TW/double_ninth.json:576 | 菊花酒的香味不錯，就是別喝太多，醉了我可不管你。 | 酒 |
| 孫尚香 | dialogue/season/zh-TW/mid_autumn.json:575 | 中秋的月亮特別圓，我想叫人擺桌酒菜在院子裡賞月。 | 酒 |
| 孫尚香 | life-skill-lines/zh-TW/pickling.json:754 | 嗯，脆爽入味，下酒最好不過了。 | 酒 |
| 孫尚香 | life-skill-lines/zh-TW/pottery.json:754 | 成了！這陶胚挺結實，裝酒正好。 | 酒（輕） |
| 孫尚香 | grabdrop/sun-shang-xiang.json:67 | 一杯茶泡半天，不如痛快喝碗酒來得爽快。 | 酒 |
| 孫尚香 | grabdrop/sun-shang-xiang.json:81 | 看見喜歡的就買下，我出嫁帶的東西可不少，不差這點。 | 婚嫁 |
| 黃月英 | dialogue/life/zh-TW/music_tea.json:1037 | 好啦，這首曲子總算彈順了，夫君聽了應該能睡個安穩覺。 | 婚嫁 |
| 諸葛亮 | affinity-lines/zh-TW/greet.json:3079 | 來，坐下歇歇，今天只有我們兩人。 | 獨處 |

## 表一之 B：16～17 歲點立繪會播（點頭像是否會播不確定），`hall-map/hall-chat-lines.json`

| 角色 | 行 | 原句 |
|---|---|---|
| 郭嘉 | 296 | 兵器我就不碰了，我的手只拿得動酒杯和毛筆，主公見諒啊。 |
| 郭嘉 | 300 | 主公，跟你混熟了我才說，你笑起來比我算準天下大勢還讓我開心。 |
| 郭嘉 | 309 | 別急著批公文，先陪我看看這壺新酒，醉了再談天下大事也不遲。 |
| 孫尚香 | 535 | 我身邊侍衛排成一列，連劉備進門都先問能不能走。 |
| 孫尚香 | 543 | 主公，其實跟你一起走，我連弓都懶得帶，這可是頭一回呢。 |
| 黃月英 | 2090 | 主公別亂碰那機關，它脾氣比我家夫君還倔，會咬人。 |
| 魯肅 | 4630 | 主公，其實我覺得你比榻上策還讓我期待，你的未來比我畫的還大。 |

## 不確定

- `recruit-lines/zh-TW/recruit_intro.json:739` 孫尚香「劉備那邊的事先不提……」：少年版走不走招募介紹沒確認。
- `grabdrop/*` 對「酒」物件的句子（郭嘉 :19,21；魯肅 :20-22；孫尚香 :20-22）：場上拿不拿得到酒類物件沒追到。
- `generals.json` 的 `historicalQuip`：孫尚香（約 :31034）、黃月英（約 :31335）提到出嫁、劉備、孔明。

## 表二：年齡不明

沒找到以角色 id 寫、年齡不明又有戀愛／酒／婚嫁的台詞。沒有 id 的路人台詞**沒有逐一查**。

## 程式目前沒讀取（接上前要清）

`greet-friend-1217/`、`shopkeeper-1217/`、`trade-1217/`、`events-1217-6/`、`grabdrop-8/`、`dialogue/battle-aftermath-1217.json` 裡有同類句子（多為郭嘉、孫尚香、魯肅）。

## 邊界句（請裁定要不要拿）

親近語氣（郭嘉 `affinity greet:900`、黃月英 `:1009,1011`、蔡琰 `:4399`、諸葛亮 `:3078`）；按摩／針灸的肢體接觸（`dialogue/life/zh-TW/acupuncture.json`、`life-skill-lines/zh-TW/massage.json:538`）；黃月英提到孔明的句子。

## 已被現有過濾擋住（不用處理）

關羽、趙雲的邀酒句；酒類送禮回應；涉及這些角色的互聊；烹飪酒句；酒館抓放。
