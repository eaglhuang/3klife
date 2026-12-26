# 複核 Antigravity 24089be1be（大事紀前 15、週劇 12、小互動首批 20）

指令：`python3 docs/reports/cloud-B-antigravity-check/check.py 24089be1be`（已改成吃 `place`／`slot`／`text`／`casting`；小互動是 `placeType`、沒有時段）。
整包機器結果：必改 2（下表 hm_14、hm_24）／建議 72。上次必改 56 項都改過了。其餘下表是人工判斷。
範圍外的提醒：大事紀整包前情只有 48／60 種、後續 104／120 種，重複都在第 16 筆以後；`choice` 60 筆全是「選項一／選項二」（舊版就如此）。
檔案在 `docs/遊戲規格文件/系統規格書/data/life-core/`。

## 必改

| 檔案 | 條目 | 問題 → 改法 |
|---|---|---|
| life-hero-milestones-60.json | hm_06 後續二 | 「沙漏」非三國 → 「更漏」 |
| life-hero-milestones-60.json | hm_09 事件敘述 | 「半年後反而成了好口碑」，後續卻是「隔天」才拆第一捆 → 刪「半年後」，改成剛接下的畫面 |
| life-hero-milestones-60.json | hm_14 後續二 | 寫「傍晚」去藥鋪，藥鋪只開上午、午（時段 2、3）→ 改 `mkt_clinic` |
| life-hero-milestones-60.json | hm_24 後續一 | 寫「傍晚」在學府門口，學府只開 2、4 → 改「午後」 |
| life-hero-milestones-60.json | hm_24 前情 | 「削好筆尖」不是毛筆的做法 → 「理順筆毫」 |
| life-hero-milestones-60.json | hm_15 事件敘述、後續一 | 「紅紙金蘭譜」是後世習俗 → 兩處改「盟書」 |
| life-weekly-dramas-12.json | wd_06 ignored | 第 3 天兩人已當面撞上，結局卻寫「認出了背影」→ 改「兩人一愣，A 塞了短簡就走，之後誰也不提」 |
| life-mini-duo-100.json | du_013 | 「揮手搶先排隊」動作不通、「超值」是現代語 → 例如「招手讓位」「覺得很划算」 |

## 建議

| 檔案 | 條目 | 內容 |
|---|---|---|
| milestones | hm_01 | 「印冊／新印冊」費解，可用「官冊」 |
| milestones | hm_03 | 「實績」→「功勞」 |
| milestones | hm_04 前情 | 「嘆了口氣說真整齊」像轉述台詞、語氣也怪 |
| milestones | hm_12 前情 | 「比完切磋」套到文官不合，需選角或改寫 |
| milestones | hm_50 前情 | 寫的是歸途，不是出發前的徵兆 |
| milestones | 多筆 | 超過 24 字：hm_07、09、13、15、23（routineChange）、24、49、50、59 |
| weekly | wd_02 | 「銀錢」改「錢」；B 剛買羽扇和「錢拿去贖物」的關係沒交代 |
| weekly | wd_07 | 紅繩是同一家傘鋪的贈品，揭曉偏弱 |
| weekly | wd_09 ignored | 「偶然路過動腦」偏現代 |
| weekly | wd_11 標題 | 「段子」→「壯士故事」 |
| weekly | wd_12 helped | 「長長久久」像戀愛語，改「常相往來」 |
| weekly | wd_03、05、07、11、12 | 有幾天的時段該店只開一半（腳本清單） |
| duo | du_007、010、018 | 「草紙」容易想成衛生紙；「菊茶」偏後世；「接班」偏現代 |
| duo | 整批 | 只有 `outcome` 一種結果，沒有不幫的版本；沒有時段與 `casting` 欄位（未成年／夫妻限制只能靠 `rel`） |

週劇：除 wd_06 外 11 條可用，上次 9 條必改都已處理。腳本不查內容通不通順、兩結局是否其實一樣。
