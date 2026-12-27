# v65：結親目標的年齡檢查，與 11 條用字提案

只是提案與草案，沒有改任何遊戲檔案。行號以 fe7aeec738 為準。

## 一、「先結親生個孩子，再回來陪孩子」會不會給未滿 18 的當家看到

| 存檔 | 會不會 | 說明 |
|---|---|---|
| v65 新開（第一年新流程） | 不會 | core/systems/FirstYearGoals.ts 把這一步換成「找份活路」，沒有培育步驟 |
| 舊存檔、遊戲第 1 年 | 特定情況會 | 走原表 data/master/year1-goals.json |

觸發條件（ui/core/Year1GoalsController.ts 第 87、94 行）：下一步是 y1_first_talk（第 5 步，動作是培育），而且名冊沒有可培育的子嗣。**沒有看當家年齡。**
要走到第 5 步得先完成第 4 步娶親，而娶親入口擋未成年，所以是「娶親後把主將換成未成年」或舊資料已有配偶紀錄才會碰到。

同一張表第 4 步「迎娶第一位配偶」（y1_first_spouse，鍵 year1.goal.first_spouse.action）也不看年齡：舊存檔第 1 年、當家未成年，做完前三步就會看到。這個比第 7 條更容易遇到。

補丁草案：docs/patches/year1-minor-head-v65.patch（套在 fe7aeec738）。當家未成年或年齡不明時，結親、生子類的下一步改指下一件還沒做的目標；沒有新增句子，不動存檔與獎勵。進度條的步數會跟著指到的那一件走。

## 二、其餘 11 條：原句 → 建議句

| # | 檔案／鍵 | 原句 | 建議句 |
|---|---|---|---|
| 1 | resources/data/life-town-residents.json，npc_40 的 role | 神祕在野方士（左慈伏筆） | 神祕在野方士 |
| 2 | ui/scenes/LobbyScene.ts 第 9383 行（寫死字串，沒有鍵） | 快進 {N} 季，來到{地點}：{原因} | 快轉 {N} 季，來到{地點}：{原因} |
| 3 | ui.ceremony.roast.first_year（中文在 core/systems/FirstYearText.ts:39） | 評審團擦了擦眼鏡：「今年先坐台下鼓掌。…」 | 評審團捋了捋鬍子：「今年先坐台下鼓掌。…」（引號內不改） |
| 3b | ui.ceremony.roast.1（主翻譯檔，同樣有眼鏡） | 評審團擦了擦眼鏡：「差一點點就上台領靈玉了，…」 | 評審團捋了捋鬍子：（引號內不改） |
| 4 | ui.opening.intro.p2_first_year、ui.opening.intro.p2（core/systems/NewPlayerOpening.ts） | …我們為你備好了夢境觀測位與全息頭盔，… | 要您決定：保留現代框架就不改；改成時代口吻可用「…今夜有一場舊夢在等你，…」 |
| 5 | child.talk.line1.dangjia（core/systems/FirstYearFlow.ts:108） | …孩子說：「諸葛亮！他草船借箭，我也想跟當家的借錢買糖。」 | …孩子說：「糖鋪掌櫃！他每天都有糖吃，我也想跟當家的借錢開一間。」 |
| 5b | child.talk.line2.dangjia（同檔 109） | 孩子說：「老師說曹沖稱象很聰明，那我來稱稱當家的零食有多重。」你默默把糖罐抱緊。 | 孩子說：「老師今天教用秤，那我來稱稱當家的點心有多重。」你默默把糖罐抱緊。 |
| 5c | child.talk.line3.dangjia（同檔 110） | 孩子認真地問：「劉備三顧茅廬才請到人，當家的要不要也三顧我的房間，請我出來吃飯？」 | 孩子認真地問：「請貴客要請三次才有誠意，當家的要不要也來我房門口請三次，請我出去吃飯？」 |
| 6 | ui.nurture.unveil_toast、ui.nurture.flow_empty_hint、ui.hub.nurture.unveil（開獎・培育） | {0} 滿 5 歲開獎！請到「開獎・培育」選宿命… | {0} 滿 5 歲了！請到「宿命・培育」選宿命…（按鈕名要一起改，另有 SeasonFastForward.ts:30、LobbyCityHubController.ts:52） |
| 7 | ui.hub.nurture.coming_status／coming_line | 雲霧施工中／還在蓋，別催～ | 尚在營造／屋子還沒蓋好。 |
| 8 | resources/data/minor-tea-lines.json 第 41 行的值 | 你來啦，一壺茶三十文，茶點另算。 | 你來啦，茶剛沏好，茶點另算。（原本的酒話也寫「三十文」，要不要一起改由您決定） |
| 9 | minor-tea-lines.json 第 13、52、61、64 行的值 | 嘗嘗／嘗一口／先嘗一口 | 嚐嚐／嚐一口／先嚐一口 |
| 10 | ui.academy.empty_guard.too_young_home_desc、too_young_seasons_desc（LobbyScene.ts:3174 有同句後備字） | 少主目前約 {0} 歲… | 孩子目前約 {0} 歲…（同一句後面是「先回府陪陪孩子」，「少主」指的是子嗣） |
| 11 | instructor.gacha.short.title、JobChangeController.ts:192、GameSession.ts:6266、GachaLocalRules.ts:41 | 靈玉不足… | 統一成「靈玉不夠…」（商店已用這個寫法） |

第 5 條的三句是孩子的玩笑話，建議句是草稿，請總PM 或寫手定。
