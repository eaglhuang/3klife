#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const samplePath = path.join(root, 'data', 'life-core', 'confidante-letters-sample.json');
const outPath = path.join(root, 'data', 'life-core', 'confidante-letters-hybrid-sample.json');

const baseSample = JSON.parse(fs.readFileSync(samplePath, 'utf8'));

function seg(id, textZh, season, mood, trustRange, event, tone, canFollowTones, extra = {}) {
  return { id, textZh, season, mood, trustRange, event, tone, canFollowTones, ...extra };
}

function qSeg(id, textZh, season, mood, trustRange, tone, canFollowTones, choices) {
  return {
    id,
    textZh,
    season,
    mood,
    trustRange,
    event: null,
    tone,
    canFollowTones,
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

const hyyBase = baseSample.characters.find(c => c.characterId === 'huang_yueying');
const ssxBase = baseSample.characters.find(c => c.characterId === 'sun_shangxiang');

const huangYueying = {
  characterId: 'huang_yueying',
  nameZh: '黃月英',
  toneProfile: '冷靜溫潤、愛折騰機關圖紙與算帳、略帶冷幽默（朋友口吻）',
  mainLetters: hyyBase.letters.slice(0, 3),
  dailySegments: {
    opening: [
      seg('seg.hyy.open.01', '早起推開窗，春風把桌角的草圖吹翻了兩頁，順手提筆問你一聲安。', 'spring', 'calm', [0, 100], null, 'gentle', ['start']),
      seg('seg.hyy.open.02', '窗外蟬鳴吵得連算盤珠子都快聽不清了，你那頭還算涼快嗎？', 'summer', 'playful', [0, 100], null, 'dry_humor', ['start']),
      seg('seg.hyy.open.03', '秋涼後屋裡特別適合點燈畫圖，忽然想起好幾天沒收到你的消息了。', 'autumn', 'calm', [0, 100], null, 'gentle', ['start']),
      seg('seg.hyy.open.04', '今早炭盆燒得正暖，我一邊烤手一邊把上回沒說完的話寫給你。', 'winter', 'warm', [0, 100], null, 'gentle', ['start']),
      seg('seg.hyy.open.05', '剛把滿桌木屑掃乾淨，趁著茶還熱，先給你寫張短箋報個平安。', 'any', 'calm', [0, 100], null, 'calm', ['start']),
      seg('seg.hyy.open.06', '今天算帳居然一文都沒對錯，心情難得大好，第一個就想到給你寫信。', 'any', 'happy', [20, 100], null, 'playful', ['start']),
      seg('seg.hyy.open.07', '外頭下起細雨，屋簷滴水滴滴答答的，倒很適合安靜寫兩行字。', 'any', 'calm', [10, 100], null, 'gentle', ['start']),
      seg('seg.hyy.open.08', '這兩天腦袋轉得太快，決定停下來歇半個時辰，順便寫信煩你一下。{smile}', 'any', 'playful', [30, 100], null, 'dry_humor', ['start']),
    ],
    recent: [
      seg('seg.hyy.rec.01', '這季我在改一架省力水車，齒輪咬合總算順了，就是雙手沾滿松香。', 'spring', 'focused', [0, 100], null, 'calm', ['gentle', 'calm', 'dry_humor']),
      seg('seg.hyy.rec.02', '前幾天幫木匠鋪校對一把曲尺，順手畫了張摺疊小凳的圖樣留給他們。', 'any', 'calm', [0, 100], null, 'calm', ['gentle', 'calm', 'playful']),
      seg('seg.hyy.rec.03', '我試著做了盞不會被風吹滅的竹骨燈，目前只燒焦了兩張宣紙。{sweat}', 'any', 'playful', [30, 100], null, 'dry_humor', ['playful', 'dry_humor', 'gentle']),
      seg('seg.hyy.rec.04', '夏天天熱，我折騰出一個靠水流帶動的小風扇，吹起來居然還真涼快。', 'summer', 'happy', [10, 100], null, 'playful', ['dry_humor', 'playful', 'calm']),
      seg('seg.hyy.rec.05', '這陣子幫城裡糧行理了一遍舊帳，發現用分欄記法能省下一半工夫。', 'autumn', 'focused', [0, 100], null, 'calm', ['gentle', 'calm']),
      seg('seg.hyy.rec.06', '冬天手容易僵，我改了個帶銅蓋的暖手小炭籠，畫圖時放桌邊剛好。', 'winter', 'warm', [0, 100], null, 'gentle', ['gentle', 'calm']),
      seg('seg.hyy.rec.07', '昨天拆開一隻舊木鳥想看看裡頭的彈簧，結果裝回去多出兩根木釘。', 'any', 'playful', [20, 100], null, 'dry_humor', ['playful', 'dry_humor', 'calm']),
      seg('seg.hyy.rec.08', '剛抄完半卷工巧雜記，順手在頁邊補了三條自己試出來的小訣竅。', 'any', 'calm', [0, 100], null, 'calm', ['gentle', 'calm']),
    ],
    memory: [
      seg('seg.hyy.mem.01', '聽說你剛忙完「{lastWork}」，手腳這麼俐落，難怪掌櫃們都愛找你幫忙。', 'any', 'warm', [0, 100], 'work', 'gentle', ['calm', 'gentle', 'playful']),
      seg('seg.hyy.mem.02', '你上次送的「{lastGift}」我一直擺在書案左角，每次抬頭都能看到。', 'any', 'happy', [10, 100], 'gift', 'gentle', ['calm', 'gentle', 'dry_humor']),
      seg('seg.hyy.mem.03', '捷報傳回城裡時我正好在磨墨，聽說「{lastBattle}」大勝，真替你高興。', 'any', 'happy', [10, 100], 'battle_win', 'warm', ['calm', 'gentle', 'playful']),
      seg('seg.hyy.mem.04', '聽聞「{lastBattle}」不太順手，勝負本是常事，先把傷與精神養好最要緊。', 'any', 'caring', [10, 100], 'battle_lose', 'gentle', ['calm', 'gentle']),
      seg('seg.hyy.mem.05', '上回「{lastFestival}」街上燈火很亮，我站在廊下看了一會兒，挺難得的。', 'any', 'warm', [10, 100], 'festival', 'gentle', ['gentle', 'calm', 'playful']),
      seg('seg.hyy.mem.06', '算算日子你可有好一陣子沒音訊了，再不寫信，我都要懷疑你搬家了。', 'any', 'teasing', [20, 100], 'neglected', 'dry_humor', ['dry_humor', 'calm', 'playful']),
      seg('seg.hyy.mem.07', '前幾日咱們拌了兩句嘴，回頭想想其實是我太較真，這碗茶算我賠禮。', 'any', 'sincere', [20, 100], 'quarrel', 'gentle', ['calm', 'gentle']),
      seg('seg.hyy.mem.08', '上回「{lastWork}」留下的那點小問題，我順手畫了張簡圖，改天給你參考。', 'any', 'helpful', [15, 100], 'work', 'calm', ['calm', 'dry_humor', 'gentle']),
    ],
    replyPrev: [
      seg('seg.hyy.rep.01', '你上封信的回法挺務實的，我照著試了一遍，果然少走了不少彎路。', 'any', 'happy', [0, 100], null, 'calm', ['gentle', 'calm', 'warm']),
      seg('seg.hyy.rep.02', '看你上回那句玩笑話，我差點把剛泡好的茶噴在圖紙上，真有你的。', 'any', 'playful', [20, 100], null, 'dry_humor', ['dry_humor', 'playful', 'gentle']),
      seg('seg.hyy.rep.03', '上封信你勸我別熬夜，我這兩天真的乖乖早睡了，眼皮總算不跳了。', 'any', 'warm', [15, 100], null, 'gentle', ['gentle', 'calm']),
      seg('seg.hyy.rep.04', '沒想到你也跟我想的一樣，看來咱們看事情的脾氣還真有點合拍。', 'any', 'happy', [25, 100], null, 'warm', ['gentle', 'warm', 'playful']),
      seg('seg.hyy.rep.05', '你上回說得那麼雲淡風輕，害我反倒不好意思繼續替那件小事發愁了。', 'any', 'calm', [10, 100], null, 'gentle', ['gentle', 'calm', 'dry_humor']),
      seg('seg.hyy.rep.06', '我把你上封信裡提的點子記在本子上了，改天動手做個小樣給你看。', 'any', 'focused', [20, 100], null, 'calm', ['calm', 'gentle', 'playful']),
      seg('seg.hyy.rep.07', '你上回那句安慰很管用，比喝三碗苦藥湯還讓人心裡踏實許多。', 'any', 'warm', [25, 100], null, 'gentle', ['gentle', 'warm']),
      seg('seg.hyy.rep.08', '行吧，上封信算你說贏了，下次我一定先打好草稿再跟你爭道理。{wink}', 'any', 'playful', [35, 100], null, 'dry_humor', ['dry_humor', 'playful']),
    ],
    question: [
      qSeg('seg.hyy.q.01', '說起來，你平常理帳或辦事時，是先列清單還是想到哪做到哪？', 'any', 'curious', [0, 40], 'calm', ['calm', 'gentle', 'dry_humor'], [
        ['先列清單才安心', '難怪你做事這麼有條理，改天借我看看你的記法。'],
        ['大致有數就先動手', '行動派也不錯，至少不會像我一樣在草圖上磨半天。'],
      ]),
      qSeg('seg.hyy.q.02', '如果給你半天完全沒事的空檔，你會窩在家睡覺還是出門逛大街？', 'any', 'relaxed', [0, 60], 'gentle', ['gentle', 'calm', 'playful'], [
        ['在家喝茶補眠', '跟我一樣，安安靜靜最能養回精神。'],
        ['去大街轉轉買點心', '那記得幫我看看點心鋪今天有沒有出新口味。'],
      ]),
      qSeg('seg.hyy.q.03', '我打算做個能自動提醒倒茶的小木偶，你覺得會太荒唐嗎？{think}', 'any', 'playful', [30, 100], 'dry_humor', ['dry_humor', 'playful', 'calm'], [
        ['一點也不，做好借我看', '一言為定，第一個成品就擺在你茶桌上試用。{smile}'],
        ['會不會把茶倒到桌上', '……你這提醒很及時，我立刻多加一塊防滑木墊。{sweat}'],
      ]),
      qSeg('seg.hyy.q.04', '你覺得一件好工具，是耐用最要緊，還是看起來順眼最要緊？', 'any', 'curious', [0, 80], 'calm', ['calm', 'gentle'], [
        ['耐用最要緊', '果然是懂行人，華而不實的東西最耽誤工夫。'],
        ['耐用又順眼最好', '要求挺高啊，不過我喜歡這個標準。'],
      ]),
      qSeg('seg.hyy.q.05', '這座城裡哪家店的茶點最合你胃口？改天我順路也去買一包。', 'any', 'warm', [15, 100], 'gentle', ['gentle', 'warm', 'playful'], [
        ['茶館的桂花酥', '我也愛那個，不膩口，配清茶剛好。'],
        ['早點攤的熱燒餅', '剛出爐的最香，下次我也早起去排一回。'],
      ]),
      qSeg('seg.hyy.q.06', '遇到實在算不平的一筆小糊塗帳，你會查到底還是乾脆認了？', 'any', 'playful', [20, 100], 'dry_humor', ['dry_humor', 'calm'], [
        ['查到底，差一文都不行', '哈哈，跟我一模一樣，不查清楚晚上睡不著。'],
        ['小錢就算了，省心', '你這份灑脫我真該學學，省得老跟自己較勁。'],
      ]),
      qSeg('seg.hyy.q.07', '你有沒有哪件舊東西明明用舊了，卻一直捨不得換新的？', 'any', 'warm', [30, 100], 'gentle', ['gentle', 'warm'], [
        ['有一件，用順手了', '順手的東西像老朋友，確實換不掉。'],
        ['壞了就修，修不好才換', '這話聽著真舒服，改天有壞掉的東西拿來我幫你修。'],
      ]),
      qSeg('seg.hyy.q.08', '如果下回咱們一起去茶館坐半個時辰，你想聽我聊機關還是聊街坊趣聞？{smile}', 'any', 'happy', [40, 100], 'playful', ['playful', 'gentle', 'warm'], [
        ['聊機關，聽妳講很有趣', '那我先把圖紙收齊，保證這次講慢一點。{wink}'],
        ['聊街坊趣聞，輕鬆點', '好，我這幾天留心多聽兩段茶館八卦存著。{smile}'],
      ]),
    ],
    closing: [
      seg('seg.hyy.cls.01', '信就寫到這兒，忙歸忙，記得按時吃飯，別把胃餓壞了。', 'any', 'caring', [0, 100], null, 'gentle', ['calm', 'gentle', 'warm']),
      seg('seg.hyy.cls.02', '墨快乾了，等你得空再回我幾句就行，不急。', 'any', 'calm', [0, 100], null, 'calm', ['calm', 'gentle', 'dry_humor']),
      seg('seg.hyy.cls.03', '先去把爐上的水壺提下來，下回見面再慢慢聊。{tea}', 'any', 'warm', [30, 100], null, 'gentle', ['gentle', 'warm', 'playful']),
      seg('seg.hyy.cls.04', '天色不早，早點歇著吧，熬夜這件事有我一個人就夠了。{sweat}', 'any', 'playful', [35, 100], null, 'dry_humor', ['dry_humor', 'playful', 'gentle']),
      seg('seg.hyy.cls.05', '這封字寫得稍微急了點，能看懂就行，保重身子。{smile}', 'any', 'warm', [30, 100], null, 'gentle', ['calm', 'gentle', 'playful']),
      seg('seg.hyy.cls.06', '院裡麻雀又飛來啄米了，我先去轟牠們，回頭見。', 'any', 'playful', [10, 100], null, 'playful', ['playful', 'dry_humor', 'calm']),
      seg('seg.hyy.cls.07', '願你這幾日事事順手，茶永遠是熱的，帳永遠是平的。{sparkle}', 'any', 'happy', [40, 100], null, 'warm', ['warm', 'gentle', 'playful']),
      seg('seg.hyy.cls.08', '回信記得字寫大一點，省得我對著油燈瞇眼睛。{wink}', 'any', 'teasing', [35, 100], null, 'dry_humor', ['dry_humor', 'playful']),
    ],
  },
};

const sunShangxiang = {
  characterId: 'sun_shangxiang',
  nameZh: '孫尚香',
  toneProfile: '爽朗直率、愛練弓與吃零嘴、俏皮活潑（朋友口吻）',
  mainLetters: ssxBase.letters.slice(0, 3),
  dailySegments: {
    opening: [
      seg('seg.ssx.open.01', '春風一吹就坐不住啦，剛在校場跑完兩圈，立刻寫信找你聊聊！', 'spring', 'happy', [0, 100], null, 'lively', ['start']),
      seg('seg.ssx.open.02', '這太陽毒得連馬都不想動，我啃著冰瓜想到你，你那邊沒中暑吧？', 'summer', 'playful', [0, 100], null, 'lively', ['start']),
      seg('seg.ssx.open.03', '秋高氣爽最適合拉弓了！剛射完一壺箭，趁手還熱給你寫幾句。', 'autumn', 'happy', [0, 100], null, 'lively', ['start']),
      seg('seg.ssx.open.04', '外頭冷得直跺腳，我抱著熱栗子窩在廊下，順手給你寫張信暖暖手。', 'winter', 'warm', [0, 100], null, 'warm', ['start']),
      seg('seg.ssx.open.05', '好久沒聽你講城裡新鮮事了，我今天偷溜出書房，先給你報個到！', 'any', 'playful', [0, 100], null, 'playful', ['start']),
      seg('seg.ssx.open.06', '剛把師傅交代的箭數全射完，心情爽快得很，來找你聊兩句解悶！', 'any', 'happy', [10, 100], null, 'lively', ['start']),
      seg('seg.ssx.open.07', '今天府裡安靜得快長草了，再不找個朋友說話，我就要去跟石獅子聊了。', 'any', 'bored', [15, 100], null, 'playful', ['start']),
      seg('seg.ssx.open.08', '猜猜我剛買到什麼好零嘴？先不告訴你，看完這封信再說！{wink}', 'any', 'playful', [30, 100], null, 'playful', ['start']),
    ],
    recent: [
      seg('seg.ssx.rec.01', '這季我換了張硬兩分的新弓，前三天拉得手臂發酸，今天總算聽話了！', 'spring', 'proud', [0, 100], null, 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.rec.02', '昨天跟府裡護衛比試輕功跳矮牆，我贏了半個身位，他臉都紅了。', 'any', 'happy', [10, 100], null, 'playful', ['lively', 'playful']),
      seg('seg.ssx.rec.03', '我哥又想叫我學繡花，我繡了隻鴨子出來，侍女硬說像個大饅頭。{sweat}', 'any', 'playful', [30, 100], null, 'playful', ['playful', 'lively', 'warm']),
      seg('seg.ssx.rec.04', '盛夏校場太曬，我改成清晨五更天去練箭，順便還能搶到第一鍋熱包子！', 'summer', 'happy', [0, 100], null, 'lively', ['lively', 'playful']),
      seg('seg.ssx.rec.05', '最近迷上在馬背上回身射靶，雖然差點把草帽甩飛，但真的超痛快。', 'autumn', 'excited', [15, 100], null, 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.rec.06', '冬天馬蹄容易滑，我只好在院裡練雙環，把屋簷積雪都震下來一排。', 'winter', 'playful', [0, 100], null, 'lively', ['warm', 'lively', 'playful']),
      seg('seg.ssx.rec.07', '前天去街口新開的點心攤試吃糖酥，一口氣買了三包，回府全分完了。', 'any', 'happy', [0, 100], null, 'warm', ['lively', 'playful', 'warm']),
      seg('seg.ssx.rec.08', '剛幫馬廄裡那匹小紅馬刷完毛，牠高興得差點把我袖子啃出個洞。', 'any', 'playful', [10, 100], null, 'playful', ['lively', 'playful', 'warm']),
    ],
    memory: [
      seg('seg.ssx.mem.01', '聽說你剛把「{lastWork}」一口氣做完了？可以啊，動作比我射箭還快！', 'any', 'happy', [0, 100], 'work', 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.mem.02', '你上次送的「{lastGift}」我超喜歡，天天帶在身邊，眼光真不錯！', 'any', 'happy', [10, 100], 'gift', 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.mem.03', '聽說「{lastBattle}」打得漂亮極了！早知道我也跟著去城樓幫你敲鼓助威！', 'any', 'excited', [10, 100], 'battle_win', 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.mem.04', '聽說「{lastBattle}」吃了點虧，別放在心上！練武打仗哪有不摔跤的，下回贏回來！', 'any', 'encouraging', [10, 100], 'battle_lose', 'warm', ['lively', 'warm', 'playful']),
      seg('seg.ssx.mem.05', '上回「{lastFestival}」街上可真熱鬧，我戴著斗笠混在人群裡看了半天雜耍！', 'any', 'happy', [10, 100], 'festival', 'playful', ['lively', 'playful', 'warm']),
      seg('seg.ssx.mem.06', '喂，你都多久沒理我啦？再不回信，下次見面我要罰你請吃兩包栗子！', 'any', 'teasing', [20, 100], 'neglected', 'playful', ['playful', 'lively']),
      seg('seg.ssx.mem.07', '上回跟你吵那兩句其實我早就氣消了，我這脾氣來得快去得也快，別介意啊！', 'any', 'sincere', [20, 100], 'quarrel', 'warm', ['warm', 'lively']),
      seg('seg.ssx.mem.08', '上次你忙「{lastWork}」時看起來累壞了，這陣子記得多吃兩碗飯補回來！', 'any', 'caring', [15, 100], 'work', 'warm', ['warm', 'lively', 'playful']),
    ],
    replyPrev: [
      seg('seg.ssx.rep.01', '你上封信那句話太對我胃口了，我就喜歡跟爽快人聊天！', 'any', 'happy', [0, 100], null, 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.rep.02', '上回你居然敢笑我毛躁，行，這筆帳我記在小本本上了，等著瞧！', 'any', 'teasing', [20, 100], null, 'playful', ['playful', 'lively']),
      seg('seg.ssx.rep.03', '照你上封信說的歇了一天再練弓，手感居然真的變順了，算你厲害！', 'any', 'happy', [15, 100], null, 'warm', ['warm', 'lively']),
      seg('seg.ssx.rep.04', '看你上回回得那麼認真，害我都忍不住坐直了身子多讀了兩遍。', 'any', 'warm', [15, 100], null, 'warm', ['warm', 'lively', 'playful']),
      seg('seg.ssx.rep.05', '哈哈，我就知道你會選那個答案，咱們這默契可不是隨便來的！', 'any', 'happy', [25, 100], null, 'lively', ['lively', 'playful']),
      seg('seg.ssx.rep.06', '你上封信誇得我都有點不好意思了，下次我一定表現得更帥給你看！', 'any', 'proud', [20, 100], null, 'playful', ['playful', 'lively', 'warm']),
      seg('seg.ssx.rep.07', '上回聽完你的建議心裡痛快多了，果然有事就該找朋友直接說開。', 'any', 'warm', [20, 100], null, 'warm', ['warm', 'lively']),
      seg('seg.ssx.rep.08', '好啦好啦，上封信算你過關，這回我再出個更有意思的考考你！{wink}', 'any', 'playful', [35, 100], null, 'playful', ['playful', 'lively']),
    ],
    question: [
      qSeg('seg.ssx.q.01', '問你喔，如果明天突然放你一天大假，你最想拉我去城裡玩什麼？', 'any', 'excited', [0, 60], 'lively', ['lively', 'playful', 'warm'], [
        ['去校場看妳射箭', '太棒了！那我一定挑最難的移動靶露一手給你瞧！'],
        ['從街頭吃到街尾', '這提議一百分！我早就鎖定好三家點心攤了！'],
      ]),
      qSeg('seg.ssx.q.02', '甜的桂花糕跟鹹的肉燒餅，你只能選一樣當下午茶，你選哪個？', 'any', 'playful', [0, 100], 'playful', ['lively', 'playful', 'warm'], [
        ['甜的桂花糕', '有眼光！配熱茶吃簡直停不下來！'],
        ['鹹的肉燒餅', '管飽又香，看來你跟我一樣是實在派！'],
      ]),
      qSeg('seg.ssx.q.03', '你覺得我這匹小紅馬取名叫「追風」好，還是叫「大栗子」好？{wink}', 'any', 'playful', [30, 100], 'playful', ['playful', 'lively'], [
        ['追風，聽起來很威風', '沒錯！騎出去氣勢直接先贏一半！{sparkle}'],
        ['大栗子，聽著挺可愛', '哈哈，牠毛色真的像糖炒栗子，叫大栗子好像也不錯！{smile}'],
      ]),
      qSeg('seg.ssx.q.04', '遇到有人在街上吹牛說自己天下第一，你會拆穿他還是笑著路過？', 'any', 'curious', [10, 80], 'lively', ['lively', 'playful', 'warm'], [
        ['笑著路過，省得麻煩', '你脾氣真好，要是我八成會忍不住約他比三箭。'],
        ['當場出個小題目考考他', '哈哈，這招高明，既解氣又不會真的打起來！'],
      ]),
      qSeg('seg.ssx.q.05', '你平常心情悶的時候，都靠什麼法子讓自己快點高興起來？', 'any', 'caring', [15, 100], 'warm', ['warm', 'lively'], [
        ['吃頓熱呼呼的好飯', '沒錯！沒什麼煩惱是一碗熱湯麵解決不了的！'],
        ['出門吹風走一圈', '下次心情悶就喊我，我陪你去城外騎馬吹風！'],
      ]),
      qSeg('seg.ssx.q.06', '如果我哪天偷偷溜出府找你切磋兩招，你敢不敢接招？', 'any', 'lively', [20, 100], 'lively', ['lively', 'playful'], [
        ['隨時奉陪，別留手', '夠豪氣！那說好了，用木兵器點到為止！'],
        ['先讓妳三招，我怕輸太快', '少裝弱，你身手我又不是沒見過！'],
      ]),
      qSeg('seg.ssx.q.07', '你覺得學一樣新本事，天分比較重要，還是肯天天練比較重要？', 'any', 'curious', [10, 100], 'warm', ['warm', 'lively'], [
        ['肯天天練最實在', '說得對，我箭法也是一箭一箭磨出來的！'],
        ['兩個都有一點最省力', '哈哈，你這回答挺聰明，兩邊都不得罪！'],
      ]),
      qSeg('seg.ssx.q.08', '下回我寫信時在紙角多畫幾個怪表情，你猜不猜得出我在笑還是生氣？{sparkle}', 'any', 'playful', [40, 100], 'playful', ['playful', 'lively', 'warm'], [
        ['肯定猜得出來', '那下回我畫個超難的考考你！{wink}'],
        ['猜錯了算妳請吃糖', '成交！不過你猜對的話我也請你吃栗子！{smile}'],
      ]),
    ],
    closing: [
      seg('seg.ssx.cls.01', '不說啦，師傅在院外喊我收箭了，記得快點回信喔！', 'any', 'lively', [0, 100], null, 'lively', ['lively', 'playful', 'warm']),
      seg('seg.ssx.cls.02', '手上的栗子快涼了，我先開吃啦，下回大街上見！', 'any', 'happy', [0, 100], null, 'playful', ['lively', 'playful', 'warm']),
      seg('seg.ssx.cls.03', '忙完記得多伸伸懶腰，別把自己累垮了，回頭見！{smile}', 'any', 'caring', [30, 100], null, 'warm', ['warm', 'lively', 'playful']),
      seg('seg.ssx.cls.04', '字寫得有點飛，應該看得懂吧？看不懂見面我唸給你聽！{wink}', 'any', 'playful', [35, 100], null, 'playful', ['playful', 'lively']),
      seg('seg.ssx.cls.05', '這幾天風大，出門多加件外衣，別像我上次一樣吹到流鼻水。{sweat}', 'any', 'caring', [30, 100], null, 'warm', ['warm', 'playful', 'lively']),
      seg('seg.ssx.cls.06', '先去給小紅馬加草料了，等你回信來跟我報近況喔！', 'any', 'lively', [0, 100], null, 'lively', ['lively', 'warm', 'playful']),
      seg('seg.ssx.cls.07', '祝你這幾天吃得香、睡得好、事事順心痛快！{sparkle}', 'any', 'happy', [40, 100], null, 'lively', ['lively', 'warm', 'playful']),
      seg('seg.ssx.cls.08', '好了，再寫紙就要滿出來了，下回見面再聊個夠！{wink}', 'any', 'happy', [35, 100], null, 'playful', ['playful', 'lively', 'warm']),
    ],
  },
};

const payload = {
  schema: 'confidante-letters-hybrid.v1',
  note: '紅顏書信混合結構樣本（黃月英、孫尚香）：每人主線前 3 封整封手寫（表情從第 3 封起）＋ 日常信 6 段自由拼接（每段 8 句、15～40 字、含季節/心情/信任區間/事件/語氣/銜接標籤）。表情一律用代號，往事僅用事件欄位代入，朋友口吻不寫愛慕。',
  structure: {
    mainLineTotalPerCharacter: 5,
    mainLineDeliveredInSample: 3,
    dailySegmentOrder: ['opening', 'recent', 'memory', 'replyPrev', 'question', 'closing'],
    memoryEventTypes: ['work', 'gift', 'battle_win', 'battle_lose', 'festival', 'neglected', 'quarrel'],
  },
  emojiTokens: ['{smile}', '{wink}', '{sweat}', '{think}', '{sparkle}', '{tea}'],
  contextVars: ['{lastWork}', '{lastGift}', '{lastBattle}', '{lastFestival}', '{prevReplyLine}'],
  characters: [huangYueying, sunShangxiang],
};

// 確定性驗證：字數 15~40（去除 {token} 後）、零禁詞、每段 >= 8
const errors = [];
for (const ch of payload.characters) {
  if (ch.mainLetters.length < 3) errors.push(`${ch.characterId}: mainLetters < 3`);
  for (const slot of payload.structure.dailySegmentOrder) {
    const list = ch.dailySegments[slot] || [];
    if (list.length < 8) errors.push(`${ch.characterId}.${slot}: count ${list.length} < 8`);
    for (const s of list) {
      const pure = s.textZh.replace(/\{[a-zA-Z0-9_]+\}/g, '');
      if (pure.length < 15 || pure.length > 40) {
        errors.push(`${s.id}: length=${pure.length} out of [15,40] -> ${pure}`);
      }
      if (/\bAI\b|人工智慧|穿越|現代|愛慕|喜歡你/i.test(s.textZh)) {
        errors.push(`${s.id}: forbidden word -> ${s.textZh}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error('VALIDATION FAILED:\n' + errors.join('\n'));
  process.exit(1);
}

fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  outPath,
  characters: payload.characters.length,
  mainLettersTotal: payload.characters.reduce((s, c) => s + c.mainLetters.length, 0),
  dailySegmentsTotal: payload.characters.reduce((s, c) => s + Object.values(c.dailySegments).reduce((a, b) => a + b.length, 0), 0),
  validationErrors: 0,
}, null, 2));
