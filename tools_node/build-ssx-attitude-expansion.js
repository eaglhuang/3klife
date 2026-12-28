#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const filePath = path.join(root, 'data', 'life-core', 'confidante-letters-hybrid-sample.json');
const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

function s(id, attitude, textZh, season = 'any', mood = 'lively', event = null, tone = 'lively') {
  const trustMap = { cold: [0, 20], neutral: [20, 50], friendly: [50, 80], close: [80, 100] };
  return {
    id,
    attitude,
    textZh,
    season,
    mood,
    trustRange: trustMap[attitude],
    event,
    tone,
    canFollowTones: ['start', 'lively', 'playful', 'warm', 'cold'],
  };
}

function q(id, attitude, textZh, choices) {
  const trustMap = { cold: [0, 20], neutral: [20, 50], friendly: [50, 80], close: [80, 100] };
  return {
    id,
    attitude,
    textZh,
    season: 'any',
    mood: attitude === 'cold' ? 'distant' : 'playful',
    trustRange: trustMap[attitude],
    event: null,
    tone: attitude === 'cold' ? 'cold' : 'lively',
    canFollowTones: ['lively', 'playful', 'warm', 'cold'],
    choices: choices.map((c, i) => {
      const cid = String.fromCharCode(97 + i);
      return {
        id: cid,
        choiceKey: `${id}.choice.${cid}`,
        choiceZh: c[0],
        reactKey: `${id}.react.${cid}`,
        reactZh: c[1],
      };
    }),
  };
}

const ssx = data.characters.find(c => c.characterId === 'sun_shangxiang');

ssx.persona5Lines = {
  caresAbout: '在意練箭手感順不順、朋友夠不夠爽快講義氣，以及街口新出爐的零嘴好不好吃。',
  dislikes: '討厭扭扭捏捏藏話、被人當成只能待在屋裡的嬌小姐，還有說到卻做不到。',
  whenHappy: '語氣爽朗跳脫、愛用驚嘆號和俏皮反問，動不動就想約你去校場或逛點心攤。',
  whenAngry: '直接冷下來不再嘻嘻哈哈，字變少、只聊練弓和騎馬，嘴硬但絕不拐彎抹角。',
  alwaysInterestedIn: '騎射切磋、駿馬好弓、大街熱點心、雜耍熱鬧、痛快俐落的江湖趣聞。',
};

ssx.dailySegments = {
  opening: [
    // cold (4)
    s('seg.ssx.open.c1', 'cold', '剛從校場練完箭回來，順手給你回兩句。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.open.c2', 'cold', '這兩天都在忙著調新弓弦，沒什麼閒話可說。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.open.c3', 'cold', '來信看過了，我這頭照常騎馬射靶，一切如常。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.open.c4', 'cold', '外頭風挺大，剛給馬刷完毛，簡單覆你一封。', 'autumn', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.ssx.open.n1', 'neutral', '春風一吹就坐不住啦，剛在校場跑完兩圈，寫信問聲好！', 'spring', 'happy', null, 'lively'),
    s('seg.ssx.open.n2', 'neutral', '秋高氣爽最適合拉弓，剛射完一壺箭，趁手熱給你寫幾句。', 'autumn', 'happy', null, 'lively'),
    s('seg.ssx.open.n3', 'neutral', '剛把師傅交代的箭數全射完，心情挺痛快，來跟你聊兩句。', 'any', 'happy', null, 'lively'),
    s('seg.ssx.open.n4', 'neutral', '外頭冷得直跺腳，抱著熱栗子窩在廊下，順手給你寫張信。', 'winter', 'warm', null, 'warm'),
    // friendly (4)
    s('seg.ssx.open.f1', 'friendly', '這太陽毒得連馬都不想動，啃著冰瓜想到你，你沒中暑吧？', 'summer', 'playful', null, 'lively'),
    s('seg.ssx.open.f2', 'friendly', '好久沒聽你講城裡新鮮事了，我剛偷溜出書房來報個到！', 'any', 'playful', null, 'playful'),
    s('seg.ssx.open.f3', 'friendly', '今天府裡安靜得快長草，再不找你說話，我就要跟石獅子聊了。', 'any', 'bored', null, 'playful'),
    s('seg.ssx.open.f4', 'friendly', '猜猜我剛買到什麼好零嘴？先不告訴你，看完這封信再說！{wink}', 'any', 'playful', null, 'playful'),
    // close (4)
    s('seg.ssx.open.cl1', 'close', '剛買了兩包熱呼呼的糖炒栗子，一邊剝一邊第一個就想到你！{smile}', 'any', 'happy', null, 'lively'),
    s('seg.ssx.open.cl2', 'close', '今天三十箭全中紅心，不跟你炫耀一下我晚上肯定睡不著！{sparkle}', 'any', 'proud', null, 'lively'),
    s('seg.ssx.open.cl3', 'close', '你這兩天有沒有偷懶沒出門？快寫信跟我報備近況！{wink}', 'any', 'playful', null, 'playful'),
    s('seg.ssx.open.cl4', 'close', '街口點心攤飄來桂花香，害我立刻想拉你一起去搶第一鍋！{smile}', 'any', 'happy', null, 'warm'),
  ],
  recent: [
    // cold (4)
    s('seg.ssx.rec.c1', 'cold', '這季換了張硬兩分的新弓，每天都在校場自己磨手感。', 'spring', 'distant', null, 'cold'),
    s('seg.ssx.rec.c2', 'cold', '最近專心練馬背回身射靶，暫時沒空去街上亂晃。', 'autumn', 'distant', null, 'cold'),
    s('seg.ssx.rec.c3', 'cold', '天冷地滑，我就在院裡練雙環，倒也清靜省事。', 'winter', 'distant', null, 'cold'),
    s('seg.ssx.rec.c4', 'cold', '這幾天忙著替小紅馬配新鞍，沒什麼別的雜事。', 'any', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.ssx.rec.n1', 'neutral', '這季換了張硬兩分的新弓，前三天手臂酸，今天總算聽話了！', 'spring', 'proud', null, 'lively'),
    s('seg.ssx.rec.n2', 'neutral', '盛夏校場太曬，我改成五更天練箭，還能搶第一鍋熱包子！', 'summer', 'happy', null, 'lively'),
    s('seg.ssx.rec.n3', 'neutral', '冬天馬蹄滑，我在院裡練雙環，把屋簷積雪震下來一整排。', 'winter', 'playful', null, 'lively'),
    s('seg.ssx.rec.n4', 'neutral', '剛幫馬廄那匹小紅馬刷完毛，牠高興得差點啃破我袖子。', 'any', 'playful', null, 'playful'),
    // friendly (4)
    s('seg.ssx.rec.f1', 'friendly', '昨天跟護衛比試輕功跳矮牆，我贏了半個身位，他臉都紅了。', 'any', 'happy', null, 'playful'),
    s('seg.ssx.rec.f2', 'friendly', '我哥又叫我學繡花，我繡了隻鴨子，侍女硬說像個大饅頭。{sweat}', 'any', 'playful', null, 'playful'),
    s('seg.ssx.rec.f3', 'friendly', '最近迷上馬背回身射靶，差點把草帽甩飛，但真的超痛快！', 'autumn', 'excited', null, 'lively'),
    s('seg.ssx.rec.f4', 'friendly', '前天去點心攤試吃糖酥，一口氣買三包，回府全分完了。', 'any', 'happy', null, 'warm'),
    // close (4)
    s('seg.ssx.rec.cl1', 'close', '今天練完雙環順路買了桂花糕，特地留了一包等見面分你吃！{sparkle}', 'any', 'happy', null, 'warm'),
    s('seg.ssx.rec.cl2', 'close', '小紅馬今天跑得特別快，我差點想直接騎去你院門口敲門！{wink}', 'any', 'excited', null, 'lively'),
    s('seg.ssx.rec.cl3', 'close', '剛學會一招連珠箭，帥得很，下回在校場第一個秀給你看！{sparkle}', 'any', 'proud', null, 'lively'),
    s('seg.ssx.rec.cl4', 'close', '我把上回聽你說的那家燒餅攤找出來了，真的香到停不下來！{smile}', 'any', 'happy', null, 'playful'),
  ],
  memory: [
    // cold (4)
    s('seg.ssx.mem.c1', 'cold', '聽說你把「{lastWork}」做完了，手腳倒是挺快。', 'any', 'distant', 'work', 'cold'),
    s('seg.ssx.mem.c2', 'cold', '「{lastGift}」收到了，多謝你費心。', 'any', 'distant', 'gift', 'cold'),
    s('seg.ssx.mem.c3', 'cold', '你這麼久沒消沒息，看來忙得很，我就不打擾了。', 'any', 'distant', 'neglected', 'cold'),
    s('seg.ssx.mem.c4', 'cold', '前陣子那點不痛快我懶得再提，各自冷靜兩天吧。', 'any', 'distant', 'quarrel', 'cold'),
    // neutral (4)
    s('seg.ssx.mem.n1', 'neutral', '聽說你剛把「{lastWork}」一口氣做完，動作比我射箭還快！', 'any', 'happy', 'work', 'lively'),
    s('seg.ssx.mem.n2', 'neutral', '上次送的「{lastGift}」挺合我心意，我帶在身邊呢。', 'any', 'happy', 'gift', 'lively'),
    s('seg.ssx.mem.n3', 'neutral', '上回「{lastFestival}」街上真熱鬧，我戴斗笠看了半天雜耍！', 'any', 'happy', 'festival', 'playful'),
    s('seg.ssx.mem.n4', 'neutral', '聽說「{lastBattle}」打贏了，挺厲害的嘛！', 'any', 'happy', 'battle_win', 'lively'),
    // friendly (4)
    s('seg.ssx.mem.f1', 'friendly', '「{lastBattle}」打得漂亮極了！早知道我也去城樓幫你敲鼓助威！', 'any', 'excited', 'battle_win', 'lively'),
    s('seg.ssx.mem.f2', 'friendly', '聽說「{lastBattle}」吃了點虧，別放這心上，下回咱們贏回來！', 'any', 'encouraging', 'battle_lose', 'warm'),
    s('seg.ssx.mem.f3', 'friendly', '喂，你都多久沒理我啦？再不回信，罰你請吃兩包熱栗子！', 'any', 'teasing', 'neglected', 'playful'),
    s('seg.ssx.mem.f4', 'friendly', '上次忙「{lastWork}」累壞了吧？這陣子多吃兩碗飯補回來！', 'any', 'caring', 'work', 'warm'),
    // close (4)
    s('seg.ssx.mem.cl1', 'close', '你送的「{lastGift}」我超喜歡，回府就拿去跟侍女炫耀了一圈！{sparkle}', 'any', 'happy', 'gift', 'lively'),
    s('seg.ssx.mem.cl2', 'close', '「{lastBattle}」打得辛苦吧？等你回來我請吃熱湯麵補補氣！{smile}', 'any', 'caring', 'battle_lose', 'warm'),
    s('seg.ssx.mem.cl3', 'close', '上回吵那兩句我早氣消啦，我這脾氣來得快去得快，別介意！{sweat}', 'any', 'sincere', 'quarrel', 'warm'),
    s('seg.ssx.mem.cl4', 'close', '「{lastFestival}」那天太好玩了，下次過節咱們約好一起逛夜市！{wink}', 'any', 'happy', 'festival', 'playful'),
  ],
  replyPrev: [
    // cold (4)
    s('seg.ssx.rep.c1', 'cold', '上封信看過了，你想怎麼辦就怎麼辦吧。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.rep.c2', 'cold', '你上回那話說得太客套，我不愛聽拐彎抹角的。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.rep.c3', 'cold', '知道了，上回提的事先算了，以後再說。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.rep.c4', 'cold', '行吧，既然你這麼覺得，我也懶得跟你爭。', 'any', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.ssx.rep.n1', 'neutral', '你上封信那句話太對我胃口，我就喜歡跟爽快人聊天！', 'any', 'happy', null, 'lively'),
    s('seg.ssx.rep.n2', 'neutral', '照你上回說的歇一天再練弓，手感居然真的變順了！', 'any', 'happy', null, 'warm'),
    s('seg.ssx.rep.n3', 'neutral', '看你上回回得那麼認真，害我都坐直身子多讀了兩遍。', 'any', 'warm', null, 'warm'),
    s('seg.ssx.rep.n4', 'neutral', '上回聽完你的建議心裡痛快多了，有事果然該直接說開。', 'any', 'warm', null, 'warm'),
    // friendly (4)
    s('seg.ssx.rep.f1', 'friendly', '上回你居然敢笑我毛躁，這筆帳我記在小本本上了！', 'any', 'teasing', null, 'playful'),
    s('seg.ssx.rep.f2', 'friendly', '哈哈，我就知道你會選那個答案，咱們這默契真不賴！', 'any', 'happy', null, 'lively'),
    s('seg.ssx.rep.f3', 'friendly', '你上封信誇得我都快飄起來了，下次表現得更帥給你看！', 'any', 'proud', null, 'playful'),
    s('seg.ssx.rep.f4', 'friendly', '好啦，上封信算你過關，這回再出個好玩的考考你！{wink}', 'any', 'playful', null, 'playful'),
    // close (4)
    s('seg.ssx.rep.cl1', 'close', '每次看你回信都忍不住笑出來，跟你說話比吃甜栗子還開心！{smile}', 'any', 'happy', null, 'lively'),
    s('seg.ssx.rep.cl2', 'close', '上回你那麼替我說話，我今天練弓都有使不完的勁！{sparkle}', 'any', 'happy', null, 'lively'),
    s('seg.ssx.rep.cl3', 'close', '你怎麼每次都能猜中我在想什麼，咱們也太有默契了吧！{wink}', 'any', 'playful', null, 'playful'),
    s('seg.ssx.rep.cl4', 'close', '讀完你上封信我就安心多了，有你這朋友真靠譜！{smile}', 'any', 'warm', null, 'warm'),
  ],
  question: [
    // cold (4)
    q('seg.ssx.q.c1', 'cold', '城外校場最近人多不多，你有路過看到嗎？', [
      ['早上人少，挺清靜的', '知道了，那我明早去。'],
      ['這幾天沒經過', '嗯，我自己去看看就是。'],
    ]),
    q('seg.ssx.q.c2', 'cold', '你這陣子若忙，這封信是不是先不用回太長？', [
      ['再忙也會認真回妳', '隨你，別勉強就行。'],
      ['那我簡短報個平安', '行，那我先去練箭了。'],
    ]),
    q('seg.ssx.q.c3', 'cold', '鐵匠鋪新打的那批箭頭，你聽說好不好用嗎？', [
      ['聽說挺結實的', '行，改天我去買一壺試試。'],
      ['沒聽說過', '算了，我自己去試最快。'],
    ]),
    q('seg.ssx.q.c4', 'cold', '街口那家點心攤這幾天有開張嗎？', [
      ['有開，桂花糕還熱著', '知道了，謝啦。'],
      ['這兩天好像歇業', '喔，那白跑一趟就免了。'],
    ]),
    // neutral (4)
    q('seg.ssx.q.n1', 'neutral', '甜的桂花糕跟鹹的肉燒餅，只能選一樣當點心，你選哪個？', [
      ['甜的桂花糕', '有眼光！配熱茶吃簡直停不下來！'],
      ['鹹的肉燒餅', '管飽又香，看來你跟我一樣實在！'],
    ]),
    q('seg.ssx.q.n2', 'neutral', '你覺得學一樣新本事，天分比較重要，還是天天練比較重要？', [
      ['肯天天練最實在', '說得對，我箭法也是一箭一箭磨出來的！'],
      ['兩個都有一點最省力', '哈哈，你這回答挺聰明，兩邊不得罪！'],
    ]),
    q('seg.ssx.q.n3', 'neutral', '遇到有人在街上吹牛天下第一，你會拆穿他還是笑著路過？', [
      ['笑著走開，懶得理他', '你脾氣真好，要是我八成想約他比三箭。'],
      ['出個小題目考考他', '哈哈，這招高明，解氣又不鬧大！'],
    ]),
    q('seg.ssx.q.n4', 'neutral', '你平常心情悶的時候，都靠什麼法子讓自己快點高興起來？', [
      ['吃頓熱呼呼的好飯', '沒錯！沒什麼煩惱是一碗熱麵解決不了的！'],
      ['出門吹風走一圈', '下次喊我，陪你去城外騎馬吹風！'],
    ]),
    // friendly (4)
    q('seg.ssx.q.f1', 'friendly', '如果明天突然放你一天大假，你最想拉我去城裡玩什麼？', [
      ['去校場看妳射箭', '太棒了！我挑最難的移動靶露一手給你瞧！'],
      ['從街頭吃到街尾', '一百分！我早就鎖定好三家點心攤了！'],
    ]),
    q('seg.ssx.q.f2', 'friendly', '你覺得我這匹小紅馬叫「追風」好，還是叫「大栗子」好？{wink}', [
      ['追風，聽起來威風', '沒錯！騎出去氣勢直接先贏一半！{sparkle}'],
      ['大栗子，聽著可愛', '牠毛色真的像糖炒栗子，好像也不錯！{smile}'],
    ]),
    q('seg.ssx.q.f3', 'friendly', '如果我哪天偷溜出府找你切磋兩招，你敢不敢接招？', [
      ['隨時奉陪，別留手', '夠豪氣！說好了，用木兵器點到為止！'],
      ['先讓妳三招怕輸太快', '少裝弱，你身手我又不是沒見過！'],
    ]),
    q('seg.ssx.q.f4', 'friendly', '大街上新來一班耍雜技的，你猜我能不能一次接住五顆木球？{sparkle}', [
      ['以妳的眼力肯定行', '哈哈，那我明天就去買五顆木球練練！{wink}'],
      ['小心砸到自己腦袋', '喂！居然小看我，練成後第一個秀給你看！{sweat}'],
    ]),
    // close (4)
    q('seg.ssx.q.cl1', 'close', '下回我寫信多畫幾個怪表情，你猜不猜得出我在笑還是生氣？{sparkle}', [
      ['肯定猜得出來', '那下回我畫個超難的考考你！{wink}'],
      ['猜錯了算妳請吃糖', '成交！猜對的話我也請你吃熱栗子！{smile}'],
    ]),
    q('seg.ssx.q.cl2', 'close', '我想幫你挑一件趁手的小飾物，你喜歡鮮紅穗子還是素色玉扣？{wink}', [
      ['鮮紅穗子，精神', '太好了，跟你出門遠遠一眼就認得出來！{sparkle}'],
      ['素色玉扣，低調', '行，那我挑塊最溫潤的送你！{smile}'],
    ]),
    q('seg.ssx.q.cl3', 'close', '說真的，我這麼愛拉你到處跑，會不會太吵讓你嫌煩啊？{sweat}', [
      ['一點也不，熱鬧才開心', '這可是你說的，以後不許反悔喔！{sparkle}'],
      ['偶爾會累但挺好玩的', '哈哈，那下次逛一半我請你坐茶館歇腳！{wink}'],
    ]),
    q('seg.ssx.q.cl4', 'close', '等這陣子忙完，咱們去城外跑馬比誰先到山頂，你敢不敢賭一包栗子？{wink}', [
      ['賭就賭，誰怕誰', '夠痛快！輸的人要負責剝殼喔！{sparkle}'],
      ['我慢慢騎看風景就好', '行吧，那我在山頂啃著栗子等你上來！{smile}'],
    ]),
  ],
  closing: [
    // cold (4)
    s('seg.ssx.cls.c1', 'cold', '就這樣，我回校場繼續練箭了。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.cls.c2', 'cold', '沒別的事了，先擱筆。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.cls.c3', 'cold', '馬廄那邊還有事，不聊了。', 'any', 'distant', null, 'cold'),
    s('seg.ssx.cls.c4', 'cold', '話說完了，各自保重吧。', 'any', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.ssx.cls.n1', 'neutral', '不說啦，師傅在院外喊我收箭，記得回信喔！', 'any', 'lively', null, 'lively'),
    s('seg.ssx.cls.n2', 'neutral', '手上栗子快涼了，我先開吃啦，下回大街上見！', 'any', 'happy', null, 'playful'),
    s('seg.ssx.cls.n3', 'neutral', '先去給小紅馬加草料了，等你回信報近況！', 'any', 'lively', null, 'lively'),
    s('seg.ssx.cls.n4', 'neutral', '天晚了早點歇著，明天繼續精神滿滿！', 'any', 'warm', null, 'warm'),
    // friendly (4)
    s('seg.ssx.cls.f1', 'friendly', '忙完記得多伸懶腰，別把自己累垮，回頭見！{smile}', 'any', 'caring', null, 'warm'),
    s('seg.ssx.cls.f2', 'friendly', '字寫得有點飛，看不懂見面我唸給你聽！{wink}', 'any', 'playful', null, 'playful'),
    s('seg.ssx.cls.f3', 'friendly', '這幾天風大，出門加件外衣別吹感冒啦！{sweat}', 'any', 'caring', null, 'warm'),
    s('seg.ssx.cls.f4', 'friendly', '先去擦弓了，下回見面記得帶好消息來！{sparkle}', 'any', 'happy', null, 'lively'),
    // close (4)
    s('seg.ssx.cls.cl1', 'close', '祝你吃得香、睡得好、每天都痛痛快快！{sparkle}', 'any', 'happy', null, 'lively'),
    s('seg.ssx.cls.cl2', 'close', '再寫紙就要滿出來了，下回見面聊個夠！{wink}', 'any', 'happy', null, 'playful'),
    s('seg.ssx.cls.cl3', 'close', '等你回信我再決定明天去哪家攤子，快點寫喔！{smile}', 'any', 'playful', null, 'playful'),
    s('seg.ssx.cls.cl4', 'close', '不管忙什麼都別忘了留半天給我切磋喔，回頭見！{sparkle}', 'any', 'excited', null, 'lively'),
  ],
};

ssx.playerHabits = {
  rule: '普通（neutral）以上態度才使用；冷淡（cold）時不提，僅於 rarely_seen 偶爾嘴硬酸一句。',
  habits: {
    work: [
      s('seg.ssx.hab.work.1', 'neutral', '聽說你這陣子天天在大街幫忙幹活，力氣肯定練大了不少吧！', 'any', 'happy', 'habit_work', 'lively'),
      s('seg.ssx.hab.work.2', 'friendly', '你這麼拼命打工存錢，改天是不是要包下整家點心鋪請客呀？{wink}', 'any', 'playful', 'habit_work', 'playful'),
      s('seg.ssx.hab.work.3', 'close', '幹活歸幹活，累了就喊我陪你去吃碗熱湯麵充充電！{smile}', 'any', 'caring', 'habit_work', 'warm'),
    ],
    battle: [
      s('seg.ssx.hab.bat.1', 'neutral', '這季看你常常帶兵出征，真威風，下回講講戰場趣事給我聽！', 'any', 'excited', 'habit_battle', 'lively'),
      s('seg.ssx.hab.bat.2', 'friendly', '你老往外頭打仗跑，害我每次想約你切磋都撲空啦！{sweat}', 'any', 'playful', 'habit_battle', 'playful'),
      s('seg.ssx.hab.bat.3', 'close', '出征在外千萬留神，平安凱旋回來，我第一個去城門口接風！{sparkle}', 'any', 'caring', 'habit_battle', 'warm'),
    ],
    shop: [
      s('seg.ssx.hab.shop.1', 'neutral', '聽說你天天逛大街，哪家新出的糖酥最好吃，快透點消息！', 'any', 'curious', 'habit_shop', 'playful'),
      s('seg.ssx.hab.shop.2', 'friendly', '你這麼常逛街居然沒叫我一起，下回罰你幫我拎兩包栗子！{wink}', 'any', 'playful', 'habit_shop', 'playful'),
      s('seg.ssx.hab.shop.3', 'close', '整條大街的掌櫃都快成你熟人了吧，下次帶我走秘道撿好貨！{smile}', 'any', 'happy', 'habit_shop', 'lively'),
    ],
    gift: [
      s('seg.ssx.hab.gift.1', 'neutral', '你這人真大方，老記得挑東西送朋友，夠講義氣！', 'any', 'happy', 'habit_gift', 'lively'),
      s('seg.ssx.hab.gift.2', 'friendly', '收你這麼多好東西，我都快不好意思了，下回換我挑厲害的送你！{sparkle}', 'any', 'happy', 'habit_gift', 'lively'),
      s('seg.ssx.hab.gift.3', 'close', '每次拆你送的禮物都像過節一樣開心，你眼光怎麼這麼準啊！{smile}', 'any', 'happy', 'habit_gift', 'warm'),
    ],
    martial: [
      s('seg.ssx.hab.mar.1', 'neutral', '聽說你近來天天練武不偷懶，太好了，咱們改天校場見真章！', 'any', 'excited', 'habit_martial', 'lively'),
      s('seg.ssx.hab.mar.2', 'friendly', '你練這麼勤快，我可得加倍練箭，才不會被你追過去！{wink}', 'any', 'playful', 'habit_martial', 'lively'),
      s('seg.ssx.hab.mar.3', 'close', '練完武記得放鬆肩膀，別硬撐到拉傷，下回咱們一起練！{smile}', 'any', 'caring', 'habit_martial', 'warm'),
    ],
    study: [
      s('seg.ssx.hab.stu.1', 'neutral', '聽說你近來常泡在書鋪裡，讀完有什麼精彩兵書故事講給我聽！', 'any', 'curious', 'habit_study', 'lively'),
      s('seg.ssx.hab.stu.2', 'friendly', '你天天看書不嫌悶呀？看累了就出來跟我看兩箭提提神！{wink}', 'any', 'playful', 'habit_study', 'playful'),
      s('seg.ssx.hab.stu.3', 'close', '讀書也別坐太久，起身活動筋骨，順便買塊甜糕犒賞自己！{smile}', 'any', 'caring', 'habit_study', 'warm'),
    ],
    patrol: [
      s('seg.ssx.hab.pat.1', 'neutral', '聽說你常在城內外巡視，騎馬兜風的感覺是不是超痛快？', 'any', 'happy', 'habit_patrol', 'lively'),
      s('seg.ssx.hab.pat.2', 'friendly', '下回巡城經過城南校場，記得抬頭看一眼，說不定我正在射靶！{sparkle}', 'any', 'playful', 'habit_patrol', 'lively'),
      s('seg.ssx.hab.pat.3', 'close', '常在外面跑巡防辛苦啦，遇上下雨記得找茶館躲躲別淋濕！{smile}', 'any', 'caring', 'habit_patrol', 'warm'),
    ],
    rarely_seen: [
      s('seg.ssx.hab.rare.1', 'cold', '你最近影子都見不著，看來是大忙人，我也懶得多問了。', 'any', 'distant', 'habit_rarely_seen', 'cold'),
      s('seg.ssx.hab.rare.2', 'neutral', '好久沒在街上撞見你了，你是不是偷偷躲在府裡練什麼絕招？', 'any', 'curious', 'habit_rarely_seen', 'playful'),
      s('seg.ssx.hab.rare.3', 'friendly', '再不出來透透氣，小紅馬都要把你的樣子忘光啦！{sweat}', 'any', 'teasing', 'habit_rarely_seen', 'playful'),
    ],
  },
};

ssx.majorEvents = {
  rule: '依重大事件代號觸發；bereavement（親友過世）嚴禁俏皮語氣與任何表情代號。',
  events: {
    major_win: [
      s('seg.ssx.maj.win.1', 'neutral', '聽說「{lastBattle}」大獲全勝，太痛快了！真不愧是你！', 'any', 'excited', 'major_win', 'lively'),
      s('seg.ssx.maj.win.2', 'friendly', '「{lastBattle}」大勝消息一傳開，我高興得在校場多射了十支慶祝箭！{sparkle}', 'any', 'excited', 'major_win', 'lively'),
      s('seg.ssx.maj.win.3', 'close', '打贏這麼場大仗太帥了！等你回城，這頓慶功熱鍋算我的！{smile}', 'any', 'happy', 'major_win', 'warm'),
    ],
    major_lose: [
      s('seg.ssx.maj.lose.1', 'neutral', '聽說「{lastBattle}」沒打順手，別洩氣，勝敗兵家常事！', 'any', 'encouraging', 'major_lose', 'warm'),
      s('seg.ssx.maj.lose.2', 'friendly', '吃一次虧不算輸！把氣養足、弓弦拉緊，下回加倍贏回來！', 'any', 'encouraging', 'major_lose', 'lively'),
      s('seg.ssx.maj.lose.3', 'close', '心裡悶的話別自己扛，出來騎馬跑兩圈，或者找我痛快聊一場！', 'any', 'caring', 'major_lose', 'warm'),
    ],
    lose_city: [
      s('seg.ssx.maj.lc.1', 'neutral', '聽聞「{lastCity}」失守，眼下先保住兄弟們平安最重要！', 'any', 'serious', 'lose_city', 'warm'),
      s('seg.ssx.maj.lc.2', 'friendly', '一時丟了城別灰心，人馬還在、志氣還在，遲早能奪回來！', 'any', 'encouraging', 'lose_city', 'warm'),
      s('seg.ssx.maj.lc.3', 'close', '這陣子一定很累吧，需要幫手跑腿或看哨儘管開口，別客氣！', 'any', 'caring', 'lose_city', 'warm'),
    ],
    gain_city: [
      s('seg.ssx.maj.gc.1', 'neutral', '恭喜拿下「{lastCity}」！聽說城牆又高又寬，真讓人羨慕！', 'any', 'happy', 'gain_city', 'lively'),
      s('seg.ssx.maj.gc.2', 'friendly', '「{lastCity}」到手啦！太威風了，改天我也想騎馬去逛逛新城！{sparkle}', 'any', 'excited', 'gain_city', 'lively'),
      s('seg.ssx.maj.gc.3', 'close', '拿下「{lastCity}」真是大喜事，等你安頓好，咱們一定好好慶祝！{smile}', 'any', 'happy', 'gain_city', 'warm'),
    ],
    marriage: [
      s('seg.ssx.maj.mar.1', 'neutral', '恭喜大喜！祝你成家後熱熱鬧鬧、每天都開開心心！', 'any', 'happy', 'marriage', 'lively'),
      s('seg.ssx.maj.mar.2', 'friendly', '聽說你成婚了，真替你高興！這份大紅賀禮一定得收下！{sparkle}', 'any', 'happy', 'marriage', 'warm'),
      s('seg.ssx.maj.mar.3', 'close', '看見好朋友成家立業太讓人開心啦，以後家裡一定天天笑聲不斷！{smile}', 'any', 'happy', 'marriage', 'warm'),
    ],
    new_child: [
      s('seg.ssx.maj.nc.1', 'neutral', '恭喜府上添丁！祝小傢伙健健康康、長得結實又機靈！', 'any', 'happy', 'new_child', 'lively'),
      s('seg.ssx.maj.nc.2', 'friendly', '家裡添了小成員太棒啦！等他長大一點，我教他拉小木弓！{sparkle}', 'any', 'happy', 'new_child', 'lively'),
      s('seg.ssx.maj.nc.3', 'close', '這下家裡可熱鬧了，照顧小寶貝辛苦啦，記得找空檔好好睡一覺！{smile}', 'any', 'warm', 'new_child', 'warm'),
    ],
    child_enroll: [
      s('seg.ssx.maj.ce.1', 'neutral', '聽說孩子進學府了，太好了，祝他在學府文武雙全！', 'any', 'happy', 'child_enroll', 'lively'),
      s('seg.ssx.maj.ce.2', 'friendly', '孩子轉眼就入學府啦，我替他挑了副輕巧護腕當入學禮！{sparkle}', 'any', 'happy', 'child_enroll', 'warm'),
      s('seg.ssx.maj.ce.3', 'close', '送孩子去學府肯定既驕傲又惦記吧？有空出來騎馬透透氣！{smile}', 'any', 'warm', 'child_enroll', 'warm'),
    ],
    child_graduate: [
      s('seg.ssx.maj.cg.1', 'neutral', '恭喜孩子順利從學府結業！真是太爭氣了！', 'any', 'happy', 'child_graduate', 'lively'),
      s('seg.ssx.maj.cg.2', 'friendly', '孩子學成結業太威風啦！改天帶來校場讓我見識見識身手！{sparkle}', 'any', 'excited', 'child_graduate', 'lively'),
      s('seg.ssx.maj.cg.3', 'close', '看著孩子一路長大到結業，真替你高興，這些年的辛苦全值了！{smile}', 'any', 'warm', 'child_graduate', 'warm'),
    ],
    bereavement: [
      s('seg.ssx.maj.ber.1', 'neutral', '聽聞府上親友離世，心裡很難過，請你節哀，千萬保重身體。', 'any', 'solemn', 'bereavement', 'warm'),
      s('seg.ssx.maj.ber.2', 'friendly', '碰到這種難過的事別硬撐著笑，這幾天好好休息，送故人一程。', 'any', 'solemn', 'bereavement', 'warm'),
      s('seg.ssx.maj.ber.3', 'close', '得知消息我很擔心你，這封信不用急著回，需要人陪著走走就喊我。', 'any', 'solemn', 'bereavement', 'warm'),
    ],
  },
};

ssx.coldLetters = [
  {
    id: 'letter.ssx.cold.01',
    attitude: 'cold',
    bodyZh: '信看過了。我這幾天每天泡在校場練硬弓，忙得很，沒什麼多餘的話想聊。你那頭有正事再說，平常就不用特意寫信來了。',
  },
  {
    id: 'letter.ssx.cold.02',
    attitude: 'cold',
    bodyZh: '剛給小紅馬跑完十里路，累了，簡單回你一句。我這人說話直，不合拍的時候就不必勉強客套，各自忙各自的吧。',
  },
  {
    id: 'letter.ssx.cold.03',
    attitude: 'cold',
    bodyZh: '來函收到。這陣子我專心練馬背射靶，哪兒也沒去。既然彼此想法不同，多說也無益，就先這樣。',
  },
  {
    id: 'letter.ssx.cold.04',
    attitude: 'cold',
    bodyZh: '天涼了，我在院裡練雙環熱身，沒工夫出門逛大街。你的近況我知道了，不用急著回這封信。',
  },
  {
    id: 'letter.ssx.cold.05',
    attitude: 'cold',
    bodyZh: '前幾天剛換了新弓弦，手感還沒磨順，整天都在盯靶子。閒話改日再說，就此擱筆。',
  },
  {
    id: 'letter.ssx.cold.06',
    attitude: 'cold',
    bodyZh: '收到了。我這頭一切照舊，練武、騎馬、吃飯睡覺。沒別的要緊事就不多寫了，保重。',
  },
];

ssx.reconcileLetters = [
  {
    id: 'letter.ssx.recn.01',
    trigger: 'after_apology',
    bodyZh: '行啦行啦，看你這麼爽快認錯，我那點氣早就煙消雲散了！我這人本來就不記仇，只是先前氣你悶著不說話。既然講開了就翻頁，下回見面請我吃包熱栗子就算扯平！{wink}',
  },
  {
    id: 'letter.ssx.recn.02',
    trigger: 'after_gift',
    bodyZh: '你送來的「{lastGift}」我拆開看了，哼，眼光還是這麼準，算你會哄人開心！先前我態度太衝也有不對，跟你道聲歉。好啦，咱們和好如初，改天校場見！{sparkle}',
  },
  {
    id: 'letter.ssx.recn.03',
    trigger: 'after_apology_or_gift',
    bodyZh: '收到你這封信我一下就笑出來了，其實這幾天沒跟你聊天我也悶得慌。朋友間拌兩句嘴算什麼，說開了就沒事！明天練完箭我帶桂花糕去賠你一塊！{smile}',
  },
];

// 確定性驗證孫尚香所有增補規格＋與黃月英 0 句重複
const errors = [];
const slots = ['opening', 'recent', 'memory', 'replyPrev', 'question', 'closing'];
const attitudes = ['cold', 'neutral', 'friendly', 'close'];

const hyy = data.characters.find(c => c.characterId === 'huang_yueying');
const hyyTexts = new Set();
for (const sl of slots) for (const x of hyy.dailySegments[sl]) hyyTexts.add(x.textZh);

for (const sl of slots) {
  const list = ssx.dailySegments[sl] || [];
  if (list.length < 16) errors.push(`ssx.${sl} total ${list.length} < 16`);
  for (const att of attitudes) {
    const cnt = list.filter(x => x.attitude === att).length;
    if (cnt < 4) errors.push(`ssx.${sl}.${att} count ${cnt} < 4`);
  }
  for (const item of list) {
    if (hyyTexts.has(item.textZh)) errors.push(`duplicate with hyy: ${item.id}`);
    if (/\bAI\b|人工智慧|穿越|現代|愛慕|喜歡你/i.test(item.textZh)) errors.push(`forbidden in ${item.id}`);
  }
}

for (const [hk, hlist] of Object.entries(ssx.playerHabits.habits)) {
  if (hlist.length < 3) errors.push(`habit.${hk} count ${hlist.length} < 3`);
}
for (const [mk, mlist] of Object.entries(ssx.majorEvents.events)) {
  if (mlist.length < 3) errors.push(`major.${mk} count ${mlist.length} < 3`);
  if (mk === 'bereavement') {
    for (const item of mlist) {
      if (/\{[a-zA-Z0-9_]+\}/.test(item.textZh)) errors.push(`bereavement must have 0 emoji/token: ${item.id}`);
    }
  }
}
if (ssx.coldLetters.length !== 6) errors.push(`coldLetters ${ssx.coldLetters.length} !== 6`);
if (ssx.reconcileLetters.length !== 3) errors.push(`reconcileLetters ${ssx.reconcileLetters.length} !== 3`);

if (errors.length > 0) {
  console.error('VALIDATION FAILED:\n' + errors.join('\n'));
  process.exit(1);
}

fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  character: 'sun_shangxiang',
  dailySegments: slots.reduce((s, k) => s + ssx.dailySegments[k].length, 0),
  playerHabits: Object.values(ssx.playerHabits.habits).reduce((s, a) => s + a.length, 0),
  majorEvents: Object.values(ssx.majorEvents.events).reduce((s, a) => s + a.length, 0),
  coldLetters: ssx.coldLetters.length,
  reconcileLetters: ssx.reconcileLetters.length,
  validationErrors: 0,
}, null, 2));
