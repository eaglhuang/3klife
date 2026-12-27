# 第一、二年草稿文案 與 現有翻譯鍵對照

- 草稿：`docs/i18n-reports/first-second-year-copy-1228.json`
- 鍵的來源：`assets/resources/i18n/zh-TW.json`，未併入者取 `origin/cloud/stack-1228-b` 的 `i18n-requests/`。
- 只有「用途相同」才填鍵；文意常有差異，「對上」不代表草稿文字等於鍵文。接上前請先決定用草稿還是現有鍵文。
- 排除 `y1.冬-2`、`y2.二夏-2`（暫不進遊戲）。
- 共 27 列 108 格：對上 31 格，對不上 77 格。

| 列 id | 欄 | 草稿 zh-TW | 對應鍵 | 鍵目前 zhTW | 備註 |
|---|---|---|---|---|---|
| y1.春-1 | guide | 去餅攤吃口熱餅，再回小院歇會兒。 | 對不上 | — | life.pancake.* 只有旁白、面板鈕與提示，沒有引導句 |
| y1.春-1 | button | 吃熱餅／回小院 | `life.pancake.eat`<br>`life.pancake.home` | 吃胡麻餅<br>回小院歇歇 | 草稿是兩顆鈕合寫，各對一個鍵 |
| y1.春-1 | hint | 肚子餓了，先補滿力氣吧。 | 對不上 | — |  |
| y1.春-1 | result | 吃飽力氣全滿，多認識一位老鄰居。 | 對不上 | — | life.pancake.after／rested 是吃完、歇完的敘述，沒有「認識老鄰居」 |
| y1.春-2 | guide | 去行會接份小差事，賺第一筆錢。 | 對不上 | — | 相近：year1.first.learn.errand（行會或店裡二擇一的目標句，非本步專用） |
| y1.春-2 | button | 去行會接差事 | 對不上 | — |  |
| y1.春-2 | hint | 挑一件順手的事做就行。 | 對不上 | — |  |
| y1.春-2 | result | 領到第一筆工錢，荷包不空了。 | 對不上 | — |  |
| y1.春-3 | guide | 逛逛大街與茶館，認識六位年輕夥伴。 | `year1.first.meet.action` | 上大街走走，認識六位少年 | 目標卡引導句；草稿多了「茶館」 |
| y1.春-3 | button | 去打招呼 | 對不上 | — | 相近：life.street.popup.greet（街上人物彈窗動作，不是前往鈕） |
| y1.春-3 | hint | 街坊裡有六個很特別的少年。 | 對不上 | — |  |
| y1.春-3 | result | 六位夥伴全數相識，往後好相處。 | `year1.first.meet.toast` | 六位少年都認識了 | 完成提示 |
| y1.春-4 | guide | 這季都安頓好了，準備迎接夏天吧。 | 對不上 | — |  |
| y1.春-4 | button | 進入夏天 | 對不上 | — | 相近：lobby.season.hud.advance（通用推進鈕，非「進入夏天」） |
| y1.春-4 | hint | 換季後會出現新的活動與天氣。 | 對不上 | — |  |
| y1.春-4 | result | 成了街坊熟面孔，多得一點安家費。 | `year1.moment.spring.body` | 街坊認得你這張臉了。<br>獲得稱號「街坊熟臉孔」<br>銀兩 +20 | 春末當下卡內文（另有標題 year1.moment.spring.title） |
| y1.夏-1 | guide | 去鐵爐、木作或藥鋪學樣小手藝。 | `year1.first.work.summer` | 夏天練成一次手藝，或接行會雜差 | 夏季目標句；鍵文多了「或接行會雜差」，未列鐵爐／木作／藥鋪 |
| y1.夏-1 | button | 學一樣手藝 | 對不上 | — | year1.first.learn.name 是目標名稱，不是按鈕 |
| y1.夏-1 | hint | 學會手藝後接差事賺得更多。 | 對不上 | — |  |
| y1.夏-1 | result | 新學會一項生活手藝，真踏實。 | `year1.first.learn.toast` | 學到手了！街坊看你的眼神不一樣了。 | 學會手藝的完成提示 |
| y1.夏-2 | guide | 再接一次差事，存點錢和乾糧備用。 | 對不上 | — |  |
| y1.夏-2 | button | 再去接差事 | 對不上 | — |  |
| y1.夏-2 | hint | 備一點乾糧，出門更安心。 | 對不上 | — |  |
| y1.夏-2 | result | 銀兩和乾糧都進袋了。 | 對不上 | — |  |
| y1.夏-3 | guide | 多找最投緣的夥伴聊聊，交情更深。 | `year1.first.friend.action` | 和一位少年混到熟人 | 目標句 |
| y1.夏-3 | button | 找夥伴聊聊 | 對不上 | — |  |
| y1.夏-3 | hint | 送件小物或聊幾句都能變熟。 | 對不上 | — |  |
| y1.夏-3 | result | 和夥伴成了熟人，心裡更有底。 | `year1.first.friend.toast` | 交到熟人了 | 完成提示 |
| y1.秋-1 | guide | 黃巾逼近了，快去軍營排好隊形。 | 對不上 | — |  |
| y1.秋-1 | button | 去軍營整隊 | 對不上 | — |  |
| y1.秋-1 | hint | 街坊送來保底軍糧四十，夠撐此戰。 | `battle.log.neighbor_food` | 街坊把存糧搬來了 | 街坊送糧提示；鍵只在本場真的補糧時出現，且不寫「四十」 |
| y1.秋-1 | result | 隊伍整頓完成，士氣滿滿。 | 對不上 | — |  |
| y1.秋-2 | guide | 守住這座城，放心迎戰吧！ | `year1.first.defend.sortie` | 黃巾來了，回大廳按「出征」打城外一仗 | 本戰目標句（取代 year1.first.defend.action）；語氣與草稿不同 |
| y1.秋-2 | button | 開始守城 | 對不上 | — |  |
| y1.秋-2 | hint | 夥伴都在身旁，穩穩打就對了。 | 對不上 | — |  |
| y1.秋-2 | result | 擊退黃巾，全城都記住了你的名字。 | `year1.moment.turban.body` | 街坊們圍上來道謝。<br>獲得稱號「護城鄰里」<br>名聲 +20　銀兩 +25 | 守城後當下卡；短提示另有 year1.first.defend.toast |
| y1.秋-2-擋 | guide | 還沒守住城門，先迎戰黃巾吧。 | `story.first_year.autumn_gate.fast_forward` | 城郊黃巾還沒打贏，打贏才能進入冬天 | 快轉停下原因 |
| y1.秋-2-擋 | button | 回去迎戰 | `story.first_year.season_gate.go` | 前往 | 被擋時直接開打鈕 |
| y1.秋-2-擋 | hint | 打贏黃巾，才能平安進冬天。 | `story.first_year.autumn_gate.body` | 打贏城郊這一仗，才能進入冬天。輸了不扣任何東西，可以馬上再打。 | 被擋說明（標題另有 story.first_year.autumn_gate.title） |
| y1.秋-2-擋 | result | 整好軍糧與夥伴，隨時再上。 | 對不上 | — |  |
| y1.秋-2-敗 | guide | 差一點就贏了，歇口氣再試一次！ | 對不上 | — | 相近：battle.log.season_gate_free_retry（敗北明細，講不扣東西，不是鼓勵句） |
| y1.秋-2-敗 | button | 再戰一次 | 對不上 | — |  |
| y1.秋-2-敗 | hint | 軍糧保底四十，重整隊形一定行。 | 對不上 | — |  |
| y1.秋-2-敗 | result | 調整一下站位，這回準守得住。 | 對不上 | — |  |
| y1.秋-3 | guide | 有個揹大信袋的小信差跑來找你。 | 對不上 | — | story.first_year.ami_ten.arrive 是阿米出場台詞留位（劇情文字待寫），要不要用由劇本決定 |
| y1.秋-3 | button | 迎上前看看 | 對不上 | — |  |
| y1.秋-3 | hint | 對方喘得滿臉紅，卻笑得很開心。 | 對不上 | — |  |
| y1.秋-3 | result | 認識驛站小信差，拿到十封名帖。 | 對不上 | — | 相近：year1.first.letters.toast「名帖收下了」，但該目標是看名帖後才完成 |
| y1.秋-4 | guide | 把這十封名帖拆開，看看誰來投奔。 | `year1.first.letters.action` | 打完黃巾，看看阿米的名帖 | 目標句；演出內另有 ui.ami_bag.hint_first |
| y1.秋-4 | button | 拆開十封名帖 | `ui.ami_bag.all` | 全部打開 | 信袋「全部打開」鈕；若草稿鈕是進入信袋前的入口則不適用 |
| y1.秋-4 | hint | 每封信都藏著一位成年好手。 | 對不上 | — |  |
| y1.秋-4 | result | 新夥伴陸續進城報到，陣容壯大了。 | `ui.ami_bag.joined` | 十位都進了名冊 | 十張總覽副標 |
| y1.冬-1 | guide | 一年要結束了，看看今年的收成吧。 | `year1.first.year_end.action` | 過完冬天，看這一年的結算 | 目標句 |
| y1.冬-1 | button | 查看今年收成 | 對不上 | — |  |
| y1.冬-1 | hint | 點開就能看見銀兩與手藝進展。 | 對不上 | — |  |
| y1.冬-1 | result | 領到歲末謝禮與新年紅封。 | `year1.moment.year_end.body` | 這一年辛苦了。<br>歲末銀 +20<br>紅封 +50 | 歲末當下卡（歲末銀、紅封） |
| y1.冬-3 | guide | 城門有黃巾殘部夜襲，快帶趙雲擋住！ | `story.first_year.winter_raid.plate` | 今年最後一夜：黃巾殘部來襲，按出征迎戰；打贏才能進第二年 | 大廳季節牌指引；鍵文未提趙雲 |
| y1.冬-3 | button | 立刻迎戰 | `story.first_year.season_gate.go` | 前往 | 秋、冬共用開打鈕 |
| y1.冬-3 | hint | 只是小隊殘匪，快去守住百姓。 | 對不上 | — | 相近：story.first_year.winter_raid.due.body（講跨年條件，不是「小隊殘匪」） |
| y1.冬-3 | result | 平安守住除夕夜，大夥都鬆口氣。 | `year1.first.raid.toast` | 打退了 | 完成提示 |
| y1.冬-4 | guide | 受傷的漢子把七歲孩子和紅頭巾託給你。 | `story.first_year.zumao.narration` | 祖茂把一個七歲的孩子託付給你，留下紅頭巾，引開追兵，從此下落不明。 | 打贏夜襲後旁白（暫定），同時涵蓋 hint 的內容 |
| y1.冬-4 | button | 答應收留孩子 | 對不上 | — |  |
| y1.冬-4 | hint | 他轉身引開追兵，不見蹤影了。 | 對不上 | — | 內容已併在 story.first_year.zumao.narration，沒有獨立鍵 |
| y1.冬-4 | result | 孩子住進家裡，收下那條紅頭巾。 | 對不上 | — |  |
| y1.二春-1 | guide | 學府開門了，選一位夥伴陪他成長。 | `year1.first.enroll.action` | 選一位少年送進學府 | 入學目標句 |
| y1.二春-1 | button | 選一位入學 | 對不上 | — | 相近：ui.academy.flow.enroll.confirm（確認入學鈕）；year1.first.enroll.name 是目標名稱 |
| y1.二春-1 | hint | 其他少年都會一起當你的同窗。 | 對不上 | — |  |
| y1.二春-1 | result | 正式踏進學府，新的一年開始了。 | `year1.first.enroll.toast` | 入學了 | 完成提示 |
| y1.二春-2 | guide | 挑一堂課，開始學府第一回合修業。 | `ui.academy.mobile.pick_hint` | 點選一堂課，再按一次開始上課 | 手機版選課畫面操作說明（AcademyMobileLayout 使用） |
| y1.二春-2 | button | 開始上課 | `ui.academy.mobile.start` | 開始 | 學府手機版「開始」鍵；我沒在程式裡找到它的使用處，接之前請先確認 |
| y1.二春-2 | hint | 看到亮光課程可以多多把握。 | 對不上 | — |  |
| y1.二春-2 | result | 夥伴成長了一點，學府生活真有趣。 | 對不上 | — |  |
| y2.二春-1 | guide | 學府開門了，選一位夥伴陪他成長。 | `year1.first.enroll.action` | 選一位少年送進學府 | 入學目標句；此鍵限第一年新流程存檔 |
| y2.二春-1 | button | 選一位入學 | 對不上 | — | 相近：ui.academy.flow.enroll.confirm（確認入學鈕）；year1.first.enroll.name 是目標名稱 |
| y2.二春-1 | hint | 其他少年都會一起當你的同窗。 | 對不上 | — |  |
| y2.二春-1 | result | 正式踏進學府，新的一年開始了。 | `year1.first.enroll.toast` | 入學了 | 完成提示 |
| y2.二春-2 | guide | 挑一堂課，開始學府第一輪修業。 | `ui.academy.mobile.pick_hint` | 點選一堂課，再按一次開始上課 | 手機版選課畫面操作說明（AcademyMobileLayout 使用） |
| y2.二春-2 | button | 開始上課 | `ui.academy.mobile.start` | 開始 | 學府手機版「開始」鍵；我沒在程式裡找到它的使用處，接之前請先確認 |
| y2.二春-2 | hint | 看到亮光課程可以多多把握。 | 對不上 | — |  |
| y2.二春-2 | result | 夥伴成長了一點，學府生活真有趣。 | 對不上 | — |  |
| y2.二春-3 | guide | 阿米送來老城陳伯的信，快打開看看。 | 對不上 | — |  |
| y2.二春-3 | button | 讀信並回信 | 對不上 | — |  |
| y2.二春-3 | hint | 順手回半句話，報個平安吧。 | 對不上 | — |  |
| y2.二春-3 | result | 陳伯與阿米好開心，精神也恢復了。 | 對不上 | — |  |
| y2.二夏-1 | guide | 繼續在學府上課，和同窗切磋一回。 | 對不上 | — |  |
| y2.二夏-1 | button | 參加切磋 | 對不上 | — |  |
| y2.二夏-1 | hint | 多跟同窗互動，默契會越來越好。 | 對不上 | — |  |
| y2.二夏-1 | result | 夥伴屬性大增，同窗感情更深了。 | 對不上 | — |  |
| y2.二秋-1 | guide | 邊境來了一群精銳匪軍，先整頓隊伍。 | 對不上 | — |  |
| y2.二秋-1 | button | 去軍營整隊 | 對不上 | — |  |
| y2.二秋-1 | hint | 試著把去年來投的夥伴編進來吧。 | 對不上 | — |  |
| y2.二秋-1 | result | 陣容更強大了，準備迎戰強敵。 | 對不上 | — |  |
| y2.二秋-2 | guide | 這回對手比較強，穩住陣腳迎戰吧！ | 對不上 | — |  |
| y2.二秋-2 | button | 開始迎戰 | 對不上 | — | 相近：ui.start_battle（通用開戰鈕），不是本步專用 |
| y2.二秋-2 | hint | 小心對方的弓手與側翼包抄。 | 對不上 | — |  |
| y2.二秋-2 | result | 成功擊退匪軍，名聲更響亮了。 | 對不上 | — |  |
| y2.二秋-3 | guide | 打完仗，寫封平安信讓阿米帶回老城。 | 對不上 | — |  |
| y2.二秋-3 | button | 寫平安信 | 對不上 | — |  |
| y2.二秋-3 | hint | 街坊們一直很掛念你們的安危。 | 對不上 | — |  |
| y2.二秋-3 | result | 全城人都鬆了口氣，多備好乾糧。 | 對不上 | — |  |
| y2.二冬-1 | guide | 第二年將盡，看看今年的學府成果吧。 | 對不上 | — |  |
| y2.二冬-1 | button | 查看今年成果 | 對不上 | — |  |
| y2.二冬-1 | hint | 點開就能看見評級、勝戰與銀兩。 | 對不上 | — |  |
| y2.二冬-1 | result | 領到學府階段獎勵與歲末銀兩。 | 對不上 | — |  |
| y2.二冬-2 | guide | 除夕陪八歲孩子和同窗寫下新年木牘。 | 對不上 | — |  |
| y2.二冬-2 | button | 寫新年心願 | 對不上 | — |  |
| y2.二冬-2 | hint | 選一個你最在乎的新年願望吧。 | 對不上 | — |  |
| y2.二冬-2 | result | 大家更親近了，準備迎接第三年。 | 對不上 | — |  |
