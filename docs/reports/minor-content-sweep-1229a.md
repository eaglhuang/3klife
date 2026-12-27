# 未成年內容掃描（stack-1229-a，只查不改）

範圍與方法（commit be7d493366，origin/cloud/stack-1229-a，全部以 git grep/git show 讀取）：
- 掃描：assets/resources/data（含 zh-TW 目錄與無語言後綴的資料檔）、assets/resources/i18n（含 parts）、assets/resources/i18n-fragments 的 zh-TW 字串值；assets/scripts 字串常值（非註解）。忽略 tests/ 與註解。
- 關鍵字：酒、杯、醉、宴、划拳、行令、戀、情書、心上人、提親、成親、嫁娶、洞房、親吻、賭、骰、押注、下注、博弈。
- 閘的判定：core/systems/AdultGate.ts 的 isLineBlockedFor／isMarkedLine（比對 data/minor-line-marks.json 的 patterns 與 lines）；程式端另有 isAdultAge／isAdultHousehold 等。上表只列「未被既有閘擋下、且沒有被確認為他人處理中」的句子。
- 統計：zh-TW 目錄與無語言後綴資料檔中含關鍵字的唯一字串共 8527 筆（已跳過 zh-CN／ja 檔），其中被 minor-line-marks 規則擋下的 8294 筆（台詞閘，計數如下）；未被擋下的 233 筆，去掉 zh-CN／ja／_note 後為 213 筆，再排除他人處理中 12 筆，剩 201 筆列於下表。
- 注意：台詞閘（isLineBlockedFor）只對「武將／店主開口」的句子生效，且 gambling 完全沒有規則。宴、賭、骰、戀（初戀、談戀愛）大多不在閘的規則內。
- 行號：取 git show 後首次命中的行；minified JSON 的行號不準，以「JSON 路徑」為準。

## 一、未成年看得到、沒有閘（依把握度排序：高 → 中 → 低）

| 檔:行 | JSON 路徑 | 原句（照抄，截短） | 誰看得到 | 閘 | 建議 |
|---|---|---|---|---|---|
| data/academy-achievements.json:139 | achievements/22/name/zh-TW | 賭贏一把 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/academy-achievements.json:140 | achievements/22/desc/zh-TW | 賭一把居然大成功，那一刻你覺得自己是天命之子。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/academy-achievements.json:145 | achievements/23/name/zh-TW | 賭神附體 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/academy-achievements.json:146 | achievements/23/desc/zh-TW | 賭一把大成功四次，隔壁的賭徒都想拜你為師。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/academy-graduation-speech.json:71 | speeches/B/2/zh-TW | 有些科目你們一直在跟它談戀愛，它卻很冷淡，沒關係，下次換你們主動一點。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/dialogue/child-pool/zh-TW.json:1675 | pool/teen/Brave/luk/ask/6 | {parent}，你年輕的時候有沒有跟人打賭輸過？ | 少年角色 teen 池（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/dialogue/child-pool/zh-TW.json:2352 | pool/teen/Playful/luk/play/6 | 再丟一次骰子，我賭這回還是我贏，反正我手氣向來好得很。 | 少年角色 teen 池（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/life-city-map.jianye.json:572 | spots/31/name | 賭坊 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/life-routine-pilot.json:76 | generic/mkt_gamble | 在賭坊看熱鬧 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/life-school-random-events.json:321 | events/29/options/2/label/zh-TW | 反過來問教官的初戀 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/life-shop-names.json:129 | shops/15/names/0/zh-TW | 聚寶骰坊 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/life-shop-names.json:131 | shops/15/names/2/zh-TW | 大小通賭館 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/street-char-popup.json:126 | venueActions/mkt_gamble/replies/1/zh | 小賭怡情，輸了可別哭。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/ACADAFFIX.zh-TW.json:23 | ui.academy.affix.risk_taker.desc | 賭一把大成功機率 +20%，但受傷機率 +20%。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/ACADAFFIX.zh-TW.json:26 | ui.academy.affix.gambler_luck.name | 賭神附身 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/ACADAFFIX.zh-TW.json:27 | ui.academy.affix.gambler_luck.desc | 賭一把大成功機率 +20%，但所有課程成長 -20%。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/ACADAFFIX.zh-TW.json:31 | ui.academy.affix.careful_steps.desc | 受傷機率 -20%，但賭一把大成功機率 -20%。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/ACADAFFIX.zh-TW.json:39 | ui.academy.affix.gossip_week.desc | 賭一把大成功機率 +20%，但休息回復 -20%。整週都在八卦，睡不好。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/ACADAFFIX.zh-TW.json:51 | ui.academy.affix.chl_bad_luck.desc | 賭一把大成功機率 -20%，受傷機率 +30%。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/GAMBLE.zh-TW.json:100 | ui.academy.gamble.narration.win.1 | 賭贏了！你的眼睛亮得像燈籠，旁邊的人都看呆了。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/GAMBLE.zh-TW.json:102 | ui.academy.gamble.narration.win.3 | 賭桌上一片驚呼，你把賭注往前一推，笑得像個小財神。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/GAMBLE.zh-TW.json:106 | ui.academy.gamble.narration.lose.1 | 賭輸了。你摸摸口袋，只剩一顆鈕扣叮噹作響。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/GAMBLE.zh-TW.json:41 | ui.academy.gamble.rumor.gamble.label | 押題賭一把 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/GAMBLE.zh-TW.json:48 | ui.academy.gamble.cricket.gamble.label | 下注一把 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/parts/T15.zh-TW.json:12 | life.gift.tag.gambling | 賭局 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/zh-TW.json:4794 | life.scene_line.mkt_gamble.2 | 骰子一搖，心都提到嗓子眼了。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/zh-TW.json:5962 | life.street_event.old_chess.b.label | 下注賭一把 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/zh-TW.json:6139 | life.street_shop.mkt_gamble | 門還沒開，要賭等開張再說。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/zh-TW.json:7478 | life.throw.gmb.fb.name | 誤入賭坊 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| i18n/zh-TW.json:7486 | life.throw.gmb.kick.l1 | 我家教不許賭！ | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 改寫去掉賭博；未成年禁賭，目前無閘（高） |
| data/academy-lines/academy-lines.library.json:1436 | lines/1434/textZhTw | 再賭一把，誰先學會下一招，誰就請大家吃糖。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/academy-run-recap.json:82 | closing/31/text/zh-TW | 每次都賭一把，每次都贏，這運氣不去買彩券真是可惜了。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/affinity-lines/zh-TW/request.json:895 | jian-yong/friend/1 | 這事就靠你啦，我賭你一定辦得成！ | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:106 | cao-hua/lines/disliked/1 | 賭博傷家，我不希望家裡有這種東西，還請收回。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:199 | chen-zhi/lines/liked/0 | 博戲講究算計，這副賭具拿來解悶最好。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:200 | chen-zhi/lines/liked/1 | 這賭具做得精巧，我留著和同僚消遣。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:33 | zhao-yun/lines/disliked/0 | 骰子？沙場上靠的是刀，不是賭運氣，這份你拿去玩吧。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:488 | han-sui/lines/liked/1 | 骰子！來來來，咱們賭兩把，我先押一注！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:57 | bian-fu-ren/lines/disliked/0 | 骰子叮噹作響聽得我心慌，還是別擺在這裡了。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:70 | bu-lian-shi/lines/disliked/1 | 這些賭具是男人家的玩意兒，我可不敢碰，拿走吧。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:82 | bu-zhi/lines/disliked/1 | 賭具不宜擺在公廳，傳出去像什麼話，還請收回。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:836 | meng-da/lines/liked/1 | 好賭具！沙場上的膽子，都是這樣練出來的。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:847 | mi-heng/lines/liked/0 | 骰子配茶，閒來一局正好，謝謝你想著我。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:9 | guan-yu/lines/disliked/0 | 賭具我不碰，輸了還得拿兵餉去補，划不來。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/gift/zh-TW/tag_gambling.json:94 | cao-ang/lines/disliked/1 | 骰子一響人就心浮氣躁，我不敢沾，還請見諒。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/life/zh-TW/chess_art.json:98 | lu-bu/1 | 哈哈，將死了！願賭服輸，這盤我呂布贏定了！ | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/life/zh-TW/divination.json:159 | xu-huang/2 | 這卦象怎麼也對不上，老天爺是在跟我賭氣嗎？ | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/lines-1210-steed.json:78 | lines/steed.obtain/Playful/1/zh-TW | {general}：{horse}，咱倆先跑一圈，看誰先喊累！我賭你先！ | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/lord-lines/zh-TW.json:1883 | lords/sun_quan/war/reject/0 | 這樣做太冒進了，我不能拿將士的性命去賭，再想想。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/season/zh-TW/dragon_boat.json:180 | gao-gan/1 | 河邊看龍舟賽，賭一把誰會贏，你要不要跟我一起？ | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/season/zh-TW/dragon_boat.json:436 | lv-fan/1 | 龍舟賽好看歸好看，賭注要是超過預算，我可不會替你們補上。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/season/zh-TW/dragon_boat.json:464 | man-chong/1 | 龍舟賽好看，划得快不快我不管，只要沒人偷偷押注就好。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/dialogue/season/zh-TW/winter.json:540 | sun-ce/1 | 雪下這麼大，還是窩在屋裡跟大家擲骰子吧。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/events-1217-6/wang-ji.json:17 | events/victory/3 | 贏在準備充足，沒有一步是賭出來的。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/hall-map/hall-chat-lines.json:4364 | generals/zhu-bao/3/text | 主公，我賭運氣老是輸，可跟著你，我就覺得今天一定贏。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/hero-requests.json:250 | troubles/3/title | 釣魚賭輸了 | 英雄請求（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/hero-requests.json:267 | troubles/3/lines/ask/male/0 | 主公救我！我跟人賭釣魚輸了，要請全營吃一個月的餅。讓我去河邊練練，把本錢釣回來。 | 英雄請求（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/hero-requests.json:267 | troubles/3/lines/ask/female/0 | 主公救我！我跟人賭釣魚輸了，要請全營吃一個月的餅。讓我去河邊練練，把面子釣回來。 | 英雄請求（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/life-encounter-events.json:14 | locations/0/choices/2/label | 跟他打賭誰數得快 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/life-skill-lines/zh-TW/chess_art.json:135 | da-qiao/fail_or_idle | 輸了一子，沒關係，下次再與你博弈。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/happy.json:1813 | sun-yi/5 | 廚房飄來肉香，我敢打賭，今晚一定有好菜！ | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/happy.json:2327 | yuan-shang/3 | 嘿，今天手氣真好，連擲骰子都一路贏過去。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/happy.json:743 | guo-jia/3 | 今天運氣好得很，連骰子都乖乖聽我的話。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/happy.json:881 | huang-gai/9 | 老夫今天手氣好，連擲骰子都贏了三回。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/idle.json:1195 | liu-feng/4 | 不知道今天晚飯有沒有肉，我心裡先打個賭。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/idle.json:2371 | yuan-tan/4 | 我在算今天廚房會端什麼菜，賭是燉肉。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/lobby-lines/zh-TW/idle.json:958 | jian-yong/7 | 嗯，不知今天廚房會端出什麼，我先在心裡賭一把。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/mission-defs-bundle.json:1 | defs/missions/military/MIL_FIRE_CAMP.json/branches/4/objecti | 改行夜襲劫營，不賭風向 | 任務文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/pair-dialogues/zh-TW.json:4510 | data/sun-quan__yi-ji/lines/1/B | 寬敞不寬敞，改天咱們打個賭，看誰先把荊州還回來。 | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/trade-1217/zhu-huan.json:11 | lines/buy_goods/0 | 這批貨我收了，錢雖少，我敢賭一把！ | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| i18n/parts/CHALLAFFIX.zh-TW.json:15 | ui.academy.challenge.tightrope.desc | 賭一把大成功機率 -20%，受傷機率 +15%，膽子大才敢走。 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| i18n/parts/T1.zh-TW.json:52 | UI_DAILY_NEWS_POOL_G03_ACTION | 跟{0}打賭，看誰先把饅頭吃完 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| i18n/zh-TW.json:15767 | life.week.opening_roommates_01.d2.b | 共用書案上多了一道墨漬與一根歪毛筆，雙方盯著對方的袖口看了整整三息。誰也不肯先認，結果各自賭氣把自己那半張桌子整理得比軍 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| i18n/zh-TW.json:2494 | ui.ceremony.crowd.cheer.4 | {0}賭一包瓜子，今年的黑馬就在現場！ | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| i18n/zh-TW.json:2566 | ui.ceremony.podium.aud.board.house.2 | {1}第一名是{2}！{0}賭一包瓜子，明年換人坐。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 確認語境，改寫或加閘（中） |
| data/affinity-lines/zh-TW/request.json:1362 | mi-zhu/friend/0 | 兄弟，幫我個忙唄？事情辦成了，我宴你一頓！ | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:1636 | lines/yin-mo__win/lines/2 | 慶功宴別找我，我要回去查書。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:2222 | lines/chen-zhi__win/lines/2 | 慶功宴我排好了，座位全都對得上。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:2581 | lines/qin-mi__win/lines/2 | 慶功宴備好沒？我嘴都餓得想答辯了。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:3029 | lines/guo-nu-wang__win/lines/2 | 慶功宴坐哪桌，本宮早看準了。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:3126 | lines/sun-lu-ban__win/lines/1 | 慶功宴先別急，本宮先把座位排好。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:3274 | lines/xu-shi__lose/lines/2 | 主公別氣，下回換妾身設宴討債。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:3625 | lines/wang-furen-wu__win/lines/0 | 主公贏了就好，我這就去準備宴席。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:620 | lines/dong-zhuo__win/lines/1 | 慶功宴桌子再加長三張，夠氣派才行！ | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:633 | lines/yuan-shao__win/lines/0 | 主公，贏啦！慶功宴辦哪家好？ | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/battle-aftermath-1217.json:754 | lines/yuan-shu__lose/lines/2 | 打輸沒關係，反正宴席沒人來吃。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/dong-zhuo.json:1 | tag_music/neutral/1 | 嗯，收下了，哪天宴席上缺人彈再拿出來用。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/dong-zhuo.json:1 | tag_tea/neutral/0 | 茶嗎？放著吧，下回宴席後讓人沏一壺看看。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/fei-guan.json:1 | tag_music/liked/0 | 這琴音色真好，改天宴客時彈一曲，氣氛肯定熱絡起來。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/guo-nu-wang.json:1 | tag_meat/liked/1 | 哎呀，這肉鮮嫩多汁，今晚的宴席有著落了，多謝你呀。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/guo-tu.json:1 | tag_music/liked/0 | 這琴音色清亮，往後宴席上露一手，可就風光啦！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/hu-zun.json:1 | tag_music/liked/1 | 送我樂譜啊？我要學一首，下次宴會露一手給大家看。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/liu-ye.json:1 | tag_wine/neutral/1 | 嗯，這壇看起來不錯，留著宴客也挺合適。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/mi-zhu.json:1 | tag_music/liked/1 | 哎呀，主公連這個都想到，往後家裡宴客可有雅興了。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/sun-jun.json:1 | tag_music/liked/1 | 好東西！這份樂譜我會讓人練熟，改天宴上奏給大家聽。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/sun-jun.json:1 | tag_music/neutral/0 | 樂器先收著，哪天宴會再拿出來用。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/sun-qian.json:1 | tag_music/liked/0 | 這琴音色真好！宴席上我來上一曲，氣氛一暖，談事情就順了。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/sun-shang-xiang.json:1 | tag_wine/neutral/1 | 嗯，收下了，改天宴席上或許派得上用場。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/yuan-shu.json:1 | tag_book/neutral/1 | 嗯，收下了，等宴席散了再翻翻看。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/yuan-shu.json:1 | tag_book/disliked/1 | 這書太厚了，朕怕翻到一半就趕不上開宴了。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/yuan-shu.json:1 | tag_document/disliked/1 | 這卷宗太嚴肅，朕現在只想辦宴席，不想批文件。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/yuan-shu.json:1 | tag_meat/liked/0 | 哇，肉！快拿去廚房，今晚的宴席終於有大菜了！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/yuan-shu.json:1 | tag_tea/liked/0 | 好茶！朕正想找個東西配宴席，這茶香氣真不錯！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift-general/zh-TW/zhang-jue.json:1 | tag_meat/liked/1 | 好肉！我最愛這一味，今晚就來開個小宴，多謝你啦。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift/zh-TW/tag_meat.json:2872 | wu-guo-tai/lines/liked/0 | 葷食添一盤，宴席上就熱鬧多了。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift/zh-TW/tag_meat.json:4762 | xi-qiang-gongzhu/lines/loved/1 | 哇，這塊肉又厚又嫩，草原上的篝火宴也沒這麼豐盛！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift/zh-TW/tag_music.json:2508 | sun-quan/lines/loved/0 | 好樂器！改天擺宴時正好用上。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift/zh-TW/tag_music.json:2872 | wu-guo-tai/lines/liked/0 | 樂器收下了，宴席上正好可以奏一曲。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift/zh-TW/tag_music.json:3337 | yuan-shu/lines/loved/1 | 鼓啊笛啊，最能助興！來來來，我要開宴了！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/gift/zh-TW/tag_music.json:565 | dong-yun/lines/loved/1 | 好樂器！改天宮中宴會可以拿來用。 | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/life-skill-1217-full/bonesetting.json:26 | lines/hou-zhang-huanghou/4 | 夾板綁到一半，忽然想起今早該賜宴的菜單，這結怎麼打成蝴蝶了？ | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/life-skill-1217-full/jade_carving.json:434 | lines/yuan-shu/4 | 這玉屑吹一口就滿壽春飛，朕多磨幾顆，宴席沒人來也不寂寞。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/lord-lines/zh-TW.json:2180 | lords/yuan_shao/summit/opening/0 | 今日請你來，是想跟你好好談談天下的事。四世三公的袁家，向來講究排場，你就當是來赴一場宴席吧。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/lord-lines/zh-TW.json:2205 | lords/yuan_shao/unrest/opening/1 | 此事我已擺開宴席，諸將皆在，就等你拿個主意，莫要讓我失了顏面。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/lord-lines/zh-TW.json:2350 | lords/yuan_shu/summit/opening/0 | 你來得正好，本公子今日設宴，有件大事非你不可，別客氣，坐下慢慢談。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/season/zh-TW/autumn.json:763 | yuan-shao/0 | 秋風一吹，我又想起以前在洛陽的日子，那時候的宴會真是熱鬧，可惜人都散了。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/season/zh-TW/double_ninth.json:435 | lv-fan/0 | 重陽登高要花腳力，不花錢，但若要宴席，記得先報備。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/season/zh-TW/mid_autumn.json:532 | sima-yi/1 | 月餅別吃太多，留點胃口給晚上的宴席。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/season/zh-TW/new_year.json:47 | cao-pi/0 | 新年到了，府裡要辦的宴席一堆，光排座次就夠我頭疼。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/season/zh-TW/new_year.json:767 | yuan-shu/0 | 新年到了，我也難得大擺宴席，只是不知道誰會來赴宴。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/dialogue/season/zh-TW/spring.json:124 | dong-bai/1 | 百花開得正好，可我滿腦子還是下週的宴席名單。 | 季節對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/bian-fu-ren.json:16 | events/victory/2 | 喜事一樁，宴席備簡單些，心意到了就好。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/cao-hong.json:15 | events/victory/1 | 贏是贏了，宴席簡單點，錢要花在刀口上。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/cao-pi.json:14 | events/victory/1 | 設宴吧，今日當賦詩一首，助助興。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/dian-wei.json:45 | events/married/1 | 喜宴我來守門，誰敢鬧事，先過我這關！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/dong-bai.json:16 | events/victory/2 | 這一仗打得漂亮，宴席擺起來吧！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/dong-zhuo.json:18 | events/victory/4 | 哈哈，天下誰敢不服，今夜通宵設宴慶賀！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/dong-zhuo.json:54 | events/child/4 | 哈哈，本相國又多一個臉面，擺宴三日不散！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/guan-yin-ping.json:48 | events/married/2 | 新人好福氣，我可要多吃兩碗喜宴！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/hu-zun.json:22 | events/defeat/2 | 這一仗我認栽，下回絕不在橋上設宴了。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/hua-xin.json:14 | events/victory/0 | 贏了是好事，但慶功宴別鋪張，留些糧餉。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/jin-huan-san-jie.json:15 | events/victory/1 | 贏啦！今晚洞裡擺宴，大家盡管吃！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/liu-furen-yuan.json:15 | events/victory/1 | 宴席備妥了，人人都有份，不許亂。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/mi-heng.json:18 | events/victory/4 | 慶功宴我來，順便把在座各位都點評一遍。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/quan-cong.json:19 | events/victory/5 | 打贏了，慶功宴的糧食我先墊上。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/sun-hao.json:13 | events/victory/0 | 贏了贏了！擺宴擺宴，今晚朕要好好玩個夠！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/sun-jun.json:51 | events/married/5 | 喜宴排場要大，丟了我的面子可不行。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/sun-qian.json:41 | events/married/2 | 恭喜恭喜，我備好吉祥話，一路說到喜宴上。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/wang-yue.json:51 | events/married/5 | 祝你們和和美美，宴席剩的錢我替你收著。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/yuan-shao.json:17 | events/victory/3 | 今日大捷，宴席擺開，所有人都有賞。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/yuan-shu.json:14 | events/victory/1 | 今日大捷，擺宴！朕要賞賜三軍！ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/yuan-shu.json:16 | events/victory/3 | 打贏了！壽春的宴席今晚就開，誰敢不來？ | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/zhang-chang-pu.json:18 | events/victory/4 | 勝了別張揚，慶功宴我就不去了。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/events-1217-6/zhuge-ke.json:47 | events/married/3 | 好日子到了，我多吃兩碗喜宴不算失禮吧。 | 事件對話（資料夾未見程式引用，待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/festival-riddles-30.json:86 | items/4/why | 演義裡，劉備、關羽、張飛於桃園設宴結為異姓兄弟。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/general-avatar-crops.json:1261 | crops/xu-shi/$note | 2026-11-06 徐氏新版(1024×1536)；裁框(370,0)+330×330納入三叉銀梳、辮冠、臉與上肩，排 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:17644 | 113/historicalQuip | 發明麻沸散還教人打五禽戲，是古代麻醉科權威加健身教練，一人身兼多職。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:30453 | 200/historicalAnecdote | 司徒王允設連環計時，貂蟬並非只是一名被擺布的歌姬。她周旋於董卓與呂布之間，靠的是極準的觀色與分寸；一場宴席裡多看一眼、慢 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:30576 | 200/historicalQuip | 宴席上多看一眼就攪亂董卓與呂布，人家只是眼神管理一流，局勢自己就崩了呢。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:35433 | 234/historicalAnecdote | 《三國志·孫翊傳》裴注：媯覽、戴員殺孫翊，媯覽見徐氏美貌欲奪之；徐氏偽為順從，密聯舊將邊鴻，在宴席上成功誅殺媯覽、戴員， | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:35448 | 234/storyStripCells/2/text | 設宴誅凶報夫仇 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:36454 | 241/historicalAnecdote | 來鶯兒在後世傳說裡是洛陽的名歌姬，後來成為曹操的寵妾。故事說她與侍衛王圖相戀，事發後她向曹操坦承一切，願以自己的性命替王 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:36757 | 243/bloodlineRumor | （傳聞，待確認）據說她終身守著一件舊舞衣，一遇宴樂就轉身離席。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/generals.json:7359 | 45/bloodlineRumor | 袁氏祖宅最講究鏡台，據說每逢大宴，鏡面都會比平日更亮。可老僕私下說那不是貴氣，是太多人同時想看自己站在最中央，亮到最後反 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/grabdrop-8/dong-zhao.json:40 | lines/item_wine/4 | 好，這壇我先收著，改日替主公設宴時正好派上用場。 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/hall-map/hall-chat-lines.json:697 | generals/zhou-yu/1/text | 宴席上有人彈錯音，我回頭看一眼，他就嚇到手抖了。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/hall-map/hall-current-events.json:121 | parts/kinds/beauty_show/zh-TW/0 | 聽說{actor}那邊辦了個選美宴，城裡的人都跑去看熱鬧 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/hall-map/hall-current-events.json:121 | parts/kinds/beauty_show/zh-TW/1 | {actor}舉辦了盛大的宴會，聽說來了不少美人 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/hero-daily-schedule-spring.json:839 | springSchedules/71/reason | 宴請賓客顧全顏面 | 所有年齡（待確認） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/dyeing.json:344 | hu-zun/good | 顏色正吧？穿出去不丟人，宴席用得上。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/fishing.json:994 | yuan-shu/good | 看，上鉤了！這魚夠大，夠我今晚宴客用了。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/music_tea.json:519 | lu-bu/good | 哈，這曲子聽得順耳，我都有點陶醉了。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/music_tea.json:619 | meng-huo/good | 哈哈，這曲子好聽吧，我自己都陶醉了！ | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/pottery.json:184 | dong-zhuo/good | 嘿，這甕夠大，宴席上正好用。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/singing.json:1133 | zhu-jun/start | 唱曲子我年輕時常在宴席上唱，今天來一段，你們聽聽。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-lines/zh-TW/singing.json:89 | cao-zhi/good | 這嗓子今天特別亮，唱得自己都陶醉。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/life-skill-works.json:3953 | recipes/7/name | 全魚宴 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/gift_thanks.json:2356 | yuan-shu/1 | 這份禮我收下了，下次宴席一定請你來！ | 送禮後武將反應（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/greet.json:2355 | yuan-shu/0 | 喔，你來啦？坐坐坐，我正準備開宴席呢。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/happy.json:1468 | mi-heng/8 | 嗯，我這鼓聲越練越有韻味，連自己都陶醉了。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/idle.json:108 | bu-lian-shi/9 | 數一數日子，下個月又有幾場宴席要張羅了。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/idle.json:2164 | xu-shi/1 | 不知道孫權大人今天又要設什麼宴席…… | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/idle.json:2355 | yuan-shu/0 | 宴席都擺好了，怎麼就沒人來呢…… | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/lobby-lines/zh-TW/tired.json:460 | dong-zhuo/8 | 喘口氣，等我歇夠了，再擺大宴。 | 大廳閒聊（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/mission-defs-bundle.json:1 | defs/missions/diplomacy/DIP_ALLIANCE_NEIGHBOR.json/text/deta | 鄰郡地當要衝，太守素有「風吹兩邊倒」的名聲。近來他宴請的賓客越來越雜，是搖擺、被買通、還是另有野心，外人看不真切。 | 任務文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/mission-defs-bundle.json:1 | defs/missions/diplomacy/DIP_ALLIANCE_NEIGHBOR.json/facts/0/l | 太守三天兩頭換說法，今日親近你，明日又與別人宴飲。 | 任務文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/mission-defs-bundle.json:1 | defs/missions/diplomacy/DIP_ALLIANCE_NEIGHBOR.json/branches/ | 宴飲三日，太守每回都轉開了話題。 | 任務文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/pair-dialogues/zh-TW.json:1046 | data/cao-ren__sima-zhao/lines/0/B | 哪比得上你，走路都帶風，像要去赴宴。 | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/pair-dialogues/zh-TW.json:4186 | data/sima-zhao__zhong-hui/lines/0/A | 別忘了晚上的宴席，記得準時。 | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/recruit-lines/zh-TW/farewell_short.json:775 | yuan-shu/0 | 要出遠門？那你早點回來，我的宴席還等你開席呢。 | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/recruit-lines/zh-TW/recruit_intro.json:154 | diao-chan/1 | 別看我柔柔弱弱的，宴席上的局我最會布。 | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/shopkeeper-1217/dong-zhuo.json:20 | lines/pharmacy/1 | 吃多了排場大宴？我替您配碗清胃的湯藥。 | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/shopkeeper-1217/xu-shi.json:7 | lines/tavern/1 | 聽說您宴席上那一手，大夥都拍案叫絕！ | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/trade-1217/hu-zun.json:11 | lines/buy_goods/0 | 這批貨我全收了，今晚正好拿來宴客！ | 武將／店主對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/world-stage/lord-personality.json:126 | nations/dongzhuo/personaNote | 好排場、愛美色，脾氣說來就來。最愛擺宴席、看表演，惹毛了就動武。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/world-stage/lord-voice-lines.json:224 | dedicated/dongzhuo/truce/text | 且慢動手，先擺宴再說。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| data/world-stage/lord-voice-lines.json:72 | dedicated/wu/summit/text | 設宴相會，利害當面算清。 | 諸侯／世界對話（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/ACADCHAINUI.zh-TW.json:8 | ui.academy.flow.season.CAT_2.a | 收下魚乾，一起開魚乾宴 | 學府學生（未成年） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/HORSE.zh-TW.json:282 | HORSE.wuma.desc | 唐玄宗壽宴上會隨音樂跳舞的馬，連杯子都能銜著。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/SWORN.zh-TW.json:103 | SWORN.TITLE.TRIPLE.08.COND | 三人結拜後，三人連續三次宴飲皆到場 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/SWORN.zh-TW.json:147 | SWORN.TITLE.NAMED.13.NAME | 鳳雛飲宴之友 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/SWORN.zh-TW.json:73 | SWORN.TITLE.PAIR.08.COND | 結拜後，二人同席宴飲 3 次 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/T12.zh-TW.json:169 | life.work.work_noodles_4.desc | 鮮蝦熬成的高湯，麵條爽滑，蝦肉彈牙，是宴席上的壓軸。 | 生活圈／街頭（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/parts/TEABREW.zh-TW.json:43 | TEABREW.comment.good.20 | 茶香飄到隔壁營帳，隔壁的人敲門問我是不是偷開了宴席。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:11812 | ui.academy.graduation_event.GRAD_BANQUET.title | 結業宴席 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:1906 | ui.annual_ranking.lobby.ceremony_ready | 【歲末盛典】諸侯齊聚，大宴揭幕！ | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:3229 | ui.ceremony.podium.judge.governance.out | 評審團推了推眼鏡：「治政榜拚的是帳本，本府明年少開幾場宴會，數字就好看了。」 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:4129 | fun.fun04.fb.playful.2.os | 連禮數都想省，我看{he}是想把場面直接變成宴會。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:4242 | oathHall.noteBanquetSevered | 已割袍斷義，無法同席宴飲 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:6397 | ui.academy.event.desc.SE_AUTUMN_CRAB_FEAST | 書院辦螃蟹宴，大盤子上最肥的那隻，眼看就要被隔壁同學一把抓走。 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |
| i18n/zh-TW.json:7636 | life.throw.mns.banquet.name | 誤闖宴席 | UI 文字（所有年齡） | 無（閘只擋 酒/醉/戀/婚 字樣） | 宴席／比喻用法，不含酒或賭，人工確認即可（低） |

## 二、已排除（他人處理中）

學府「賭一把」季事件（academy-growth-rules.json 的 seasonEvent pool 18/20/23/24/26/29/30/35、i18n SE_AUTUMN_KITE／SE_AUTUMN_HARVEST_DUTY／SE_WINTER_*／SE_GAMBLE_*）、骰子宵夜、蟋蟀押注、後宮女官、「這杯酒一定要乾」，共 12 筆依指示略過。
注意：ACADAFFIX／GAMBLE／CHALLAFFIX 等學府「賭一把」詞條未在排除清單內，已列於上表高／中，請確認是否與季事件同案。

## 三、有閘（只給數量）

- 台詞閘（isLineBlockedFor／isMarkedLine）擋下的唯一字串：8294 筆（pattern 命中 8275、marks lines 15、household invite 4）。主要家族：武將台詞（dialogue/gift-general 酒類、lobby、affinity、recruit、life-skill、grabdrop、events-1217-6、shopkeeper、npc-pool、pair-dialogues、season 等）。注意：這是「若被當台詞播，會被擋」的數量，並不代表所有 UI 都有閘。
- 程式端已有閘的家族（抽樣核對）：SeasonChronicle.ts:206-236（軼事）、SeasonPersonalityEvents.ts:302（FEAST_REQUEST／NEW_S01 對未成年不抽）、OutingRegionEvents.ts:100（e04 adultOnly，未成年整卡拿掉，見 538-543）、LifeSchedule.ts:766（未成年喝酒改喝茶）、LifeWorkDesk.ts:81（未成年不能在酒樓工作）、LifeStoryPlanner.ts:757（未滿 18 不演酒醉感情事）、LifeProtoScene.ts:3326-3340（提親與喜酒只給成年人）、OathHallController.ts:221-235（當家、對方未成年不能喝酒）、GiftReactionService.ts:164（未成年送酒改回不喜歡）、OfflinePersonalityBehavior.ts:108（離線行為依年齡）、MissionFitness.ts:102（結緣任務只給成年人）。
- 上列程式閘為抽樣核對，未逐鍵驗證每個 UI 字串（例如 life.why.*、life.routine.* 的全部鍵）。

## 四、無法確定（沒查到引用或未核對）

- 未找到程式引用的資料夾（推定未載入，仍需確認）：data/dialogue/child-pool（teen 池，未成年，有 2 筆高風險）、data/events-1217-6、data/hero-requests.json、data/life-shop-names.json、data/battle-aftermath-1217.json、data/trade-1217、data/grabdrop-8、data/academy-graduation-speech.json（未見直接引用）。
- 非台詞的酒名與店名：ItemDef.ts:122-124（ITEM_WINE_*，道具售賣與誰可取得未核對）、OathHallController.ts:39-60（名酒結義 UI，只有酒的細項有閘）、MercenaryOath.ts:65-93（結義 ritual 文字）、CivilianNpcView.ts:41（wineshop 標籤）、LifeShopKeeperText.ts:16（酒樓店主文字）、LifeRoutineText.ts（rt_child_02/rt_prime_* 酒樓用餐，未確認 rt_child 是否含未成年可見的飲酒路線）。
- 程式內硬寫字串：OutingRegionEvents.ts:361（酒肆裡的無名詩稿，非 adultOnly，只有「酒肆」地名，待判）、SeasonChronicle.ts:148 已由閘擋下、MindLineTemplates.ts:39（「{self}請你喝酒」，MindRequests 只對請求句有閘，這個模板是否經過閘未確認）、MissionUxText.ts:145（情書，依 MissionFitness 判定，未核對）。
- 未查：data/*/zh-CN、ja 目錄；lines 內以英文或日文寫的句子；tests/；所有 .meta 檔；dialogue 資料夾以外的 JSON 內嵌字串未逐筆核對是否在 UI 上顯示。

## 五、程式字串常值（assets/scripts，非註解）
共 111 行命中。本節只抽樣處理代表項（第三、四節），未逐行判定；完整清單見 /tmp/claude-0/s/630551815126/scratchpad/wk/script-literals.txt。

