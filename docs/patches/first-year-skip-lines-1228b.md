# 第一年略過台詞清單 (1228b)

資料：assets/resources/data/first-year-skip-lines.json；判定：core/systems/FirstYearLineSkip.ts，接在 AdultGate.isLineBlockedFor。
只在第一年新流程存檔（GameSession.isCivilianYear）略過；舊存檔與第二年起照播。原句、原檔都沒動，沒有新寫台詞。
繁中共 275 句；簡中／英／日只列仍寫出「主角」字樣的對應譯句（多數英日譯文本來就譯成「旅人」，照播）。

## 略過後沒有別句的地方（走既有通用退路）
- 初見 fei-shi、ma-liang、peng-yang：通用句 story.first_year_meet.fallback（相遇頁原本就有；大街、大廳初見氣泡本次接上）。
- 好感 du-qiong greet 友好段、mao-jie request／thanks 相識段：該類抽不到，改由同人其他類或呼叫端既有下一層。
- 送禮、生活技能、告別、招募、升星：測試確認有別句（送禮含既有通用反應句）。

## 沒列入、待裁（邊界）
- 只含「旅人」的句子（含第 3 項清單裡的初見句）：世界觀內稱呼，不算稱主角／破牆。
- hall-chat-lines：jiang-wei.3、li-hui.3、pan-zhang.2 的「點我」（像點頭像，也可讀成點名）；bao-san-niang.1「這劇情誰猜得到」。
- recruit_intro 曹節「升遷攻略」；life-city-qheads 的「戳我」；npc-pool 說書人練「劇情／台詞」。
- 自稱的慣用語（我是主角／配角）：顏氏生活技能其餘句、life-skill-lines storytelling、grabdrop-8/ma-chao、trade-1217/yan-shi、shopkeeper-1217（yan-shi.tavern.1、zhang-liang-enemy.tavern.2）、recruit_intro／star_up 的「配角」、generals.json 第 256 筆 historicalQuip。

## 略過清單（來源／鍵／原句）

### recruit-lines/first_meet_protagonist（107）
- ahui-nan.0　你就是主角？我本來也不太愛開口，不如直接動手。
- bao-san-niang.0　你就是主角？看你細皮嫩肉的，能不能扛得住本姑娘的刀？
- bian-fu-ren.0　你就是主角？看起來還算順眼，先坐下喝口茶吧。
- bu-lian-shi.0　你就是主角吧？初次見面，本宮步練師有禮了。
- cao-ang.0　你就是主角吧？初次見面，我是曹昂。
- cao-hong.0　你就是主角？看起來不太像會跑路的人，我喜歡。
- cao-ren.0　你就是主角？看你風塵僕僕的，先喝口茶吧。
- cao-xiu.0　你就是主角？聽說你走遍各地，本事不小吧。
- chen-dao.0　你就是那位四處旅行的主角吧，久仰。
- chen-tai.0　你就是主角吧？聽說你不會死不會老，還失了憶，真有意思。
- chen-wu.0　你就是主角？聽說你走到哪都能讓人刮目相看。
- cheng-bing.0　你就是主角吧？久仰，有問題盡管問我。
- cheng-pu.0　你就是主角？年輕人，看著倒是挺精神。
- cheng-yu.0　你就是主角？久仰，我是程昱。
- dian-wei.0　你就是主角？看起來挺能撐的，往後就跟我站一起吧。
- diao-chan.0　你就是主角呀？我有聽說你很特別呢，請多指教。
- ding-feng.0　你就是主角？看著倒挺有膽色，跟我來吧。
- dong-yun.0　你就是主角吧？初來乍到，先把規矩學好。
- e-huan.0　你就是主角吧？聽說你不怕死，我很欣賞。
- fei-shi.0　久仰主角大名，今日得見，果然不凡。
- fei-shi.1　主角若有想法，不妨直說，我聽得進去。
- fu-shou.0　你就是主角吧？初次見面，多指教。
- fu-tong.0　你就是主角吧？久仰，往後請多指教。
- gan-ning.0　你就是主角？看你身手不錯，不如一起喝一杯？
- gou-fu.0　喔，你就是主角啊？看起來精神不錯，改天一起爬山吧！
- guan-ning.0　你就是主角？看起來不像會亂來的人，我就留下來看看。
- guo-huai.0　你就是主角吧？來得正好，最近西邊不太安分。
- guo-jia.0　你就是主角吧？久仰，我已經算出你會來了。
- guo-tu.0　你就是主角？久仰，咱們往後多多照應。
- han-dang.0　你就是主角吧？來者是客，有事直說。
- han-hao.0　你就是主角吧，久聞大名，往後同在一處共事，請多指教。
- he-qi.0　你就是主角吧？久仰，我賀齊，來幫你打仗。
- hu-zun.0　你就是主角？看著不太像會打仗的，但先認識一下。
- hua-xin.0　你就是主角吧，久仰，我是華歆。
- huang-yue-ying.0　你就是主角吧？聽說你走過很多地方，有沒有見過什麼奇怪的機關？
- huang-zhong.0　你就是主角？看你走路的樣子，倒像是走過不少路。
- huo-yi.0　你就是主角？看起來挺能扛的嘛。
- jiang-wan.0　你就是主角吧？久仰大名，蜀中的事情正缺人手，歡迎你來。
- jiang-wei.0　你就是主角？久仰，我是姜維。
- ke-bi-neng.0　你就是主角？聽說你走遍大地都不會老，有意思，我們來談談合作。
- li-dian.0　你就是主角吧？久仰大名，很高興認識你。
- li-hui.0　久聞主角大名，今日一見果然不凡。
- li-yan.0　你就是主角吧？久仰，我是李嚴，主管後勤的那位。
- liao-hua.0　你就是主角？看你氣色不錯，咱們合得來。
- liao-li.0　你就是主角？看起來還算有點眼力，不錯。
- liu-bao.0　你就是主角？看起來不像會迷路的人嘛。
- liu-du.0　你就是主角吧？久仰，你的名聲我聽過不少。
- liu-ye.0　你就是主角吧？久仰，有空坐下聊聊如何？
- lu-meng.0　你就是主角吧？久仰大名，以後多指教。
- luo-xian.0　主角你好，我是羅憲，久仰你的大名。
- lv-kai.0　你就是主角吧？久仰，有事直说就好。
- ma-chao.0　你就是主角？看起來不太像能打的，別讓我失望啊。
- ma-dai.0　你就是主角吧？久仰，我是馬岱，先說好，有需要我頂班的時候，儘管開口。
- ma-liang.0　久仰主角大名，今日得見，果然氣度不凡。
- ma-liang.1　在下馬良，有幸見到主角，往後還請多多指教。
- meng-da.0　喔？你就是主角啊，聽說你不會老也不會死？
- pan-jun.0　你就是主角？先把來意說清楚吧。
- pan-zhang.0　你就是主角？聽說你不記得自己是誰，沒關係，先喝一杯再說。
- pang-de.0　你就是主角？看你這身打扮，倒像個走遠路的人。
- pang-tong.0　原來你就是主角啊，聽說你走路都不會累？
- peng-yang.0　久聞主角大名，今日一見，果然氣度不凡。
- peng-yang.1　主角請坐，我先敬你一杯，說話若有不妥，還請多包涵。
- sima-shi.0　你就是那位四處旅行的主角吧？我是司馬師，請多指教。
- sun-ce.0　你就是主角？看你這身打扮，怎麼沒帶半個護衛就亂闖？
- sun-hao.0　喂，你就是新來的主角？看起來還挺有膽量嘛。
- sun-huan.0　你就是主角吧？聽說你不會老、也不會死，還真是稀奇。
- sun-jian.0　你就是主角吧？聽說你來歷不小，有空一起喝一杯。
- sun-li.0　你就是主角？我看你眼神清楚，是個痛快人。
- sun-lu-yu.0　你好呀，我是孫魯育，你就是主角吧？
- sun-shao.0　你就是主角吧？久仰，有事盡管說。
- sun-sheng.0　你就是主角吧？久仰，有件事我得先說清楚。
- wang-ji.0　你就是主角吧？先彼此認識一下，之後再慢慢合作。
- wang-ping.0　你就是主角吧？來，先坐下喝口水。
- wang-yi.0　你就是主角？看你風塵僕僕的，先坐下喝口熱茶吧。
- wang-yuan-ji.0　你就是主角啊？妾身王元姬，初次見面，先請多指教。
- wei-yan.0　你就是主角？看起來不像會被嚇跑的人，好。
- wen-pin.0　你就是主角吧？來得正好，我正想找個能一起守城的人。
- wen-qin.0　你就是主角？看著倒也不弱，有空跟我比劃比劃！
- wu-ban.0　你就是主角吧？聽說你走得很遠，能跟我說說路上的事嗎？
- xiahou-ling-nv.0　你就是主角？看起來倒像個有故事的人。
- xiahou-shi.0　你就是主角吧？妾身夏侯氏，有事找我商量便是。
- xiahou-yuan.0　你就是主角？看你走路的樣子，應該也是個能跑的人吧。
- xin-xian-ying.0　你就是主角吧？妾身辛憲英，久仰了。
- xu-sheng.0　你就是主角吧？聽說你走得很遠，辛苦了。
- xu-shi.0　你就是主角吧？妾身徐氏，久仰了。
- xu-shu.0　主角你好，我是徐庶，初次見面，請多指教。
- xun-you.0　你就是主角吧？我早聽說你的事了，有意思得很。
- yang-hui-yu.0　你就是主角吧？妾身羊徽瑜，請多指教。
- yu-jin.0　你就是主角吧？久仰，有事直說，我聽得明白。
- yuan-xi.0　你就是主角？聽說你不記得自己從哪來，倒是挺有意思。
- zhang-bao-enemy.0　你就是主角吧？我是張寶，以後請多指教，別讓我失望啊！
- zhang-jue.0　喲，你就是主角吧？看你的樣子，挺有故事的嘛。
- zhang-liang-enemy.0　你就是主角？聽說你不會老也不會死，真羨慕。
- zhang-liao.0　你就是主角？看你這身打扮，倒是挺特別的。
- zhang-nan.0　你就是主角吧？我是張南，有事直說就行。
- zhang-xian.0　你就是主角？看你氣色不錯，我張羨先跟你打個招呼。
- zhang-yi.0　你就是主角吧，久仰，看你的樣子像是遠道而來的。
- zhang-zhao.0　你就是主角？看起來精神不錯，來得正好。
- zhao-fan.0　你就是主角吧？久仰，久仰，有什麼事都好商量。
- zhao-yun.0　你就是主角？久仰，以後並肩作戰多多指教。
- zhou-tai.0　你就是主角？看你站得穩，應該不是來添亂的吧。
- zhu-bao.0　主角久仰大名，今日一見，果然氣度不凡。
- zhu-huan.0　你就是主角吧？聽說你不怕生死，我很有興趣交個朋友。
- zhu-ji.0　你就是主角？聽說你什麼都不記得，倒是挺特別的。
- zhu-jun.0　你就是主角吧？來，先坐下喝口茶，慢慢說。
- fei-yi.0　你就是主角吧，久仰，我是費禕，有事儘管找我。
- zhang-chun-hua.0　主角你好，妾身張春華，請多指教。

### recruit-lines/farewell_short（9）
- diao-chan.0　我要先去辦點事，主角別太想我喔，我很快就回來。
- fei-shi.0　我要出趟遠門，主角保重，等我回來再聊。
- li-hui.1　主角保重，南方那邊有我，不用擔心。
- ma-liang.0　我先去辦點事，很快就回來，主角保重。
- peng-yang.0　主角要出遠門啊？路上小心，回來記得再找我喝一杯。
- xin-xian-ying.0　妾身要先離開一陣，主角保重，別一時衝動。
- xu-shu.0　我出去走走，很快就回來，主角保重。
- zhu-bao.0　主角要出門？路上小心，記得替我留意風向。
- zhang-chun-hua.0　妾身要先去處理些事，主角保重。

### recruit-lines/recruit_intro（10）
- diao-chan.2　今後就請你多多指教，主角哥哥，我會好好幫你的。
- fei-shi.2　往後請多指教，主角大人，有事儘管吩咐。
- luo-xian.2　往後就請多指教了，主角。
- ma-liang.2　主角你好，往後有事儘管找我，我會盡力而為。
- peng-yang.1　主角你來得正好，這次要我出山，我就不推辭了。
- sun-ce.0　我是孫策，江東的小霸王！你就是那個不死不老的主角吧？
- xin-xian-ying.2　主角，往後的路，就讓妾身替你把把關吧。
- xu-shu.0　在下徐庶，字元直，久仰主角大名。
- zhu-bao.1　主角你這人不錯，跟你混，我的算盤打得很響。
- zhang-chun-hua.2　主角若有需要，儘管交給妾身處理。

### recruit-lines/star_up（5）
- fei-shi.1　多謝主角信任，我會把話說得更中肯些。
- li-hui.1　多謝主角信任，往後南方的事交給我就行。
- ma-liang.0　多謝主角信任，這份心意我會好好記在心裡。
- peng-yang.0　哈，這下我的本事又精進了些，多謝主角抬舉。
- xu-shu.1　這下出招更順手了，多謝主角一路相挺。

### affinity-lines/greet（27）
- chen-tai.friend.0　喲，主角來啦！最近又跑去哪鬼混？
- chen-tai.close.2　主角，你可算來了，我有話想跟你說。
- du-qiong.acquaint.0　又見面了，主角。今夜星象平穩，看來你近來過得還算順遂。
- du-qiong.acquaint.1　主角，你來得正好，我剛推演完一段天象，正想找人說說。
- du-qiong.friend.0　哈，主角！你來得正好，我剛看見流星劃過，準是好兆頭！
- du-qiong.friend.1　喂，主角，最近氣色不錯嘛，是不是星象又對你有利？
- du-qiong.friend.2　主角啊，你這傢伙總是神出鬼沒，連星星都要替你算一卦。
- du-qiong.close.0　主角，你終於來了，我正想找你說說話，夜色正好。
- du-qiong.close.2　主角，你來得剛好，我正擔心你又去哪晃蕩了。
- gao-lan.close.1　主角，今天過得如何？坐下聊聊。
- liu-yan.acquaint.2　主角，來得正好，我正想跟人談談未來的打算。
- liu-yan.friend.0　哈，主角！你又跑來找我啦，坐下聊聊！
- liu-yan.close.0　主角，你來啦，我就知道你會來找我。
- mao-jie.acquaint.1　主角，今日軍務還算平順吧？
- mao-jie.friend.1　主角你來得正好，我剛想找人聊聊天。
- mao-jie.close.0　主角，你可算來了，我正等著你呢。
- bu-lian-shi.acquaint.0　主角啊，又見面了，近來過得可好？本宮這兒的茶還不錯。
- bu-lian-shi.friend.0　哎呀，是主角啊！你又來找本宮聊天了？坐坐坐，別客氣。
- bu-lian-shi.close.0　主角，你來啦，本宮就知道你會來。今日氣色不錯嘛。
- meng-da.acquaint.1　主角啊，來得正好，我正想找人聊聊。
- meng-da.friend.2　喂，主角，又來蹭我的消息啦？坐坐坐！
- meng-da.close.1　主角，我心裡話跟你講，最近這日子真不好過。
- zhong-hui.friend.0　哈，主角！你來得正好，我剛想到一個點子！
- zhong-hui.close.0　主角，你總算來了，我正想找個人說說話。
- sun-hao.acquaint.2　喲，主角！今天想去哪裡晃晃？
- sun-hao.friend.0　哈哈，主角！你可算來了，我等你好久！
- sun-hao.close.0　主角，你來啦。我正想找你說說話呢。

### affinity-lines/request（6）
- du-qiong.acquaint.0　主角，我這邊有件事想請你協助，你若方便，幫我看一下如何？
- du-qiong.friend.1　主角，這事只有你能辦，拜託啦，我可是把運勢都押在你身上了。
- du-qiong.close.0　主角，我有件事只能信你，能不能幫我一把？
- mao-jie.acquaint.0　這件事若主角得空，能否替我走一趟？
- mao-jie.acquaint.1　府中人手不足，想請主角幫個小忙。
- sun-hao.close.0　主角，這事我只信得過你，能陪我走一趟嗎？

### affinity-lines/thanks（5）
- du-qiong.acquaint.1　辛苦你了主角，這回確實幫了大忙，我記在心上。
- du-qiong.close.1　主角，你總是默默替我分憂，這份情我會一直放在心上。
- mao-jie.acquaint.0　多虧主角幫忙，事情總算順利了。
- mao-jie.acquaint.1　這次辛苦主角了，改日再請你喝茶。
- bu-lian-shi.close.0　有你在身邊，本宮真的安心不少，謝謝你，主角。

### affinity-lines/mission_done（5）
- chen-zhi.0　主角，事情辦妥了，比預期還順利！
- du-qiong.0　主角，任務完成了！照星象看，這一步走得相當漂亮。
- mao-jie.0　主角，事情辦妥了！你出力最多，我得好好謝你。
- mao-jie.2　回報主角，任務完成，一切都照計畫走。
- bu-lian-shi.0　主角，事情辦妥啦！你果然靠得住，本宮沒看錯人。

### affinity-lines/mission_fail（1）
- chen-zhi.1　事情出了點岔子，主角別放在心上，我們再來。

### dialogue/gift/tag_book（15）
- ahui-nan.lines.loved.0　經書？哇，我最愛讀這種了，主角這份好有心！
- cao-xian.lines.loved.0　哇，是書耶！人家最愛看書了，主角真貼心。
- cao-xian.lines.liked.0　書啊，人家會慢慢看的，謝謝主角。
- cao-xian.lines.neutral.0　書放著吧，有空再看，謝謝主角。
- fu-tong.lines.loved.0　兵書！我正想找一本來看，主角你真懂我！
- gan-ning.lines.disliked.0　書我就不太看了，這份心意我領了，主角留著自己讀吧。
- guo-huai.lines.loved.1　好書啊，多謝主角，我正想找點兵法參考。
- hu-zun.lines.loved.1　史書啊，改天讓我看看，主角你真有心。
- lv-kai.lines.neutral.0　書收下了，多謝主角掛心。
- pang-tong.lines.loved.0　兵書！這正是我缺的，多謝主角！
- quan-cong.lines.loved.1　這書難得，我正想找來讀，多謝主角！
- yu-jin.lines.loved.1　這本書正是我需要的，多謝主角費心。
- zhang-zhao.lines.loved.1　這套書老臣早就想看了，主角怎麼知道的？
- zhu-huan.lines.loved.1　這本書我早想看了，主角有心了！
- zhu-ji.lines.loved.1　兵書史書都是寶，主角你懂我的心！

### dialogue/gift/tag_document（4）
- cao-xian.lines.loved.0　太好了！正好這陣子帳目要整理，謝謝主角幫人家想到。
- pang-tong.lines.loved.1　這些帳冊正合我用，謝謝主角這麼懂我！
- yu-jin.lines.loved.1　帳冊分明，正合我的脾氣，多謝主角。
- zhang-zhao.lines.loved.1　好帳冊、好公文，比什麼都實在，主角真懂我。

### dialogue/gift/tag_feather_fan（1）
- cao-xian.lines.liked.0　羽扇輕巧，人家很喜歡，謝謝主角記得人家的喜好。

### dialogue/gift/tag_horse（17）
- ahui-nan.lines.loved.0　好馬！這下我的坐騎有著落了，主角真夠意思！
- cao-xian.lines.loved.0　好威風的駿馬！主角真會挑禮物，人家好喜歡呢。
- cao-xian.lines.neutral.0　馬就交給馬廄吧，謝謝主角。
- cao-xian.lines.disliked.0　馬人家坐久了會頭暈，這份就麻煩主角自己留著吧。
- cao-xiu.lines.loved.1　良駒啊，有了它衝鋒就更快了，多謝主角！
- fu-tong.lines.loved.0　好馬！這匹我一眼就喜歡，主角真是懂我！
- gan-ning.lines.loved.1　良駒啊！主角你真懂我，這匹我定要騎到戰場上！
- gan-ning.lines.liked.0　馬不錯，多謝主角，我會好好照顧牠。
- guo-huai.lines.loved.1　良駒啊，有了牠巡視關隘快多了，多謝主角！
- hu-zun.lines.loved.0　好馬！我正缺一匹快腳的，主角你這份禮太合我意了！
- lv-kai.lines.loved.1　良駒難得，主角真是有眼光！
- quan-cong.lines.loved.0　好馬！我正缺一匹快腳的，謝謝主角！
- yu-jin.lines.loved.0　好馬！這匹馬腳力必定不錯，多謝主角。
- yuan-tan.lines.loved.0　好馬！這匹我一看就喜歡，多謝主角！
- zhang-fei.lines.loved.1　良駒啊！主角你懂我，這匹我要親自調教！
- zhu-huan.lines.loved.0　好馬！這匹我要親自來騎，主角快讓我看看！
- zhu-ji.lines.loved.1　馬具馬料都齊全，主角你太懂我了！

### dialogue/gift/tag_meat（13）
- ahui-nan.lines.loved.0　哇，肉！這個我超愛，主角你太懂我了！
- cao-xian.lines.loved.0　哇，好香的肉！主角是怕人家餓著嗎？太感動啦。
- cao-xian.lines.neutral.0　葷食啊，謝謝主角，我會請廚房處理。
- fu-tong.lines.liked.0　肉啊，有口福了，多謝主角。
- gan-ning.lines.loved.0　哈！好肉！這下有下酒菜了，謝啦主角！
- guo-huai.lines.loved.1　肉香四溢，今晚加菜了，多謝主角！
- hu-zun.lines.loved.1　醃肉耶，我最喜歡配酒吃了，主角你真懂我！
- lv-kai.lines.loved.1　醃肉最下飯，主角真懂我的心意！
- quan-cong.lines.liked.0　肉很不錯，謝謝主角，大家一起吃。
- zhang-fei.lines.loved.1　香噴噴的烤肉？主角你最懂我，來來來，一起吃！
- zhang-zhao.lines.loved.1　醃肉香得很，今晚下酒正好，多謝主角。
- zhu-huan.lines.loved.0　肉！這可是我最愛的，謝啦主角！
- zhu-ji.lines.loved.1　這醃肉香死了，主角你真懂我！

### dialogue/gift/tag_music（8）
- cao-xian.lines.liked.0　樂器啊，人家會找時間彈彈看，謝謝主角。
- cao-xian.lines.neutral.0　樂器收到了，謝謝主角，放到琴房就好。
- fu-tong.lines.loved.0　這把琴我愛！主角你怎麼知道我喜歡聽？
- gan-ning.lines.liked.0　樂器啊，不錯，多謝主角。
- hu-zun.lines.loved.1　鼓啊，我可愛了，主角你真懂我！
- yu-jin.lines.loved.0　樂器不錯，只是我不太通音律，多謝主角。
- zhu-huan.lines.loved.0　琴鼓？好啊，我打鼓最有勁！主角你真懂我！
- zhu-ji.lines.loved.1　這鼓聲夠響，我喜歡，謝啦主角！

### dialogue/gift/tag_tea（7）
- ahui-nan.lines.loved.1　茶具也附上了？主角考慮得真周到！
- cao-xian.lines.loved.0　好茶！正好想找個安靜的時候泡一壺，謝謝主角。
- cao-xian.lines.neutral.0　茶葉收到了，謝謝主角，放在茶櫃就好。
- gan-ning.lines.disliked.0　茶這東西，我實在品不出什麼味道，主角自己留著喝吧。
- lv-kai.lines.loved.1　茶香好聞，主角這份心意我很喜歡！
- quan-cong.lines.liked.0　茶不錯，多謝主角費心。
- zhang-zhao.lines.loved.1　好茶要慢慢品，主角這份心思，老臣記下了。

### dialogue/gift/tag_weapon（14）
- ahui-nan.lines.loved.0　這把兵器不錯！我正好缺一把順手的，多謝主角！
- cao-xian.lines.loved.0　哇，這把劍好漂亮！主角你真懂我的眼光耶。
- cao-xian.lines.disliked.0　打打殺殺的東西我用不慣啦，主角還是留著自己用吧。
- fu-tong.lines.loved.0　這把好刀！我正缺一把順手的，多謝主角！
- gan-ning.lines.liked.0　兵器不錯，多謝主角，用起來應該順手。
- guo-huai.lines.loved.0　這把好槍！我正缺一把趁手的，多謝主角！
- hu-zun.lines.loved.1　有好武器就能上陣，謝啦，主角！
- lv-kai.lines.loved.0　這把兵器不錯，守城用得上，多謝主角！
- pang-tong.lines.liked.0　兵器啊，留著防身也好，多謝主角。
- quan-cong.lines.loved.1　兵器好，打仗才有底氣，多謝主角。
- wen-pin.lines.loved.0　這把好刀！我正缺一把順手的，多謝主角！
- yu-jin.lines.loved.0　這把好槍！于禁我一向愛惜兵器，多謝主角。
- zhu-huan.lines.loved.0　這把好劍！我正缺一把趁手的，多謝主角！
- zhu-ji.lines.loved.0　這把兵器不錯！我正缺一把順手的，謝啦主角！

### dialogue/gift/tag_wine（15）
- ahui-nan.lines.loved.0　好酒！這罈我要喝個痛快，主角真是懂行！
- cao-xian.lines.loved.0　好酒！主角眼光真好，人家今晚要小酌一杯呢。
- cao-xian.lines.liked.0　酒啊，人家不太貪杯，但謝謝主角的好意。
- cao-xian.lines.neutral.0　酒就先收著吧，謝謝主角。
- fu-tong.lines.liked.0　酒啊，多謝主角，改天一起喝幾杯。
- gan-ning.lines.loved.0　好酒！今晚不醉不歸，主角你也來一杯！
- gan-ning.lines.liked.0　好酒，多謝主角，改天一起喝幾杯。
- hu-zun.lines.loved.1　哈哈，美酒送上門，主角今天算你有福氣！
- lv-kai.lines.loved.1　美酒配好人，主角今天特別夠意思！
- pang-tong.lines.loved.1　美酒來得正好，主角果然懂我！
- quan-cong.lines.loved.1　這酒夠勁，我最愛了，多謝主角！
- yu-jin.lines.loved.1　美酒我懂，只是軍中禁酒，多謝主角。
- yu-jin.lines.disliked.0　酒我少碰，主角的心意我收下了。
- zhang-zhao.lines.loved.0　好酒！老臣最愛這口，主角有心了。
- zhu-ji.lines.loved.0　好酒！今晚不醉不歸，主角你夠義氣！

### dialogue/life-skill-1217-full/flute（2）
- lines.yan-shi.1　這段曲子終於順了，連旁邊那位主角都忘了台詞，只顧著聽我吹。
- lines.yan-shi.4　換氣換得剛剛好，一整段吹完，主角還在那邊清喉嚨。

### dialogue/life-skill-1217-full/herbal（1）
- lines.yan-shi.1　艾草、薄荷、黃芩全裝滿簍了，看我多熟，主角也來學學。

### dialogue/life-skill-1217-full/drumming（1）
- lines.yan-shi.0　咚咚咚三聲穩穩的，這節奏一出來，主角的位置我也想搶來坐坐。

### dialogue/life-skill-1217-full/foraging（1）
- lines.yan-shi.0　蹲在田埂邊拔野菜，我連蹲的位置都靠邊，主角又不是我。

### dialogue/life-skill-1217-full/decoction（1）
- lines.yan-shi.2　藥罐溢出來了，我盯著灶火發呆，原來我又在想誰才是主角。

全套 23621 過／4 紅：tally_frame_white 與 3 個頭上缺圖類，非本補丁。
