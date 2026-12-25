# 武將一天的資料要讓遊戲直接用，還缺的欄位

對象：`life-hero-routines-40.json`（planning/antigravity）。現有欄位是 trait、role、早午晚夜四段文字、meet、moodFlow。
下面每項附張飛原型裡的一筆實例（rt_01～rt_04「勇猛」四組）。欄位名是建議，值裡的 id 除註明外都是倉庫現有的。

| # | 缺什麼 | 為什麼需要 | 張飛實例 |
|---|---|---|---|
| 1 | 地點 id | 「校場」「驛道茶攤」是文字，對不到場景圖 | rt_01 早 `"sceneId":"mil_barracks"`；rt_03 午 `"sceneId":"mkt_teahouse"`（原文「驛道茶攤」沒有對應場景） |
| 2 | 遇到者的 id 或挑人條件 | 「守城同袍」「學府教官」對不到人 | rt_01 早 `"meet":{"generalId":"zhao_yun"}`，或 `"meet":{"sameFaction":true,"tag":"martial"}` |
| 3 | 觸發條件 | 不知道何時用哪一組 | `"when":{"trait":"勇猛","ageMin":18,"gold":"empty","likes":"tag_wine"}` |
| 4 | 後果 | 事情做完沒有任何數值或物品變化 | 早上切磋輸 `"effect":{"energy":-14,"mood":"angry","friendship":{"zhao_yun":1}}`（數值為示意；體力扣法參照 life-energy 的 martial） |
| 5 | 心情原因代號與表情列舉 | moodFlow 是四個詞，看不出原因，也對不到圖 | `"mood":{"face":"glum","why":"need.gold"}`（why 沿用 LifeWhy 代號；face 需要另訂列舉） |
| 6 | 串接鍵 | 四段互不相干，早上的事沒人回應 | 早 `"sets":"spar_lost:zhao_yun"`；傍晚 `"needs":"spar_lost:zhao_yun"` |
| 7 | 分歧條件 | 不知道送什麼換哪一組 | `"branch":{"tag_weapon":"rt_02","tag_wine":"rt_03","tag_book":"rt_04","default":"rt_01"}` |
| 8 | 道具與動作 id | 畫面不知道手上拿什麼、做什麼動作 | `"prop":"item_dukang_wine","action":"drink_sit"`（action 需要另訂列舉） |
| 9 | 翻譯鍵 | 中文直接寫在資料裡，無法多語 | `"morningKey":"life.routine.rt_01.morning"` |

美術面的缺口（姿勢、表情、孩童立繪、日常服裝）另列在 `art-list.md`。
