const fs = require('fs');
const path = require('path');

const pokeReactions = [
  { heroId: 'liu_bei', name: '劉備', defaultEmotion: 'heart', lines: ['別戳啦，草鞋快掉囉！', '哎呀，這可是仁德之頭！', '有事好商量，先喝口茶！'] },
  { heroId: 'guan_yu', name: '關羽', defaultEmotion: 'anger', lines: ['放肆！莫碰吾之美髯！', '再戳，青龍刀可不認人！', '哼，看在你面子忍一次。'] },
  { heroId: 'zhang_fei', name: '張飛', defaultEmotion: 'anger', lines: ['哇呀呀！誰偷戳俺老張！', '想單挑還是想請喝酒？', '戳癢了！快端兩壇好酒來！'] },
  { heroId: 'zhao_yun', name: '趙雲', defaultEmotion: 'sweat', lines: ['主公，街上人多請自重！', '這是在考驗我的閃避嗎？', '常山趙子龍，隨時待命！'] },
  { heroId: 'zhuge_liang', name: '諸葛亮', defaultEmotion: 'sweat', lines: ['主公，羽扇都快被戳禿了！', '此事我早算到你會戳我。', '別鬧，容我再想一條妙計。'] },
  { heroId: 'huang_zhong', name: '黃忠', defaultEmotion: 'note', lines: ['哈哈！老夫骨頭還硬朗著！', '別看我白髮，手腳可快啦！', '再戳，請你吃我一記箭靶！'] },
  { heroId: 'ma_chao', name: '馬超', defaultEmotion: 'exclamation', lines: ['西涼男兒，豈能隨便亂戳！', '別碰銀盔，剛擦亮呢！', '手癢？去校場比兩招！'] },
  { heroId: 'wei_yan', name: '魏延', defaultEmotion: 'anger', lines: ['別老摸我後腦勺啊喂！', '再戳，我真要奇襲子午谷！', '有本事給點兵馬別光戳！'] },
  { heroId: 'jiang_wei', name: '姜維', defaultEmotion: 'sweat', lines: ['丞相教誨我還沒背完呢！', '主公，這是新型練功法？', '哎呀，兵書差點掉地上！'] },
  { heroId: 'pang_tong', name: '龐統', defaultEmotion: 'note', lines: ['別戳鳳雛，戳壞不賠喔！', '酒壺差點灑了，你賠我！', '嘿，這點小事交給我啦！'] },
  { heroId: 'fa_zheng', name: '法正', defaultEmotion: 'anger', lines: ['這一戳我可記在小本本囉！', '別惹謀士，回頭加倍奉還！', '行吧，看在同僚份上算了。'] },
  { heroId: 'guan_yinping', name: '關銀屏', defaultEmotion: 'exclamation', lines: ['呀！別把本姑娘當小孩戳！', '我力氣很大，小心反彈喔！', '爹爹說被戳要雙倍練武！'] },
  { heroId: 'cao_cao', name: '曹操', defaultEmotion: 'note', lines: ['大膽！敢戳孟德的腦袋？', '哈哈，莫非想與我煮酒？', '頭風又犯了，別戳太陽穴！'] },
  { heroId: 'xiahou_dun', name: '夏侯惇', defaultEmotion: 'anger', lines: ['喂！別往我盲區偷襲啊！', '再戳就把你抓去練軍紀！', '哼，算你手腳還挺俐落！'] },
  { heroId: 'xiahou_yuan', name: '夏侯淵', defaultEmotion: 'exclamation', lines: ['太慢啦！兵貴神速懂不懂！', '剛戳到的是我的殘影！', '急行軍中，閒人閃邊！'] },
  { heroId: 'zhang_liao', name: '張遼', defaultEmotion: 'sweat', lines: ['再戳，小兒可要嚇哭囉！', '軍務繁忙，請長話短說。', '合淝來的，不怕你這點力！'] },
  { heroId: 'xu_chu', name: '許褚', defaultEmotion: 'hungry', lines: ['嘿嘿，戳俺肚皮像打鼓吧！', '別戳了，俺肚子正咕嚕叫！', '手不痛嗎？俺可是虎痴！'] },
  { heroId: 'dian_wei', name: '典韋', defaultEmotion: 'note', lines: ['咦？剛才有蚊子叮俺嗎？', '主公放心，俺皮厚耐戳！', '再戳請俺吃三斤牛肉！'] },
  { heroId: 'sima_yi', name: '司馬懿', defaultEmotion: 'sweat', lines: ['別試探了，老夫裝病中。', '忍一時風平浪靜……哼。', '狼顧一下，看是誰在搗蛋！'] },
  { heroId: 'xun_yu', name: '荀彧', defaultEmotion: 'sweat', lines: ['衣冠不可亂，請勿拉扯！', '公文還沒批完，別分心。', '薰香都要被你戳散味啦！'] },
  { heroId: 'guo_jia', name: '郭嘉', defaultEmotion: 'note', lines: ['咳咳，戳壞天才你要負責！', '別催看病，我先喝口小酒。', '這點小心思，早被我看穿！'] },
  { heroId: 'jia_xu', name: '賈詡', defaultEmotion: 'sweat', lines: ['老夫只是路過，別找我！', '別戳，我什麼都沒看見！', '低調保命，請放過老人家。'] },
  { heroId: 'cao_zhi', name: '曹植', defaultEmotion: 'tears', lines: ['靈感剛來就被你戳飛了！', '再戳我就要七步吐槽你囉！', '唉，文人真是手無縛雞力。'] },
  { heroId: 'zhang_he', name: '張郃', defaultEmotion: 'note', lines: ['戳人也要講究優雅姿勢！', '哎呀，髮冠稍微歪了半分！', '陣法講美感，戳我算什麼！'] },
  { heroId: 'sun_ce', name: '孫策', defaultEmotion: 'star_eyes', lines: ['哈哈！小霸王陪你玩兩下！', '力道太輕啦，重一點！', '走，去渡口吹風別窩著！'] },
  { heroId: 'sun_quan', name: '孫權', defaultEmotion: 'sweat', lines: ['碧眼紫髯很好奇嗎？別戳！', '江東事務繁重，別逗我笑。', '生子當如我？算你會說話！'] },
  { heroId: 'zhou_yu', name: '周瑜', defaultEmotion: 'note', lines: ['曲有誤才回頭，戳可不算！', '別弄皺我這身白袍啊！', '哼，這點小把戲騙不了我。'] },
  { heroId: 'lu_su', name: '魯肅', defaultEmotion: 'heart', lines: ['哈哈，有話好說別動手嘛！', '要借糧草還是要談生意？', '別急，老魯請你吃碗甜湯！'] },
  { heroId: 'lu_xun', name: '陸遜', defaultEmotion: 'sweat', lines: ['別看我年紀輕就一直戳！', '再玩火，小心燒了連營喔！', '書卷拿穩，差點掉了！'] },
  { heroId: 'lu_meng', name: '呂蒙', defaultEmotion: 'exclamation', lines: ['士別三日，別當我舊阿蒙！', '我在背書呢，別打斷節奏！', '再戳我可要考你兵法囉！'] },
  { heroId: 'gan_ning', name: '甘寧', defaultEmotion: 'note', lines: ['鈴鐺響囉！嚇你一跳吧！', '敢戳錦帆賊，膽子不小嘛！', '走啊，去市集喝兩杯去！'] },
  { heroId: 'taishi_ci', name: '太史慈', defaultEmotion: 'exclamation', lines: ['大丈夫重諾，戳一下算約戰！', '手藝不錯，改天練箭去！', '別偷襲，正面堂堂來！'] },
  { heroId: 'huang_gai', name: '黃蓋', defaultEmotion: 'anger', lines: ['老骨頭連苦肉計都不怕！', '這點力氣，像在幫我抓癢！', '再戳，請你吃我鐵鞭喔！'] },
  { heroId: 'xiao_qiao', name: '小喬', defaultEmotion: 'note', lines: ['嘻嘻，好癢喔別戳臉頰！', '再鬧我就要告訴公瑾囉！', '市集有糖葫蘆，買給我嘛！'] },
  { heroId: 'lv_bu', name: '呂布', defaultEmotion: 'anger', lines: ['放肆！赤兔馬都要生氣了！', '天下第一的頭你也敢戳？', '再碰一下，方天畫戟伺候！'] },
  { heroId: 'diao_chan', name: '貂蟬', defaultEmotion: 'heart', lines: ['呀，嚇我一跳呢！', '步搖差點掉下來啦。', '今天市集真熱鬧，一起逛？'] },
  { heroId: 'yuan_shao', name: '袁紹', defaultEmotion: 'anger', lines: ['無禮！我乃四世三公！', '名門體面何在？快縮手！', '哼，看你誠心就寬恕你吧。'] },
  { heroId: 'yuan_shu', name: '袁術', defaultEmotion: 'coin', lines: ['沒帶蜜水就別來煩朕！', '粗魯！這可是貴氣龍袍！', '有錢好辦事，沒錢閃邊去！'] },
  { heroId: 'hua_tuo', name: '華佗', defaultEmotion: 'sweat', lines: ['你這脈象……手太閒囉！', '別戳大夫，小心開最苦的藥！', '記得多做五禽戲別亂戳！'] },
  { heroId: 'cai_wenji', name: '蔡文姬', defaultEmotion: 'note', lines: ['輕一點，琴弦快震斷啦。', '剛想好一句詞，別嚇跑它。', '這份調皮，倒也挺可愛的。'] },
];

const encounters = {
  friend: [
    { id: 'ENC_F01', a: '劉備', b: '關羽', zone: 'market', lineA: '二弟，這家棗糕挺香！', lineB: '兄長喜歡，關某去買兩包。', emotion: 'heart' },
    { id: 'ENC_F02', a: '劉備', b: '張飛', zone: 'market', lineA: '三弟，今天別喝太猛啊！', lineB: '放心大哥，俺只喝三壇！', emotion: 'note' },
    { id: 'ENC_F03', a: '關羽', b: '張飛', zone: 'market', lineA: '翼德，你的酒錢又賒帳？', lineB: '二哥別喊！掌櫃聽見啦！', emotion: 'sweat' },
    { id: 'ENC_F04', a: '諸葛亮', b: '龐統', zone: 'market', lineA: '士元，這茶肆新茶如何？', lineB: '太淡！不如隔壁酒肆痛快！', emotion: 'note' },
    { id: 'ENC_F05', a: '孫策', b: '周瑜', zone: 'market', lineA: '公瑾！陪我去挑新琴吧！', lineB: '伯符，你明明是想逛兵器攤。', emotion: 'star_eyes' },
    { id: 'ENC_F06', a: '曹操', b: '夏侯惇', zone: 'market', lineA: '元讓，今天市集挺熱鬧。', lineB: '孟德放心，誰鬧事我抓誰！', emotion: 'note' },
    { id: 'ENC_F07', a: '曹操', b: '郭嘉', zone: 'market', lineA: '奉孝，別又偷買烈酒！', lineB: '主公英明，這壺其實是藥酒。', emotion: 'sweat' },
    { id: 'ENC_F08', a: '許褚', b: '典韋', zone: 'market', lineA: '典兄，肉包子一人十個？', lineB: '十個塞牙縫？起碼二十個！', emotion: 'hungry' },
    { id: 'ENC_F09', a: '趙雲', b: '黃忠', zone: 'market', lineA: '老將軍，買這麼多弓弦？', lineB: '給年輕人做榜樣，不能鬆懈！', emotion: 'heart' },
    { id: 'ENC_F10', a: '周瑜', b: '小喬', zone: 'market', lineA: '喜歡那支玉簪嗎？買給你。', lineB: '公瑾最好啦！再買串糖葫蘆！', emotion: 'heart' },
    { id: 'ENC_F11', a: '陸遜', b: '呂蒙', zone: 'market', lineA: '子明兄，又去書肆進貨啦？', lineB: '多讀兩卷，免得被你比下去！', emotion: 'note' },
    { id: 'ENC_F12', a: '魯肅', b: '周瑜', zone: 'market', lineA: '公瑾，這批江南茶賣得真好！', lineB: '子敬果然是咱們的財神爺。', emotion: 'coin' },
    { id: 'ENC_F13', a: '貂蟬', b: '蔡文姬', zone: 'market', lineA: '文姬姊姊，這匹絲綢好襯你！', lineB: '妹妹眼光真好，咱們一起試試。', emotion: 'star_eyes' },
    { id: 'ENC_F14', a: '諸葛亮', b: '趙雲', zone: 'market', lineA: '子龍，巡街辛苦了。', lineB: '軍師才該早點歇息才是。', emotion: 'heart' },
    { id: 'ENC_F15', a: '荀彧', b: '郭嘉', zone: 'market', lineA: '奉孝，衣領扣好再出門！', lineB: '文若兄，你比我娘還操心！', emotion: 'sweat' },
  ],
  rival: [
    { id: 'ENC_R01', a: '關羽', b: '呂布', zone: 'market', lineA: '三姓家奴，你也來逛市集？', lineB: '紅臉的，買菜也想比兩招？', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R02', a: '張飛', b: '呂布', zone: 'market', lineA: '呂布！把最後一壇酒放下！', lineB: '先到先得，大嗓門滾邊去！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R03', a: '諸葛亮', b: '司馬懿', zone: 'market', lineA: '仲達兄，今天沒裝病在家？', lineB: '孔明兄，羽扇別扇感冒囉。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R04', a: '諸葛亮', b: '周瑜', zone: 'market', lineA: '都督好雅興，來買潤喉茶？', lineB: '哼！氣色好得很，勞你費心！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R05', a: '曹操', b: '劉備', zone: 'market', lineA: '玄德，今天青梅挺酸的。', lineB: '孟德兄，我只來買草鞋呢。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R06', a: '馬超', b: '許褚', zone: 'market', lineA: '光膀子逛街成何體統！', lineB: '俺怕熱！有種脫衣比摔角！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R07', a: '黃忠', b: '夏侯淵', zone: 'market', lineA: '跑那麼快，趕著投胎嗎？', lineB: '老頭走太慢，別擋官道！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R08', a: '張遼', b: '甘寧', zone: 'market', lineA: '鈴鐺吵死了，安靜點！', lineB: '怕吵別上街，老子就愛響！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R09', a: '袁紹', b: '曹操', zone: 'market', lineA: '阿瞞，你這攤位也太寒酸！', lineB: '本初兄，實用勝過虛名喔。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R10', a: '袁紹', b: '袁術', zone: 'market', lineA: '公路！又在街上亂炫富？', lineB: '關你屁事，我買蜜水不行？', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R11', a: '關羽', b: '呂蒙', zone: 'market', lineA: '阿蒙，書背完沒就出來逛？', lineB: '關將軍，今日不可同日而語！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R12', a: '華佗', b: '曹操', zone: 'market', lineA: '丞相頭風，開瓢最治本！', lineB: '住口！把你的小刀收起來！', emotion: 'sweat', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R13', a: '趙雲', b: '張郃', zone: 'market', lineA: '儁乂兄，長槍擦得挺亮啊。', lineB: '子龍也不差，下次演武見！', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R14', a: '魏延', b: '司馬懿', zone: 'market', lineA: '老狐狸，躲在茶肆算什麼？', lineB: '莽夫大聲嚷嚷，真失禮數。', emotion: 'anger', canMediate: true, affinityDelta: 0 },
    { id: 'ENC_R15', a: '曹植', b: '賈詡', zone: 'market', lineA: '賈老，你總躲暗處不悶嗎？', lineB: '公子少寫兩首詩比較安全。', emotion: 'sweat', canMediate: true, affinityDelta: 0 },
  ],
  colleague: [
    { id: 'ENC_C01', a: '趙雲', b: '姜維', zone: 'market', lineA: '伯約，今天訓練量夠嗎？', lineB: '前輩放心，還加練了百槍！', emotion: 'note' },
    { id: 'ENC_C02', a: '張遼', b: '張郃', zone: 'market', lineA: '今日城防排班我先盯著。', lineB: '多謝文遠，待會換我接手。', emotion: 'note' },
    { id: 'ENC_C03', a: '荀彧', b: '賈詡', zone: 'market', lineA: '文和，糧草帳目核完了？', lineB: '分毫不差，已放你桌上了。', emotion: 'coin' },
    { id: 'ENC_C04', a: '夏侯惇', b: '夏侯淵', zone: 'market', lineA: '妙才，巡城別跑太散！', lineB: '知道啦哥，我一下就繞完！', emotion: 'sweat' },
    { id: 'ENC_C05', a: '太史慈', b: '黃蓋', zone: 'market', lineA: '老將軍，渡口貨船到了。', lineB: '好！咱倆去幫弟兄搬箱！', emotion: 'note' },
    { id: 'ENC_C06', a: '魯肅', b: '呂蒙', zone: 'market', lineA: '子明，這本兵書我幫你留著。', lineB: '多謝子敬兄費心！', emotion: 'heart' },
    { id: 'ENC_C07', a: '諸葛亮', b: '法正', zone: 'market', lineA: '孝直，市集稅率你看如何？', lineB: '5% 剛剛好，商販沒怨言。', emotion: 'coin' },
    { id: 'ENC_C08', a: '劉備', b: '趙雲', zone: 'market', lineA: '子龍，幫百姓修屋辛苦了。', lineB: '分內之事，主公不必客氣。', emotion: 'heart' },
    { id: 'ENC_C09', a: '孫權', b: '陸遜', zone: 'market', lineA: '伯言，這季商稅成長不少！', lineB: '全賴主公治城有方。', emotion: 'coin' },
    { id: 'ENC_C10', a: '曹操', b: '張遼', zone: 'market', lineA: '文遠，軍械鋪新刀試過沒？', lineB: '鋒利無比，弟兄們很滿意！', emotion: 'star_eyes' },
    { id: 'ENC_C11', a: '關羽', b: '關銀屏', zone: 'market', lineA: '銀屏，買完點心早點回營。', lineB: '知道啦爹，也幫您帶桂花糕！', emotion: 'heart' },
    { id: 'ENC_C12', a: '典韋', b: '夏侯惇', zone: 'market', lineA: '夏侯將軍，主公往茶肆去啦。', lineB: '好，咱倆分頭守好巷口！', emotion: 'exclamation' },
    { id: 'ENC_C13', a: '黃忠', b: '魏延', zone: 'market', lineA: '文長，別老對新兵板著臉。', lineB: '嚴師出高徒，老黃你才太軟！', emotion: 'sweat' },
    { id: 'ENC_C14', a: '龐統', b: '法正', zone: 'market', lineA: '收工啦，喝兩杯去不去？', lineB: '正合我意，你請客我就去！', emotion: 'note' },
    { id: 'ENC_C15', a: '甘寧', b: '太史慈', zone: 'market', lineA: '子義，賭誰先搬完這車魚？', lineB: '幼稚……但我不輸你！', emotion: 'note' },
  ],
  stranger: [
    { id: 'ENC_S01', a: '劉備', b: '小喬', zone: 'market', lineA: '姑娘，這條街的布莊怎麼走？', lineB: '前面左轉，那家粉紗最美喔！', emotion: 'question' },
    { id: 'ENC_S02', a: '張飛', b: '蔡文姬', zone: 'market', lineA: '哎呀差點撞到，對不住啊！', lineB: '無妨，將軍嗓門真有精神呢。', emotion: 'sweat' },
    { id: 'ENC_S03', a: '許褚', b: '貂蟬', zone: 'market', lineA: '請問這香囊能吃嗎……？', lineB: '噗哧，將軍這是拿來佩帶的。', emotion: 'question' },
    { id: 'ENC_S04', a: '呂布', b: '華佗', zone: 'market', lineA: '老頭，你背這藥箱挺重啊？', lineB: '將軍氣血真旺，少動怒就好！', emotion: 'question' },
    { id: 'ENC_S05', a: '孫策', b: '姜維', zone: 'market', lineA: '小兄弟槍法底子不錯嘛！', lineB: '閣下好眼力，敢問尊姓大名？', emotion: 'star_eyes' },
    { id: 'ENC_S06', a: '郭嘉', b: '魯肅', zone: 'market', lineA: '兄台面善，借點酒錢如何？', lineB: '哈哈，四海皆兄弟，這頓我請！', emotion: 'coin' },
    { id: 'ENC_S07', a: '袁術', b: '典韋', zone: 'market', lineA: '粗漢！這蜜水你喝得起嗎？', lineB: '俺只喝白開水，您慢慢享用！', emotion: 'question' },
    { id: 'ENC_S08', a: '賈詡', b: '甘寧', zone: 'market', lineA: '小夥子，鈴鐺會暴露行蹤喔。', lineB: '老伯懂什麼，這叫威風！', emotion: 'sweat' },
    { id: 'ENC_S09', a: '曹植', b: '關銀屏', zone: 'market', lineA: '女俠好臂力，單手提兩袋米？', lineB: '這算輕的，公子要幫忙提書？', emotion: 'exclamation' },
    { id: 'ENC_S10', a: '馬超', b: '周瑜', zone: 'market', lineA: '閣下這把古琴，值幾匹好馬？', lineB: '無價之寶，但西涼馬也神駿！', emotion: 'question' },
    { id: 'ENC_S11', a: '荀彧', b: '黃蓋', zone: 'market', lineA: '老將軍這身水氣，剛下船？', lineB: '哈哈，江風吹慣了，爽快！', emotion: 'note' },
    { id: 'ENC_S12', a: '司馬懿', b: '龐統', zone: 'market', lineA: '閣下步伐慵懶，莫非高人？', lineB: '彼此彼此，您眼神也不簡單。', emotion: 'question' },
    { id: 'ENC_S13', a: '夏侯淵', b: '小喬', zone: 'market', lineA: '讓讓！這批急件要送城門！', lineB: '哇好快！差點吹飛我髮帶！', emotion: 'exclamation' },
    { id: 'ENC_S14', a: '呂蒙', b: '蔡文姬', zone: 'market', lineA: '敢問姑娘，這字怎麼唸？', lineB: '這字唸「韜」，將軍真好學。', emotion: 'heart' },
    { id: 'ENC_S15', a: '張郃', b: '袁紹', zone: 'market', lineA: '這攤位擺設倒也算整齊。', lineB: '嗯，勉強入得了本公法眼。', emotion: 'note' },
  ],
};

const buildingDrops = [
  { buildingId: 'market_square', name: '市集廣場', zone: 'market', reactions: { like: '哈哈，今日市集真熱鬧！', neutral: '四處逛逛，看有啥便宜貨。', funny_resist: '人擠人啦，快把我拎走！' } },
  { buildingId: 'general_store', name: '雜貨鋪', zone: 'market', reactions: { like: '掌櫃，上回的小玩意還有嗎？', neutral: '補點日常零碎倒也方便。', funny_resist: '我堂堂大將來買針線？！' } },
  { buildingId: 'tavern', name: '酒肆', zone: 'market', reactions: { like: '太棒了！小二，先來兩斤肉！', neutral: '坐下聽聽街坊八卦也好。', funny_resist: '軍令禁酒，別害我犯戒啊！' } },
  { buildingId: 'teahouse', name: '茶肆', zone: 'market', reactions: { like: '好茶配說書，人生一大樂事！', neutral: '歇口氣，喝杯清茶再走。', funny_resist: '茶水淡出鳥了，我要喝酒！' } },
  { buildingId: 'tailor', name: '裁縫鋪', zone: 'market', reactions: { like: '這匹料子手感真柔滑！', neutral: '順便量量新戰袍的尺寸吧。', funny_resist: '別給我套花衣服啊喂！' } },
  { buildingId: 'pharmacy', name: '藥房', zone: 'market', reactions: { like: '備點金創藥，有備無患。', neutral: '這草藥味聞著挺提神的。', funny_resist: '我沒生病！別塞苦藥給我！' } },
  { buildingId: 'bookstore', name: '書肆', zone: 'culture', reactions: { like: '喔！這本孤本找好久了！', neutral: '翻兩頁兵書消磨時光。', funny_resist: '看到字我就想睡覺啦！' } },
  { buildingId: 'academy', name: '學府', zone: 'culture', reactions: { like: '去指點後生兩招，義不容辭！', neutral: '學府讀書聲真有朝氣。', funny_resist: '別把我丟進去考背書啊！' } },
  { buildingId: 'clinic', name: '醫館', zone: 'service', reactions: { like: '正好調養一下舊傷。', neutral: '來看看大夫需不需要幫忙。', funny_resist: '我壯得像牛，看啥大夫！' } },
  { buildingId: 'blacksmith', name: '鐵匠鋪', zone: 'craft', reactions: { like: '好火候！幫我磨亮兵器！', neutral: '來瞧瞧新鍛的鐵錠成色。', funny_resist: '火星濺到白袍啦，救命！' } },
  { buildingId: 'carpenter', name: '木工坊', zone: 'craft', reactions: { like: '這手藝做攻城具一定穩！', neutral: '聞著木頭香心情挺平靜。', funny_resist: '滿地木屑，弄髒靴子啦！' } },
  { buildingId: 'training_ground', name: '校場', zone: 'military', reactions: { like: '正手癢呢！誰來過兩招！', neutral: '活動活動筋骨也好。', funny_resist: '我是文官，別丟我來練槍！' } },
  { buildingId: 'dock', name: '渡口', zone: 'trade', reactions: { like: '江風吹著真痛快，買鮮魚去！', neutral: '看看今天外城來了啥貨船。', funny_resist: '我暈船！離水邊遠一點！' } },
  { buildingId: 'shrine', name: '祠堂', zone: 'civic', reactions: { like: '誠心上柱香，願百姓安康。', neutral: '清靜片刻，整理思緒。', funny_resist: '跪太久膝蓋會麻掉啦！' } },
];

const emotionTriggers = [
  { id: 'heart', name: '愛心', trigger: '高好感(>=60)被輕戳、收到偏好禮品、或與結拜對象逛街', cooldownSec: 10 },
  { id: 'anger', name: '怒火', trigger: '與宿敵街頭相遇鬥嘴（不扣好感，可勸和），或連續被連戳>=5次', cooldownSec: 8 },
  { id: 'sweat', name: '汗滴', trigger: '被丟到討厭地點門口，或被抓起懸空超過3秒', cooldownSec: 6 },
  { id: 'exclamation', name: '驚嘆號', trigger: '附近出現限時 NPC 事件(H項)或歷史事件(I項)', cooldownSec: 15 },
  { id: 'question', name: '問號', trigger: '與陌生武將首次擦身，或在市集發現未見過的跨城特產', cooldownSec: 10 },
  { id: 'note', name: '音符', trigger: '心情為愉快/絕佳、經過樂坊或酒肆、或小遊戲通關', cooldownSec: 10 },
  { id: 'sleep', name: '睡覺', trigger: 'D項精力<20打瞌睡，或夜間時段返回民居途中', cooldownSec: 20 },
  { id: 'tears', name: '眼淚', trigger: '切磋失利、買不到最後一份特產、或被搞笑吐槽落敗', cooldownSec: 12 },
  { id: 'star_eyes', name: '星星眼', trigger: '看到珍稀特產、節慶(K項)開幕煙火、或崇拜對象路過', cooldownSec: 12 },
  { id: 'dizzy', name: '暈眩', trigger: '被抓起來左右猛晃超過2秒，或在酒肆喝醉', cooldownSec: 8 },
  { id: 'hungry', name: '肚子餓', trigger: 'D項飽食<20自動前往酒肆或市集覓食', cooldownSec: 15 },
  { id: 'coin', name: '銅錢', trigger: '市集掛單成交入帳、撿到碎銀、或談成跨城特產差價', cooldownSec: 10 },
];

// 嚴格驗證所有規定條件
if (pokeReactions.length !== 40) throw new Error('pokeReactions must be 40');
for (const h of pokeReactions) {
  if (h.lines.length !== 3) throw new Error(`${h.name} lines != 3`);
  for (const l of h.lines) {
    if (l.length > 15) throw new Error(`Poke line too long (${l.length}): ${h.name} -> ${l}`);
  }
}
for (const k of ['friend', 'rival', 'colleague', 'stranger']) {
  if (encounters[k].length !== 15) throw new Error(`encounters.${k} != 15`);
}
if (buildingDrops.length !== 14) throw new Error('buildingDrops != 14');
if (emotionTriggers.length !== 12) throw new Error('emotionTriggers != 12');

const payload = {
  schemaVersion: '1.0.0',
  zonePriority: 'market',
  generatedAt: '2026-12-22',
  counts: {
    pokeHeroes: pokeReactions.length,
    pokeLines: pokeReactions.length * 3,
    encounters: 60,
    buildings: buildingDrops.length,
    buildingReactions: buildingDrops.length * 3,
    emotions: emotionTriggers.length,
  },
  pokeReactions,
  encounters,
  buildingDrops,
  emotionTriggers,
};

const outPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'city-layer1-market-interactions.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('OK:', outPath, payload.counts);
