# 未滿 18 看得到的喝酒／戀愛／嫁娶台詞（只列不改）

**先講範圍**：遊戲裡的未成年只有少年版趙雲、關羽、諸葛亮（15 歲起）和玩家的小孩；但大廳與街上的句子，誰在操作都看得到，所以成年武將的句子也列。三位少年本人的句子見 `youth-lines-scan.md`，這裡不重抄。

**做法**：關鍵字撈繁中約 9.3 萬筆字串（含重複與非台詞），命中 2577 筆。戀愛／嫁娶與大廳、街上通用句我逐句看過挑掉誤抓；武將個人台詞庫裡的喝酒句太多，只給數量。**不是整個語料逐句讀完**，關鍵字沒涵蓋的暗示句會漏。簡中、英、日沒掃。沒開遊戲。

## 一、最該處理

1. **街上拖少年進酒館沒擋年齡**（grabdrop，見少年清單）。
2. **街頭通用句沒分年齡**：鬥嘴「比就比，誰怕誰，輸了你請酒。」、市集 Q 版小人「茶水淡出鳥了，我要喝酒！」。
3. **接線前要補（玩家現在看不到）**：街頭拋人事件目前沒有畫面呼叫它。喝酒類沒分年齡：`life-throw-events.json` 的 swo.drink「好酒難得，乾！」、sam.wine「喝一杯？我請。」沒有任何年齡條件，tav.drink「來來來，乾了！」只限個性；被抓年齡下限是 15，落點對象不查年齡。戀愛類只有部分事件有 20 歲門檻（wat.rescue、nat.peach、mns.banquet、mtc.married 沒有事件級年齡條件）。
4. **小孩的日常行程有喝酒場景**：rt_child_02.noon「由大人帶進酒樓角落用午膳」（沒喝，列給製作人看）。

## 二、戀愛、曖昧（大廳與街上，成年武將說的）

親近語氣的「我剛還在想你」「這份情意」類另有約 30 句，讀起來是朋友或君臣之情，沒列；要從嚴請製作人說。

- 「哈哈！美酒美人都給本太師備上，天下就交給你了！」（general-gacha-lines dong-zhuo）
- 「胡笳十八拍，一拍一相思。主公願聽嗎？」（general-gacha-lines cai-yan）
- 「主公，跟你說個祕密，我最近想事情都先想你會不會笑。」（hall-map/hall-chat-lines generals.dong-zhao.3.text）
- 「夫君……啊不，是主公，每回見到您，我都特別安心。」（affinity-lines/greet xu-yun-qi.close.0）
- 「主公，我想你陪我去草原騎一圈，就我們兩個。」（affinity-lines/request nan-xiongnu-gongzhu.close.0）
- 「主公，我想你陪我一起去看看夕陽，好不好嘛？」（affinity-lines/request xianbei-gongzhu.close.0）
- 「又是這種時候才來找我，不過我就是喜歡你這樣。」（affinity-lines/greet ma-dai.close.1）
- 「你又來了？不過我倒是挺喜歡你這種不請自來的性子。」（affinity-lines/greet zhang-yi.friend.2）
- 「順便約會」（life.throw.spo.date.name）
- 「有人說要娶…我的茶。」（life.work.mkt_teahouse.great.2）

## 三、嫁娶、婚事（大廳閒聊、招募、登場、問候）

多是人物背景，不是追求。王異、夏侯氏等的「夫君」句另外散在節令、生活技能（約 40 句），同屬這類。

- 「當年被關興打服，結果打著打著就成親，這劇情誰猜得到？」（hall-map/hall-chat-lines generals.bao-san-niang.1.text）
- 「主公別亂碰那機關，它脾氣比我家夫君還倔，會咬人。」（hall-map/hall-chat-lines generals.huang-yue-ying.2.text）
- 「我爹當年窮到娶不起妻，我現在可是娶得起滿地兵馬了。」（hall-map/hall-chat-lines generals.ma-teng.1.text）
- 「我家夫君的九條妙計，我可是參與了八條半。」（hall-map/hall-chat-lines generals.wang-yi.1.text）
- 「我姓夏侯，嫁的是張飛，兩家吵架我先勸誰？」（hall-map/hall-chat-lines generals.xiahou-shi.0.text）
- 「娶了吳主的長女，我進門都先敲三下，怕吵到岳父大人。」（hall-map/hall-chat-lines generals.quan-cong.1.text）
- 「夫君的事我管，主公的事……我也能管。」（general-gacha-lines zhang-chun-hua）
- 「嫁進皇家，是榮耀，也是一道考題。」（general-gacha-lines quan-hui-jie）
- 「我的嫁妝，是一匹馬和一把刀。」（general-gacha-lines wang-tao）
- 「主公好，我是王桃，聘禮收下了，往後請多指教。」（affinity-lines/greet wang-tao.stranger.0）
- 「夫君不在，家裡有件事想請你幫忙。」（affinity-lines/request wang-yi.acquaint.0）
- 「妾身王異，夫君在外打仗，家裡的大小事就交給我。」（recruit-lines/recruit_intro wang-yi.0）
- 「妾身夏侯氏，嫁給張飛之後，家裡大小事都是我在管。」（recruit-lines/recruit_intro xiahou-shi.0）
- 「妾身徐氏，吳郡出身，夫君是孫翊。」（recruit-lines/recruit_intro xu-shi.0）
- 「這點本事還不夠看，待夫君凱旋，妾身再替他把場面撐穩。」（recruit-lines/star_up wang-yi.1）
- 「這位朋友，天氣不錯啊，聊聊天，不談婚事，不談親戚。」（grabdrop/zhao-fan talk_neutral.0）
- 「好酒是好酒，可別灌我，我一醉就愛替人作媒。」（grabdrop/zhao-fan item_wine.2）
- 「看見喜歡的就買下，我出嫁帶的東西可不少，不差這點。」（grabdrop/sun-shang-xiang place_like.grocery.1）
- 「新年到了，我娘又要唸我該娶妻了，唉，這話聽了十年。」（dialogue/season/new_year chen-wu.0）

## 四、嫁娶（街上事件與介面字）

- 抓丟事件：媒人牽線「好有緣！」、媒人館「喲，來登記姻緣的？」、求姻緣籤「良緣近在眼前。」（這幾個有 20 歲門檻；拋人功能還沒接線）
- 婚宴「恭喜恭喜，祝你白頭偕老！」「敬酒」、茶館打工「隔壁桌正在談退婚。」
- 提親、喜酒、和誰成親了：系統字，成親本身限成年。

## 五、列傳吐槽（武將詳情頁，ui.general.quip）

史事簡介口吻；少年翻武將頁看得到。

- peng-yang：「喝了酒對馬超發幾句牢騷，結果被傳開，私下群組果然不是保險箱。」
- lu-kang：「跟對手羊祜互送酒藥還互相信任，把敵人當筆友，大概是最友好的前線關係。」
- zhao-fan：「提議把寡嫂嫁給趙雲拉關係，被一句話拒絕，示範了職場別亂牽線。」
- hua-tuo：「發明麻沸散還教人打五禽戲，是古代麻醉科權威加健身教練，一人身兼多職。」
- mi-zhu：「家裡有錢到願意資助劉備，還把妹妹嫁過去，名副其實的金主兼大舅子。」
- jian-yong：「主公下禁酒令，他假裝要綁路人，笑著點破荒謬，讓禁令不攻自破。」
- wang-yi：「妾身在家把場面鎮得穩穩的，夫君在外奔波，冀城危急時本妾就是最強後勤呢。」
- yu-fan：「研究易學還敢嗆老闆，連孫權酒後也要被他一嘴頂回去，真性情。」
- hu-zun：「東興之戰居然在浮橋上開酒席，輕敵到把戰場當成尾牙現場。」
- sun-shang-xiang：「人家出嫁也要帶一整隊侍衛，連劉備住進來都像去別人地盤報到，本姑娘就是這種氣場！」
- xiahou-shi：「妾身是夏侯家的女兒嫁給張飛，一個人把兩家縫成一家，連暴躁老公也被我治得服服貼貼！」
- xiahou-ling-nv：「妾身守著節義不肯改嫁，連家法與時勢都動搖不了我的意志，這份固執可是原則級別呢。」
- bao-san-niang：「本姑娘本來是山寨女大王，被關興打到服氣就順便結婚，以武會友到談戀愛一條龍呢！」
- xu-shi：「妾身假裝順從暗中聯絡邊鴻，在宴席上替夫君討回公道，這招以退為進連孫權都送來大禮呢！」
- tang-ji：「董卓說要納我，我只回了一句：先把我夫君的酒杯還來。」
- quan-hui-jie：「姑母說這門親事是為了我好，現在我不敢問她是哪一種「好」。」
- xu-yun-qi：「外貌我從不在意，德行才是門面；你說對不對，夫君？」
- wang-tao：「聘禮收下了，但我先說好：打架的時候我站前面。」
- yu-shi-goguryeo：「有人說我嫁了兩個國王，我只是在國王換班的時候還站在原地。」

## 六、喝酒：大廳與街上通用句（全列）

story.drink／drunk 類劇情上次已限成人；其餘沒逐條確認觸發條件。店名、職稱、狀態字沒列。

- 「哈哈，莫非想與我煮酒？」（life-city-qheads）
- 「軍令禁酒，別害我犯戒啊！」（life-city-qheads）
- 「茶水淡出鳥了，我要喝酒！」（life-city-qheads）
- 「兵器我就不碰了，我的手只拿得動酒杯和毛筆，主公見諒啊。」（hall-chat-lines）
- 「別急著批公文，先陪我看看這壺新酒，醉了再談天下大事也不遲。」（hall-chat-lines）
- 「聽說我勸過禁酒令？我只說路上有人要抱人，大家就懂了。」（hall-chat-lines）
- 「聽說我愛在酒桌上放話，嘿，那是醞釀靈感，懂不懂啊？」（hall-chat-lines）
- 「當年那場宴席，我只是笑著敬了幾杯酒，然後全場就安靜了。」（hall-chat-lines）
- 「關某在此，主公且溫一杯酒，待某去去就回。」（general-gacha-lines）
- 「主公，酒先溫上，十勝十敗的道理我邊喝邊說。」（general-gacha-lines）
- 「哈哈！美酒美人都給本太師備上，天下就交給你了！」（general-gacha-lines）
- 「飲酒有度，議政有方，主公請放心。」（general-gacha-lines）
- 「下棋、喝酒、批公文，三樣一起來也不亂。」（general-gacha-lines）
- 「嘻嘻，主公，這杯酒你可要看好了。」（general-gacha-lines）
- 「{self}{general}，生性愛熱鬧，若有酒有戲，{honor}只管吩咐便是！」（fun.fun04.fb.playful.1.intro）
- 「孩子滿月，府中擺了幾桌小酒，賓客陸續上門道賀。」（fun.fun02.open）
- 「滿月酒賀禮」（fun.fun02.source）
- 「恭喜恭喜！燕人張翼德帶酒來了，今日不醉不歸！」（fun.fun02.zhang_fei.toast）
- 「他把酒罈放下的聲音太大，搖籃都震了一下，寶寶居然還在睡，這孩子很有膽識。」（fun.fun02.zhang_fei.os）
- 「酒一壇」（fun.fun02.zhang_fei.gift）
- 「哎呀，這等喜事怎能少了{self}？備了好酒好菜，今日要熱鬧一番！」（fun.fun02.fb.playful.1.toast）
- 「{self}來討杯滿月酒喝，順便給{son}送個小玩意兒，莫嫌棄！」（fun.fun02.fb.playful.2.toast）
- 「戰事已畢，{self}肚中空空，不知府上可有酒肉？」（fun.victory.win_playful.text）
- 「二哥，這罈酒還有嗎？」（life.street.dlg.zf_gy.0）
- 「那我再問一次，這罈酒還有嗎？」（life.street.dlg.zf_gy.2）
- 「酒樓剛開罈，整條街都醉了。」（life.street.dlg.g2.1）
- 「回敬義兄一壺好酒（小名好運機率微升）」（fun.prenatal.PF_04.B）
- 「義兄大笑：「這酒我替侄子先喝一半！」」（fun.prenatal.PF_04.B.result）
- 「酒香飄出去，客人準會循味而來。」（life.skill_line.cooking_brew.2）
- 「來碗酒，今天的事先放下。」（life.scene_line.mkt_tavern.1）
- 「酒香飄出來，聞著就想坐下。」（life.scene_line.mkt_tavern.2）
- 「好酒配好友，今天不醉不歸。」（life.street.act.mkt_tavern.r2）
- 「好酒難得，乾！」（life.throw.swo.drink.l1）
- 「酒樓茶館客棧」（life.throw.zone.tav）
- 「敬酒」（life.wedding_guest.toast）
- 「今天不醉不歸，酒錢記我帳上。」（life.story.drink_tavern.actor.0）
- 「比就比，誰怕誰，輸了你請酒。」（life.story.banter_rival.target.1）
- 「酒是好東西，就是腦袋不太聽使喚。」（life.story.drunk_after_drink.actor.1）
- 「你說什麼？我沒醉，是桌子在晃！」（life.story.brawl_after_drunk.actor.0）
- 「誰敢說我醉了，我先跟他比劃比劃。」（life.story.brawl_after_drunk.actor.1）
- 「醉成這樣，先坐下喝碗醒酒湯。」（life.story.brawl_after_drunk.target.1）
- 「乾杯！」（life.figure.bubble.mkt_tavern）
- 「你是我的好兄弟，這口酒我分你一半。」（life.why.relation_friend.0）
- 「今天提不起勁，連酒都懶得倒。」（life.why.mood_low.0）
- 「酒是好東西，就是喝完腦袋不太好使。」（life.why.story_drunk.1）
- 「全場的酒，都賣光了！」（life.work.mkt_tavern.great.1）
- 「端了一天酒，沒偷喝。」（life.work.mkt_tavern.ok.2）
- 「試酒試著…就見底了。」（life.work.mkt_tavern.flop.1）
- 「把醋當酒，他還說好喝。」（life.work.mkt_tavern.flop.2）
- 「他們醉了都說是知己。」（life.work.quirk.diao_chan_tavern）
- 「微笑端茶送菜宛如仙境，酒客們乖乖排隊不吵不鬧，小費堆成小山。」（life.work.story.mkt_tavern.great.2）
- 「兩句話化解醉漢爭執還順手多賣出三壇陳釀，掌櫃當場封他「金牌掌堂」。」（life.work.story.mkt_tavern.great.3）
- 「幫忙算清每桌酒錢分毫不差，順便幫掌櫃抓出兩筆算錯的舊帳。」（life.work.story.mkt_tavern.ok.2）
- 「負責在門口扛酒壇進庫房，兩趟就搬完別人一整天的活。」（life.work.story.mkt_tavern.ok.3）
- 「醉漢敢拍桌催菜，他往桌旁一站殺氣外露，把整桌客人嚇得直接結帳落跑。」（life.work.story.mkt_tavern.flop.2）
- 「送菜跑太快急煞車，三盤炒花生整齊飛進隔壁桌酒壺裡。」（life.work.story.mkt_tavern.flop.3）
- 「泡茶行雲流水、順口講了兩段兵法評書，全場茶客聽得如癡如醉加點三輪！」（life.work.story.mkt_teahouse.great.1）
- 「酒癮上來了」（life.why.act.heavy_drink.0）
- 「酒興詩興一起來」（life.why.act.poetry_and_wine.0）
- 「酒桌上消息最靈」（life.why.act.wine_and_intel.0）
- 「想借酒打聽事情」（life.why.act.wine_intel.0）
- 「不想說話，只想喝酒」（life.why.act.drink_alone.1）
- 「帶壺酒去說說話」（life.why.act.visit_grave.1）
- 「兄弟的酒不能不喝」（life.why.act.drink_sworn.1）
- 「心情：喝醉了」（life.work.send.mood.drunk）
- 「煮酒論英雄」（life.riddle.rid_02.o1）
- 「酒肆與熟識同僚輕鬆暢談」（life.routine.rt_fo_19.evening）
- 「冷哼轉頭，低頭喝酒。」（life.duo100.du_095.intro）
- 「結義時對飲此酒，結義進度一次前進兩格。」（life.ultimate.cooking_brew.desc）
- 「喜酒」（life.marriage.wedding）
- 「由大人帶進酒樓角落用午膳」（life.routine.rt_child_02.noon）
- 「與同僚飲酒吃肉」（life.routine.rt_prime_01.evening）
- 「酒意未退仍去巡城牆」（life.routine.rt_prime_01.lateNight）
- 「直奔酒樓點招牌肉菜」（life.routine.rt_prime_02.noon）
- 「改在酒樓大設宴席風光慶祝」（life.routine.rt_prime_03.alt）
- 「酒樓慢用軟爛湯麵」（life.routine.rt_elder_02.noon）
- 「酒肆席間與同業熱絡暢談」（life.routine.rt_core_30.evening）
- 「清酒斟滿，席間一時無聲。」（life.bond.ceremony.sworn5.shot2）
- 「傳世名酒（暫代）」（life.bond.ceremony.tag.wine）
- 「謎底是你藏了半壺好酒！」（LifeDuoLinesZh.ts）

## 七、喝酒：大廳閒聊與招募（全列，173 句）

- gift_thanks｜zhang-fei：「有心了有心了，這份禮我記下了，改天還你一頓酒！」
- gift_thanks｜zhang-fei：「這份心意我記著了，改天請你喝酒！」
- gift_thanks｜bao-san-niang：「這份心意我收到啦，改天我請你喝酒！」
- gift_thanks｜cao-zhang：「哎呀，這東西我收下了！多謝多謝，改天我請你喝酒。」
- gift_thanks｜cheng-pu：「這個好，老夫收下，改天請你喝酒。」
- gift_thanks｜fu-shou：「你這麼一送，我心裡暖烘烘的，跟喝了熱酒一樣。」
- gift_thanks｜gan-ning：「哈哈，你有心了，下次我請你喝酒回禮。」
- gift_thanks｜gan-ning：「主公送的，我一定好好留著，絕不拿去換酒喝。」
- gift_thanks｜gao-gan：「這份禮我收下了，改天請你喝酒。」
- gift_thanks｜gao-lan：「有心了，下次我請你喝酒！」
- gift_thanks｜gongsun-zan：「這份心意我收下了，等有機會我請你喝酒。」
- gift_thanks｜guan-yu：「哈，禮輕情義重，謝啦，改日我請你喝酒。」
- gift_thanks｜hu-zun：「謝啦，等會兒我請你喝酒，當作回禮。」
- gift_thanks｜huang-zhong：「謝啦主公，改天老夫請你喝酒，一定要賞光。」
- gift_thanks｜jian-yong：「嘿，收到你的心意，我比喝了酒還要暢快呢。」
- gift_thanks｜ke-bi-neng：「嘿，有心了，下次換我請你喝酒。」
- gift_thanks｜ma-teng：「多謝多謝，今天這份禮，比喝酒還暖心。」
- gift_thanks｜pan-zhang：「哎喲，這個我收下了！下次換我請你喝酒。」
- gift_thanks｜peng-yang：「這份禮我收下，改天我請你喝酒。」
- gift_thanks｜sha-mo-ke：「哈哈，這禮物比酒還讓人舒坦，多謝多謝！」
- gift_thanks｜sun-ce：「這東西我喜歡，改天一定回請你喝酒。」
- gift_thanks｜sun-jian：「嘿，這可比喝酒還讓人高興，謝了！」
- gift_thanks｜wang-ping：「這麼用心，我可不能白收，改天請你喝酒！」
- gift_thanks｜wen-chou：「哈哈，太客氣了，下回換我請你喝酒。」
- gift_thanks｜yan-liang：「好東西！下次有仗打，我請你喝酒。」
- gift_thanks｜zhang-xian：「這份心意我收下了，改天請你喝酒。」
- gift_thanks｜zhu-huan：「這禮我記著，下次換我請你喝酒。」
- gift_thanks｜zhu-rong：「這我喜歡，主公真是有心，改天請你喝酒！」
- gift_thanks｜zhu-rong-furen：「禮物我收下，今晚的好酒算我請你。」
- greet｜zhang-fei：「嘿，剛好缺個人喝酒吹牛，你來得正好！」
- greet｜zhang-fei：「哎呀，你再晚來一步，我就先去喝酒啦！」
- greet｜gan-ning：「喲，是主公！快進來，我這兒剛好有壺好酒。」
- greet｜guo-jia：「來得巧，我這壺酒才剛溫好，一起嚐嚐吧。」
- greet｜huang-gai：「嘿，主公，老夫的酒還留著半壺等你。」
- greet｜jian-yong：「主公早，我剛才還在街口數人，一個酒鬼都沒數到。」
- greet｜jian-yong：「主公好啊，我今天可沒偷偷喝酒，不信你聞聞看。」
- greet｜jian-yong：「來來來，主公請坐，茶是現成的，酒就別問了。」
- greet｜ke-bi-neng：「來啊，坐下喝口馬奶酒，慢慢談。」
- greet｜lu-su：「好久沒見了，我這兒的米酒都放香了。」
- greet｜ma-teng：「哈，來得巧，我這兒剛好備了壺好酒。」
- greet｜pan-zhang：「主公來得巧，我剛燙好一壺酒，要不要嚐一口？」
- greet｜pan-zhang：「主公別客氣，屋裡坐，我這兒雖簡陋，酒管夠。」
- greet｜peng-yang：「主公安好，我可沒喝酒，真的沒有，不信你聞。」
- greet｜sun-ce：「來啦？站著幹嘛，過來坐，我請你喝酒。」
- greet｜sun-jian：「哎呀，是主公啊！快過來，這邊有好酒。」
- greet｜xiahou-dun：「喲，主公親自來了，我這就把酒溫上。」
- greet｜meng-huo：「來來來，進來坐，我請你喝酒，順便被你抓一次。」
- happy｜zhang-fei：「哈哈，酒香加好天氣，這日子誰不愛！」
- happy｜bao-san-niang：「這種日子最好，有酒有肉還有人陪我過招。」
- happy｜cao-cao：「今日諸事順遂，連酒都覺得特別香。」
- happy｜cao-zhang：「這陣子打勝仗，酒都比平常好喝，痛快！」
- happy｜cao-zhang：「心裡頭暖烘烘的，像剛灌了一壺好酒似的。」
- happy｜cao-zhi：「酒也香，風也軟，再來一首我可以寫到天亮。」
- happy｜chen-wu：「聽說有酒喝，這下我的腳步都輕快啦。」
- happy｜chen-zhi：「今晚月色好，備壺小酒，跟朋友聊聊天。」
- happy｜cheng-pu：「今天天氣好，酒也香，老夫的心情自然好。」
- happy｜deng-zhi：「哈哈，這差事辦得漂亮，晚上得加碗好酒。」
- happy｜dian-wei：「有酒有肉有兄弟，這還有什麼好嫌的？」
- happy｜ding-feng：「這日子過得舒坦，有仗打、有酒喝，夫復何求。」
- happy｜dong-zhuo：「哈哈哈！今天心情不錯，酒管夠，大家都來喝！」
- happy｜dong-zhuo：「哈哈哈，今天這酒喝得痛快，本將都想唱兩句了！」
- happy｜gan-ning：「有酒有肉，又有好兄弟，夫復何求！」
- happy｜gan-ning：「今天運氣真好，抽到的酒籤全是上上籤，痛快！」
- happy｜gao-gan：「有這樣的日子，喝口酒就夠了。」
- happy｜guan-yu：「有酒有友，夫復何求，哈哈哈！」
- happy｜guan-yu：「今天這酒香得很，連刀都想喝一口。」
- happy｜guo-jia：「新得了一壺好酒，光是聞著就覺得人生圓滿。」
- happy｜han-sui：「嘿，有點酒，有點肉，日子就該這樣過。」
- happy｜he-qi：「我的排場被主公點頭認可，這心情比喝了好酒還舒坦。」
- happy｜hu-zun：「哈哈，這種日子就該喝點小酒，多好。」
- happy｜huang-gai：「有好事就該慶祝，主公，今晚備酒如何？」
- happy｜jin-huan-san-jie：「好事成雙，說不定晚上還有好酒可以喝。」
- happy｜ke-bi-neng：「今天幾個部落首領都點了頭，這杯酒我要先乾為敬。」
- happy｜li-hui：「酒菜都備好了，今晚想找幾個朋友好好聊聊。」
- happy｜liu-bao：「好日子就該這樣過，來杯酒，痛快！」
- happy｜liu-bao：「有酒有肉有人聊，這就是我要的好日子。」
- happy｜liu-chen：「這酒香得很，主公也來嚐一口吧！」
- happy｜liu-feng：「天氣好、酒也香，這日子過得還真不賴。」
- happy｜lu-bu：「哈哈，今天酒香飯飽，連矛都覺得輕了三分。」
- happy｜lu-su：「天氣暖暖的，酒香飄飄的，日子真不賴。」
- happy｜ma-yun-lu：「嘿嘿，這麼開心的日子，不來點酒可惜了。」
- happy｜mi-heng：「好酒配好詞，今天真痛快。」
- happy｜mi-heng：「今天這酒夠烈，罵起人來格外有勁！」
- happy｜mi-heng：「嗯，我這鼓聲越練越有韻味，連自己都陶醉了。」
- happy｜mi-zhu：「老友寄來一罈好酒，晚上可以小酌兩杯了。」
- happy｜pan-zhang：「這日子過得順，喝酒都特別香啊。」
- happy｜pan-zhang：「今天天氣好、酒也好，這輩子沒白活啊！」
- happy｜pan-zhang：「哎，我這人容易滿足，有酒有肉就是過年。」
- happy｜peng-yang：「好事成雙，我看今晚該溫壺酒慶祝一下。」
- happy｜qin-mi：「好心情啊，來個小酒，我請你，咱們邊喝邊說。」
- happy｜qin-mi：「嘿，剛剛那個問題被我答得乾淨俐落，自己都想給自己斟杯酒。」
- happy｜sha-mo-ke：「痛快！這種日子就該多喝幾碗酒。」
- happy｜sha-mo-ke：「嘿嘿，酒香肉香，這日子還能再好一點嗎？」
- happy｜sun-ce：「今天天氣好、酒也好，這樣的日子再來十天都不嫌多。」
- happy｜sun-jian：「這種日子才對味，有酒有肉有兄弟。」
- happy｜sun-jun：「哈，剛聽到的消息，簡直比喝了酒還痛快。」
- happy｜sun-jun：「今晚該開壇好酒，慶祝一下我自己。」
- happy｜wei-yan：「心情超好，今晚的酒我請，誰都別跟我搶！」
- happy｜wen-chou：「有酒有肉有朋友，這日子再好不過了。」
- happy｜xi-zhi-cai：「一條小計策成了，這滋味可比喝酒還痛快。」
- happy｜xi-zhi-cai：「事情比預想的順利，我都想給自己斟一杯慶功酒。」
- happy｜xiahou-dun：「哈哈，今天心情不錯，連酒都特別香！」
- happy｜xu-zhu：「好耶！今晚我請大家喝酒，不醉不歸！」
- happy｜yan-liang：「哈哈，今天這酒喝得真夠味，渾身都暖了。」
- happy｜yu-fan：「好事臨門，喝杯茶慶祝一下，不過別又把我拖去喝酒。」
- happy｜yuan-shu：「哈哈，今天心情不錯，連酒都多喝了一杯！」
- happy｜yuan-tan：「今天運氣不錯，連杯裡的酒都格外香。」
- happy｜zhang-liao：「剛收到一壺好酒，晚上找你一起嘗嘗！」
- happy｜zhang-xian：「這杯酒喝得痛快，主公要不要也來一口？」
- happy｜zhang-xiu：「今天天氣好，酒也香，連我的槍都在哼歌呢。」
- happy｜zhao-fan：「我跟主公說，今天這酒肯定特別香。」
- happy｜zhou-yu：「好酒好琴好天氣，人生還要求什麼呢？」
- happy｜zhu-huan：「打了場勝仗，喝口酒慶祝一下！」
- happy｜zhu-huan：「這日子過得舒坦，有仗打、有酒喝。」
- happy｜zhu-ran：「晴天配好酒，主公，這才叫人生啊。」
- happy｜zhu-rong-furen：「今天心情好，等會兒請你喝南中的好酒！」
- happy｜zhu-yi：「難得順一次，今晚的酒我請，你不來就虧了！」
- happy｜meng-huo：「這次的酒夠烈，我喝得痛快！」
- happy｜meng-huo：「這酒甜得剛好，主公也來一杯吧！」
- happy｜zhao-e：「難得順心，不如再來碗酒慶祝一下！」
- idle｜cao-zhi：「聽說城東新開了酒肆，改天去找找新詩的靈感。」
- idle｜dian-wei：「嗯，這裡的酒香還真不錯。」
- idle｜dong-zhuo：「這桌子上的酒怎麼還不夠好？換最好的來！」
- idle｜dong-zhuo：「來人，把那個大酒罈搬過來，擺在顯眼處。」
- idle｜hu-zun：「我記得上次放在這兒的酒壺，怎麼不見了？」
- idle｜huang-gai：「這大廳的茶不錯，就是少了點烈酒，不夠痛快。」
- idle｜liu-bei：「二弟又在磨刀了，三弟又在嚷嚷要喝酒。」
- idle｜lu-kang：「羊祜那傢伙，上次送的酒還真不錯，改天得回禮。」
- idle｜pan-zhang：「嘿，這酒還是家鄉的味道最夠勁，可惜沒幾罈了。」
- idle｜pan-zhang：「我在想，酒罈子要是會說話，肯定先罵我。」
- idle｜pan-zhang：「聽說街上新開了間酒鋪，改天得去探探底細。」
- idle｜pang-tong：「算來算去，還是少喝點酒比較省事。」
- idle｜peng-yang：「這酒啊，喝多了嘴就鬆，唉。」
- idle｜peng-yang：「算算日子，下個月該去市集挑幾罈好酒了。」
- idle｜sha-mo-ke：「嘖，昨晚那碗酒還沒喝完，是誰偷喝的？」
- idle｜sun-ce：「聽說城外集市新開了一家酒鋪，改天去瞧瞧。」
- idle｜sun-hao：「朕的酒呢？怎麼沒人幫我斟上。」
- idle｜sun-jian：「我在算呢，這個月的酒錢是不是又超支了。」
- idle｜wen-chou：「聽說街口新開了家酒館，改天去瞧瞧。」
- idle｜xiahou-shi：「這張飛啊，又不知道跑哪兒去喝酒了……」
- idle｜yu-fan：「孫仲謀昨晚又喝多了，我真該寫本醒酒的書。」
- idle｜yuan-tan：「罷了罷了，想那麼多也沒用，先喝口酒。」
- idle｜zhou-tai：「練槍練到手都痠了，還是孫將軍那邊的酒好喝。」
- idle｜zuo-ci：「不知道今晚月亮會不會圓，我先備好酒等著。」
- tired｜gan-ning：「這幾日東奔西跑，連喝酒的力氣都快沒了。」
- tired｜ke-bi-neng：「這幾天酒喝得多，話也說得多，真有點吃不消。」
- tired｜pan-zhang：「酒喝多了，頭有點暈，先歇口氣吧。」
- farewell_short｜cao-xiu：「我先去巡一圈，回來再跟你喝酒。」
- farewell_short｜cao-zhi：「等你回來，我們再一起喝酒作詩，別忘了啊。」
- farewell_short｜gan-ning：「我先去辦點事，回來再找你喝酒。」
- farewell_short｜huang-gai：「要出遠門啊？路上小心，回來記得給老黃帶點好酒。」
- farewell_short｜liu-chen：「你要出遠門？等你回來，咱們再痛飲一場！」
- farewell_short｜mi-zhu：「那你先去吧，等你回來，我請你喝酒。」
- farewell_short｜pan-zhang：「路上小心，等我回來，別把酒全喝光了。」
- farewell_short｜pang-de：「你先去忙吧，回來的時候記得帶點好酒。」
- farewell_short｜sha-mo-ke：「你先顧好自己，等我把敵軍嚇跑，回來找你喝酒！」
- farewell_short｜sun-qian：「這趟出去一定順利，等您回來，我再請您喝酒慶功。」
- farewell_short｜wang-yi：「去吧，等你回來，妾身備好酒菜與你好好說說話。」
- farewell_short｜wen-chou：「那我先走一步，等你回來再一起喝酒。」
- farewell_short｜wen-pin：「路上小心，回來時我多備點酒等你。」
- farewell_short｜xiahou-yuan：「我要先出發趕一段路了，回來再找你喝酒！」
- farewell_short｜zhang-bao-enemy：「我要去辦點事，你先顧好這邊，等我回來再一起喝酒！」
- farewell_short｜zhang-fei：「走吧走吧，回來的時候記得帶點好酒！」
- farewell_short｜zhu-rong-furen：「走吧走吧，記得回來，南中的酒還等你喝呢。」
- first_meet_protagonist｜ma-teng：「來，先坐下喝碗酒，咱們慢慢聊，我最愛交你這種人。」
- first_meet_protagonist｜sha-mo-ke：「喂，你就是那個不死不老的旅人？看你不太精神，先跟我喝口酒！」
- first_meet_protagonist｜xu-zhu：「來來來，俺請你喝酒，順便認識認識！」
- first_meet_protagonist｜yuan-shu：「來，先坐下，我這兒有好酒，就是人手老是不夠用。」
- recruit_intro｜pan-zhang：「在下潘璋，出身窮，但酒量還行。」
- recruit_intro｜peng-yang：「在下彭羕，益州人，有點才學，就是酒喝多了容易說錯話。」
- recruit_intro｜peng-yang：「我擅長理政和看人，有事盡管找我商量，只是別把我的醉話當真。」
- star_up｜pan-zhang：「哈，這下我的刀更利了，兄弟們有酒喝了！」
- star_up｜peng-yang：「感覺腦子更清楚了，下次喝酒也許能少說幾句廢話。」

## 八、喝酒：其他個人台詞庫（只給數量，不重複的句子）

這批要擋的話，建議在取台詞的地方一次過濾（說話者未滿 18 時跳過含酒字的句子），比逐句改省事；要不要連成年人的句子也收，請製作人定。

| 來源 | 句數 |
|---|---|
| life-skill-lines | 693 |
| dialogue | 666 |
| grabdrop | 520 |
| affinity-lines | 171 |
