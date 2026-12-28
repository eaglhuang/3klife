# 未成年文字補丁（wt-m，未 push）

| # | 做法 | SHA | 測試（紅→綠） |
|---|---|---|---|
| 1 | 日報引擎收 adult 旗標；未滿 18／不明者不抽含酒句型、採買不含「一壺好酒」，酒句的同伴只從成年人抽；GameSession 帶入 isAdultGeneral | f80361d9a2 | MinorNewsWine |
| 2 | 觀禮詞出字前過 isLineBlockedFor（另以 mentionsBrew 補抓），改用現有句 crowd.win.2；結義賀詞改 oath_congrats.3 | f8780953f7 | MinorCeremonyWine |
| 3 | 當家未滿 18／不明時，諸侯來訪過濾含酒字的句子（退回 generic） | 8280c1cc08 | MinorLordWine |
| 4 | 賭坊加入拖入禁入清單；排班排到賭坊改去大街；單人台詞與兩人閒聊不出 | b296091125 | MinorGambleHouse（只測純函式，場景接線未實機驗） |

另跑通過：LifeGrabDrop、AdultGate、LordLineService、DailyNewsEngine、DailyNewsPool、YearEndCeremonyCrowd、MinorLineGate、GameSessionDailyNews。
型別檢查：TS2304／TS2552 為 0（另見一筆 YearEndCeremonyPanel.ts TS2339 tween.stop，位置非本次改動，未查）。未跑全套、未實機。

## 沒做到／注意
- 「賭一包瓜子」兩句（crowd.cheer.4、podium…house.2）屬玩笑打賭，沒擋。
- 第 1 項只看日報主角與同伴年齡，不看當家；成年武將仍可能「買酒慰勞」未成年主公。已存檔的舊日報不改。
- 第 3 項以「酒／釀」字判定，en／ja 只靠既有詞樣，沒逐語系驗。
- 第 4 項：城市 Q 頭地圖沒有賭坊建築，未改；排班的「下一處」預告未改。
- 學府賭博玩法未改，見下表。

## 學府賭博字詞 原句→建議句（只列表，未改碼，數值與玩法不變）
只列繁中；「賭注、籌碼、押注」類旁白一併換掉。

| 來源 | 原句 | 建議句 |
|---|---|---|
| GAMBLE rumor.gamble.label | 押題賭一把 | 押題拚一把 |
| GAMBLE cricket.gamble.label | 下注一把 | 讓蟋蟀上場 |
| GAMBLE chess_bet.gamble.label | 下重注，殺到底 | 放手強攻，殺到底 |
| GAMBLE chess_bet.line | 老棋士把棋盤推到你面前，笑咪咪地說：「下一盤，輸的請喝茶。」 | 老棋士把棋盤推到你面前，笑咪咪地說：「下一盤，輸的負責泡茶。」 |
| GAMBLE narration.win.1 | 賭贏了！你的眼睛亮得像燈籠，旁邊的人都看呆了。 | 成功了！你的眼睛亮得像燈籠，旁邊的人都看呆了。 |
| GAMBLE narration.win.3 | 賭桌上一片驚呼，你把賭注往前一推，笑得像個小財神。 | 四周一片驚呼，你放膽往前一步，笑得像個小財神。 |
| GAMBLE narration.lose.1 | 賭輸了。你摸摸口袋，只剩一顆鈕扣叮噹作響。 | 沒成。你摸摸口袋，只剩一顆鈕扣叮噹作響。 |
| GAMBLE narration.lose.2 | 運氣像被狗叼走，這一把輸得連渣都不剩。 | 運氣像被狗叼走，這一回敗得連渣都不剩。 |
| GAMBLE narration.lose.3 | 你還來不及哀號，對方已經笑嘻嘻地把籌碼收走了。 | 你還來不及哀號，場面已經收拾得乾乾淨淨。 |
| GAMBLE narration.lose.5 | 一把輸光，你默默告訴自己：下次一定，下次一定。 | 全盤落空，你默默告訴自己：下次一定，下次一定。 |
| GAMBLE narration.lose.6 | 贏家拍拍你的肩說「下次再來」，你只能擠出一個苦笑。 | 旁人拍拍你的肩說「下次再來」，你只能擠出一個苦笑。 |
| academy-growth-rules.json | 賭一把放高風箏（六成衝天，四成斷線） | 拚一把放高風箏（六成衝天，四成斷線） |
| academy-growth-rules.json | 賭一把扛下全部麻袋（七成變壯，三成閃到腰） | 拚一把扛下全部麻袋（七成變壯，三成閃到腰） |
| academy-growth-rules.json | 賭一把搶最大隻螃蟹（五成到手，五成被夾） | 拚一把搶最大隻螃蟹（五成到手，五成被夾） |
| academy-growth-rules.json | 賭一把包下整條街的雪（六成大力士，四成累趴） | 拚一把包下整條街的雪（六成大力士，四成累趴） |
| academy-growth-rules.json | 賭一把用冰碴磨墨寫大字（五成神來之筆，五成滿手墨） | 拚一把用冰碴磨墨寫大字（五成神來之筆，五成滿手墨） |
| academy-growth-rules.json | 賭一把表演溜冰絕活（六成全場喝采，四成摔進冰窟） | 拚一把表演溜冰絕活（六成全場喝采，四成摔進冰窟） |
| academy-growth-rules.json | 同學約你擲骰子，賭一頓宵夜 | 同學約你比投壺，看誰先吃到宵夜 |
| academy-growth-rules.json | 跟他賭！（五成吃到撐，五成請到破產） | 跟他比！（五成吃到撐，五成請到破產） |
| academy-growth-rules.json | 同學的蟋蟀要出戰，拉你押注 | 同學的蟋蟀要出戰，拉你助陣 |
| academy-growth-rules.json | 押牠贏！（四成翻倍，六成認賠） | 挺牠到底！（四成翻倍，六成認賠） |
| academy-growth-rules.json | 當公正裁判，一毛不押 | 當公正裁判，兩邊不幫 |
| ACADAFFIX／CHALLAFFIX 各描述 | 賭一把大成功機率 ±20%… | 冒險大成功機率 ±20%…（其餘不變） |
| ACADAFFIX gambler_luck.name | 賭神附身 | 鴻運當頭 |
| academy-achievements.json 名稱 | 賭贏一把 | 放手一搏 |
| academy-achievements.json 說明 | 賭一把居然大成功，那一刻你覺得自己是天命之子。 | 冒險一試居然大成功，那一刻你覺得自己是天命之子。 |
| academy-achievements.json 名稱 | 賭神附體 | 福星高照 |
| academy-achievements.json 說明 | 賭一把大成功四次，隔壁的賭徒都想拜你為師。 | 冒險大成功四次，隔壁的同窗都想拜你為師。 |
| academy-run-recap.json trait.gambleAllWon | 每次都賭一把，每次都贏，這運氣不去買彩券真是可惜了。 | 每次都放手一試，每次都成，這運氣真是沒話說。 |

另：按鈕「下重注」已列；narration.lose.3 原有「籌碼」。其他語系需另外對照。
