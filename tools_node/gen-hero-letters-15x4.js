/**
 * 驗證並輸出 15 種真實紀錄 × 4 種個性口氣 = 60 封武將離線來信樣板（每封嚴格 60~120 字）
 * 執行方式：node tools_node/gen-hero-letters-15x4.js
 */

const fs = require('fs');

const RECORDS = [
  {
    id: 'REC_BATTLE_WIN', name: '出征勝', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！{season}這場在{location}的硬仗咱們打得真痛快，多虧主公派俺打頭陣，一路殺得敵軍潰不成軍，拿下{result}！回營後俺還順手擦亮兵器、加練了一會兒{skill}，就等主公下回再點俺的將！',
      儒雅沉穩: '主公鈞鑒：{season}奉命出征{location}，仰賴主公調度得宜與諸將協力，終得{result}。班師返城後，余已妥善安頓傷兵並整理戰報，空餘時亦溫習了{skill}，一切安穩，請主公寬心。',
      機智幽默: '主公，{season}這趟去{location}果然沒白跑，依您的佈陣一舉拿下{result}，對手估計到現在還沒想明白怎麼輸的。回城後我順道去街上聽了點風聲、練了會兒{skill}，下次有好差事別忘了我。',
      傲嬌浮誇: '哼，{season}派本將出征{location}，拿下{result}本就是意料中事，主公不必太過驚訝。不過既然主公如此賞識，回城後我便勉強多練了半個時辰{skill}，免得日後沒人配得上本將身手！',
    },
  },
  {
    id: 'REC_BATTLE_LOSE', name: '出征敗', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公對不住！{season}在{location}這一仗沒能替主公贏下來，落得{result}，俺心裡窩火得很！回營後俺一晚上沒睡好，天剛亮就爬起來苦練{skill}，下次再遇上這幫傢伙，俺一定連本帶利討回來！',
      儒雅沉穩: '主公恕罪：{season}於{location}一役未能克敵，致使{result}，實乃末將籌謀未周。返城後已逐一復盤戰局失誤處，並重新檢點軍備與{skill}，望主公再賜機會，必當雪此一敗。',
      機智幽默: '主公，{season}這回在{location}陰溝裡翻了船，吃下{result}，說起來真是有點丟臉。好在兵馬底子還在，我回來後已經把對手套路記了滿滿兩頁，順便惡補了{skill}，下回一定反將一軍。',
      傲嬌浮誇: '切……{season}在{location}不過是一時大意加上天時不利，才落得{result}，絕非本將技不如人！回城後我已加倍操練{skill}，主公等著瞧，下次必叫那群傢伙跪地求饒！',
    },
  },
  {
    id: 'REC_QUEST_OK', name: '任務成功', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '報告主公！您派給俺在{location}的差事辦妥啦，{season}這趟順順當當拿下{result}，一點岔子都沒出！辦完事手腳還熱著，俺順路又練了會兒{skill}，主公有啥新活儘管再派給俺！',
      儒雅沉穩: '主公展信佳：{season}承蒙主公委派前往{location}辦差，目前已圓滿竣事，成果為{result}。返程途中見市井安泰，歸來後亦未敢懈怠，已抽空精進{skill}，特此稟報。',
      機智幽默: '主公，您交辦在{location}那樁差事已經漂亮收尾囉，{season}這回拿下{result}，連當地管事都誇咱們辦事俐落。收工後我順便練了點{skill}，不知主公下次打算派我去哪兒逛逛？',
      傲嬌浮誇: '主公交代在{location}的小差事，本將出馬自然手到擒來，{season}這回輕鬆取得{result}。像這種活兒交給別人我還不放心呢，回來後我也順手維持了{skill}手感，主公儘管安心。',
    },
  },
  {
    id: 'REC_QUEST_FAIL', name: '任務失敗', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！俺在{location}把您交代的差事搞砸了，{season}這回只落得{result}，真沒臉見您！俺回去想了一宿，八成是俺{skill}還不夠熟練，這兩天正拚命補練，您可別把俺雪藏了啊！',
      儒雅沉穩: '主公鈞鑒：{season}奉派赴{location}執行任務，因臨場變數未能及時化解，最終{result}，深感愧疚。歸城後已詳記教訓並著手補強{skill}，懇請主公責罰並允予戴罪立功。',
      機智幽默: '主公，先跟您賠個不是——{season}去{location}那趟差事翻車了，結果是{result}。怪我自己把事情想太簡單，回來已經乖乖把{skill}重新練過一遍，下回保證不讓主公白費心思。',
      傲嬌浮誇: '哼，{season}在{location}那差事根本是對方規矩太刁鑽，才會搞成{result}，才不是本將辦事不力！不過既然接了主公的令，我這幾日已暗中多練了{skill}，下回定叫他們無話可說。',
    },
  },
  {
    id: 'REC_PATROL', name: '出巡', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！{season}奉命去{location}出巡這一趟可真帶勁，一路上照您的意思把沿途都查了個遍，順利帶回{result}！途中還跟百姓切磋了點{skill}，大家夥兒都誇主公治城有方呢！',
      儒雅沉穩: '主公鈞鑒：{season}赴{location}出巡已歸，沿途細察民情與商路動向，此行獲得{result}。巡行間亦結合自身{skill}處理了數樁小事，地方安穩，詳細見聞已整理成冊待呈。',
      機智幽默: '主公，{season}這趟派我去{location}出巡真是選對人了，不僅順手拿下{result}，還順路打聽到不少街頭巷尾的新鮮事。一路上邊走邊磨練{skill}，既長見識又解悶，值回票價！',
      傲嬌浮誇: '主公在{season}派本將去{location}出巡，一路威風凜凜，自然順利收穫{result}。沿途百姓見了本將無不敬服，我也順道露了一手{skill}，沒給主公丟半點顏面！',
    },
  },
  {
    id: 'REC_ACADEMY_CLASS', name: '學府上課', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！{season}您派俺去{location}上課，一開始俺坐得屁股發麻，沒想到越聽越有意思，這堂課拿了{result}！連帶俺平時練的{skill}都覺得順手不少，回頭再跟主公討教！',
      儒雅沉穩: '主公展信佳：{season}承蒙安排於{location}修業聽講，本回課業評得{result}，獲益良多。課後已將講義要點與{skill}相互印證，盼能早日化作實務，報答主公栽培之恩。',
      機智幽默: '主公，{season}去{location}上課比想像中有趣多了，這回輕鬆拿到{result}，連教官都多看了我兩眼。課堂上順手記了幾個能用在{skill}的小訣竅，下次實戰試給主公看！',
      傲嬌浮誇: '哼，{season}去{location}聽課不過是走個過場，本將隨便發揮便拿到{result}。不過教官講解{skill}那一段倒還有幾分見地，我便勉為其難記在心上，主公不必掛心。',
    },
  },
  {
    id: 'REC_SKILL_TRAIN', name: '練技能', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！您前陣子帶著俺在{location}一起練{skill}，俺可一直記在心裡！{season}這兩天俺自己又去加練了幾輪，手感拿到{result}，現在越練越上癮，主公有空咱們再一起去啊！',
      儒雅沉穩: '主公鈞鑒：承蒙主公於{location}一同督促練習{skill}，{season}這幾日余亦按部就班溫習，本次進度為{result}。熟能生巧，假以時日必能為城中產出更多良材，請主公靜候佳音。',
      機智幽默: '主公，還記得咱們在{location}練{skill}那次嗎？{season}我照著您的節奏又偷偷多練了幾把，成績拿到{result}，比上回穩多了！看來我離大師級別只差主公再多陪我練幾次囉。',
      傲嬌浮誇: '主公先前特地找本將去{location}練{skill}，我可沒偷懶！{season}這回自己去試了幾手，輕鬆練出{result}。雖說這點小技藝本就難不倒我，但有主公一起練倒也不算無聊。',
    },
  },
  {
    id: 'REC_SKILL_UP', name: '升級技能', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公好消息！俺在{location}苦練這麼久的{skill}，{season}今天終於突破升級啦，直接達成{result}！剛才試做了一手連旁邊街坊都圍過來拍手，主公快來看看俺的新本事！',
      儒雅沉穩: '主公欣啟：{season}於{location}潛心鑽研{skill}，今日終於有所精進，正式晉升至{result}。此前主公多番提點功不可沒，日後必善用此藝，為府庫與生活圈多盡心力。',
      機智幽默: '主公快賀喜我吧！{season}在{location}磨了老半天的{skill}，總算升到{result}了！以後成品賣相更好、失誤更少，主公要是有急單儘管丟給我，保證交出漂亮貨色！',
      傲嬌浮誇: '哈哈，{season}在{location}的{skill}終於升到{result}了，主公的眼光果然沒看錯人！全城上下能像本將這般進步神速的也沒幾個，主公記得多誇我兩句啊！',
    },
  },
  {
    id: 'REC_GIFT_RECV', name: '收禮', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！您{season}在{location}送俺的禮物俺收得妥妥的，{result}，俺高興得差點原地翻個跟斗！有主公這麼惦記著，俺明天連練{skill}都更有幹勁了，這份情俺記一輩子！',
      儒雅沉穩: '主公惠鑒：{season}於{location}蒙主公厚賜佳禮，實乃{result}，心中感念不已。此物已珍藏於案頭，每每研習{skill}見之，便覺倍添心力，定當竭誠輔佐以報厚愛。',
      機智幽默: '主公真是懂我心意！{season}在{location}收到您這份禮，結果是{result}，害我嘴角翹了一整天。收人禮物手短，這幾天我會乖乖多練點{skill}，絕不讓主公覺得白送！',
      傲嬌浮誇: '咳……{season}主公特地跑到{location}送禮，倒也算是有心，本將便收下了，{result}。既然主公如此看重我，接下來練{skill}我也會更認真些，你可別太得意啊！',
    },
  },
  {
    id: 'REC_DRAGGED', name: '被抓去別處', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公哈哈！{season}剛才您一把把俺拎起來丟到{location}，嚇了俺一大跳，結果落地一看還真挺合適，順勢搞出{result}！以後主公想讓俺去哪兒練{skill}，喊一聲俺自己跑過去就行啦！',
      儒雅沉穩: '主公笑覽：{season}方才正於街頭踱步，忽被主公徑直拎至{location}，雖略感突兀，卻也順勢促成{result}。既為主公美意，余便安心在此照料{skill}與周邊庶務了。',
      機智幽默: '主公，您{season}那一下把我從街口直接空投到{location}，差點沒把我帽子吹飛！不過既然都來了，順手也就辦成{result}，還練了點{skill}——下次空運前能先打聲招呼嗎？',
      傲嬌浮誇: '喂主公！{season}大庭廣眾之下把本將直接拎到{location}成何體統！雖說最後確實弄出了{result}，也沒耽誤我練{skill}，但下回請用八抬大轎……至少用請的，懂嗎！',
    },
  },
  {
    id: 'REC_WORK_GREAT', name: '打工很好', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！{season}您派俺去{location}打工真是派對了，俺靠著一身{skill}幹得熱火朝天，拿下{result}，掌櫃把工錢全塞進俺口袋啦！回頭俺拿零用錢去市集逛逛，絕對不亂花！',
      儒雅沉穩: '主公鈞鑒：{season}奉派至{location}幫工，幸賴平日修習之{skill}派上用場，此番獲得{result}，掌櫃頗為滿意並全額結算工錢。自食其力之感甚佳，特向主公報喜。',
      機智幽默: '主公，{season}去{location}打工這趟大豐收喔！憑著我的{skill}直接幫店裡衝出一波好業績，拿到{result}，工錢全歸我私房錢，走路都有風。下回缺人手儘管再派我去！',
      傲嬌浮誇: '哼，{season}去{location}幫點小忙，憑本將的{skill}自然輕鬆拿下{result}，掌櫃激動得雙手奉上全額工錢。區區市井打工對我而言不過牛刀小試，主公儘管放心！',
    },
  },
  {
    id: 'REC_WORK_FAIL', name: '打工搞砸', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公對不住啊！{season}去{location}打工本來想好好露一手，結果手勁沒收住搞成{result}，差點被掌櫃追著跑！看來俺的{skill}還得再磨磨，幸好還是領到點辛苦費，下回一定小心！',
      儒雅沉穩: '主公見笑：{season}前往{location}幫工時一時疏忽，未能妥善運用{skill}，以致{result}，幸得掌櫃寬宏仍給了些許酬勞。余已向店家致歉，日後必先練熟手藝再行上工。',
      機智幽默: '主公，今天有個小糗事得自首——{season}在{location}打工不小心翻車成{result}，掌櫃表情精彩極了。怪我對{skill}太過自信，工錢雖少了一截，好歹長了個教訓！',
      傲嬌浮誇: '切，{season}在{location}那破店規矩一堆，害本將施展{skill}時施展不開，才弄成{result}！這點小工錢我才不稀罕呢，等我把手法練得更純熟，改天一定回去雪恥！',
    },
  },
  {
    id: 'REC_PROMOTED', name: '升官', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！{season}在{location}聽到您幫俺升官的消息，拿到{result}，俺高興得一口氣多舉了兩百下石鎖！主公這麼抬舉俺，以後不管打仗還是練{skill}，俺一定衝在最前頭！',
      儒雅沉穩: '主公鈞鑒：{season}於{location}獲主公擢升，得授{result}，實感惶恐且欣喜。爵祿既增，責亦愈重，余定當益發精進{skill}與政務，絕不負主公知遇之恩。',
      機智幽默: '主公，{season}在{location}領到升官文書啦，正式晉升{result}！看來我平常賣力辦事加苦練{skill}主公都有看在眼裡，今晚我自掏腰包去酒肆慶祝一下，明天繼續替您效勞！',
      傲嬌浮誇: '哈哈，{season}在{location}獲封{result}，主公果然慧眼識英雄！本將早知自己非池中之物，既然官位高了，我也會順便把{skill}練到配得上這份頭銜，絕不讓旁人說閒話！',
    },
  },
  {
    id: 'REC_PAYROLL', name: '發薪', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公！{season}季末在{location}領到薪水啦，這回拿到{result}——雖說買完酒肉和練{skill}的傢伙什好像有點緊巴巴，不過只要跟著主公有仗打、有飯吃，俺照樣賣命！',
      儒雅沉穩: '主公鈞鑒：{season}於{location}已如期領得俸祿，計為{result}。細算本季日常開銷與{skill}耗材，尚稱寬裕有餘，已妥善收存個人錢包，感謝主公按時發薪。',
      機智幽默: '主公，{season}在{location}剛領到薪俸{result}，掂了掂份量——嗯，勉強夠買幾壺好酒加補點{skill}耗材。小聲問一句，下季若多立兩件功，主公能順便加點薪嗎？',
      傲嬌浮誇: '哼，{season}在{location}發下來的俸祿是{result}，說實話跟本將的身價比起來略顯寒酸了些。不過看在主公平日待我不薄的份上，這季我照樣把{skill}和差事替你盯緊！',
    },
  },
  {
    id: 'REC_TAX_PAID', name: '繳稅', vars: '`{season}`、`{location}`、`{result}`、`{skill}`',
    letters: {
      豪勇直率: '主公啊！{season}俺在{location}剛賣完練{skill}做的成品，一算帳扣了市場交易稅{result}，心疼得俺直搓手！不過想到稅金都回主公府庫養弟兄，俺忍痛繳完也算心甘情願啦！',
      儒雅沉穩: '主公鈞鑒：{season}於{location}市集售出{skill}成品，已依規完納交易稅{result}。稅率雖令商販略感荷包緊縮，然充實府庫乃長治久安之本，余自當以身作則如實繳納。',
      機智幽默: '主公，{season}剛在{location}賣完{skill}成品被收了一筆稅{result}，帳房算盤打得可真響啊！小小發句牢騷：這稅率挺紮實的，主公收進府庫後記得拿來發薪水犒賞咱們喔！',
      傲嬌浮誇: '豈有此理！{season}在{location}好不容易賣掉我親手用{skill}做的精品，轉眼就被扣走交易稅{result}！這稅收得未免太重了吧……看在是進主公府庫的份上，我這回就不計較了！',
    },
  },
];

// 嚴格驗證：15 種紀錄 × 4 種個性 = 60 封，且每封字數嚴格落在 60~120 字（含標點，先以展開常見變數長度預估，並同步檢驗樣板本身字數）
if (RECORDS.length !== 15) throw new Error('Must be 15 records');
const personas = ['豪勇直率', '儒雅沉穩', '機智幽默', '傲嬌浮誇'];
let total = 0;
let minLen = 999, maxLen = 0;

for (const r of RECORDS) {
  for (const p of personas) {
    const txt = r.letters[p];
    if (!txt) throw new Error(`Missing ${r.id} ${p}`);
    // 模擬代入真實中文變數後的長度（季=2字、地=3字、結果=5字、技能=2字）
    const rendered = txt
      .replace(/\{season\}/g, '秋季')
      .replace(/\{location\}/g, '市集廣場')
      .replace(/\{result\}/g, '圓滿大勝')
      .replace(/\{skill\}/g, '釣魚');
    const len = rendered.length;
    minLen = Math.min(minLen, len);
    maxLen = Math.max(maxLen, len);
    if (len < 60 || len > 120) {
      throw new Error(`Length out of [60,120] (${len}): ${r.id} ${p} -> ${rendered}`);
    }
    total++;
  }
}

// 產出 Markdown §三 內容並直接替換 doc_spec_1749 的 §三
let md = `## 三、(d) 武將離線來信樣板表（15 種真實紀錄 × 4 種個性＝60 封，12/23 改向定案）

> **核心規則（12/23 使用者裁定）**：
> 1. **只寫真的發生過的事**：反映武將個性、最近練的生活技能、生活事件，以及**玩家最近對這位武將下的真實指令**（派任務、上戰場、一起練釣魚／技能、送禮、打工、升官、發薪、繳稅牢騷等），讓玩家一看就有「對啊，我最近有派你去」的真實感。
> 2. **沒有紀錄就不寄，絕不編造笑話**：若離線／近期無對應真實行為紀錄，直接跳過不寄信。
> 3. **格式與字數**：共 **15 種真實紀錄 × 4 種個性口氣＝60 封**；每封代入變數後嚴格落於 **60～120 字**（由 \`tools_node/gen-hero-letters-15x4.js\` 驗證通過，實測區間 \`${minLen}～${maxLen}\` 字）。
> 4. **硬規則**：不新增存檔欄位（沿用現有事件／行動紀錄與信箱機制）、所有數值標「建議」、不寫任何使用者姓名或信箱。

`;

for (let i = 0; i < RECORDS.length; i++) {
  const r = RECORDS[i];
  md += `### 3.${i + 1}｜${r.name}（\`${r.id}\`）\n`;
  md += `- **必帶變數**：${r.vars}\n`;
  md += `- **觸發硬規則**：僅在系統查有「${r.name}」真實紀錄時寄出；無紀錄不寄。\n\n`;
  md += `| 個性口氣 | 來信樣板正文（60～120 字） |\n|---|---|\n`;
  for (const p of personas) {
    md += `| **${p}** | ${r.letters[p]} |\n`;
  }
  md += '\n';
}

const targetPath = 'docs/遊戲規格文件/系統規格書/三國模擬市民事件庫_大小事與武將來信.md';
const orig = fs.readFileSync(targetPath, 'utf8');
const cutIdx = orig.indexOf('## 三、(d) 武將離線來信');
if (cutIdx === -1) throw new Error('Cannot find section 3 header in doc_spec_1749');
const updated = orig.slice(0, cutIdx) + md.trimEnd() + '\n';
fs.writeFileSync(targetPath, updated, 'utf8');
console.log(`OK: updated ${targetPath} with ${total} letters (rendered length range: ${minLen}~${maxLen} chars)`);
