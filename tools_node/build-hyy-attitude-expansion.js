#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const filePath = path.join(root, 'data', 'life-core', 'confidante-letters-hybrid-sample.json');
const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

function s(id, attitude, textZh, season = 'any', mood = 'calm', event = null, tone = 'calm') {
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
    canFollowTones: ['start', 'calm', 'gentle', 'dry_humor', 'playful', 'cold'],
  };
}

function q(id, attitude, textZh, choices) {
  const trustMap = { cold: [0, 20], neutral: [20, 50], friendly: [50, 80], close: [80, 100] };
  return {
    id,
    attitude,
    textZh,
    season: 'any',
    mood: attitude === 'cold' ? 'distant' : 'curious',
    trustRange: trustMap[attitude],
    event: null,
    tone: attitude === 'cold' ? 'cold' : 'calm',
    canFollowTones: ['calm', 'gentle', 'dry_humor', 'playful', 'cold'],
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

const hyy = data.characters.find(c => c.characterId === 'huang_yueying');

hyy.persona5Lines = {
  caresAbout: '在意工具順不順手、帳目平不平，以及朋友有沒有按時吃飯顧好身子。',
  dislikes: '討厭敷衍了事、光說大話不做事，還有白白浪費好木料與好時間。',
  whenHappy: '語氣輕快帶點冷幽默，會主動分享剛做成的小機關，順手畫個小表情。',
  whenAngry: '不罵人也不囉嗦，變得極簡短客氣，只提自己手邊的圖紙與木工。',
  alwaysInterestedIn: '巧工機關、省力農具、帳本理財、實用小發明、街坊老木匠的手藝。',
};

hyy.dailySegments = {
  opening: [
    // cold (4)
    s('seg.hyy.open.c1', 'cold', '近來工坊事忙，抽空回你兩行字，省得失了禮數。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.open.c2', 'cold', '桌上的圖紙堆得比茶壺還高，這封信就長話短說了。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.open.c3', 'cold', '收悉來函，我這頭一切如常，手邊正趕著校對木尺。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.open.c4', 'cold', '外頭天色轉涼，我正忙著修水車齒輪，順手覆信一紙。', 'autumn', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.hyy.open.n1', 'neutral', '早起推開窗，春風把桌角草圖吹翻了兩頁，順手提筆問安。', 'spring', 'calm', null, 'calm'),
    s('seg.hyy.open.n2', 'neutral', '剛把滿桌木屑掃乾淨，趁著茶還熱，寫張短箋報個平安。', 'any', 'calm', null, 'calm'),
    s('seg.hyy.open.n3', 'neutral', '秋涼後屋裡特別適合點燈畫圖，想起有陣子沒通消息了。', 'autumn', 'calm', null, 'gentle'),
    s('seg.hyy.open.n4', 'neutral', '外頭下起細雨，屋簷滴水滴滴答答的，倒適合寫兩行字。', 'any', 'calm', null, 'gentle'),
    // friendly (4)
    s('seg.hyy.open.f1', 'friendly', '窗外蟬鳴吵得連算盤珠子都快聽不清，你那頭還涼快嗎？', 'summer', 'playful', null, 'dry_humor'),
    s('seg.hyy.open.f2', 'friendly', '今天算帳一文都沒對錯，心情大好，第一個就想到給你寫信。', 'any', 'happy', null, 'playful'),
    s('seg.hyy.open.f3', 'friendly', '今早炭盆燒得正暖，我一邊烤手一邊把想跟你說的話寫下來。', 'winter', 'warm', null, 'gentle'),
    s('seg.hyy.open.f4', 'friendly', '剛泡好一壺新茶，忽然好奇你這兩天又在城裡忙些什麼。{tea}', 'any', 'warm', null, 'gentle'),
    // close (4)
    s('seg.hyy.open.cl1', 'close', '這兩天腦袋轉得太快，決定歇半個時辰，順便寫信煩你一下。{smile}', 'any', 'playful', null, 'dry_humor'),
    s('seg.hyy.open.cl2', 'close', '剛畫完一張新圖，第一個想拿去獻寶的人還是你，先寫信預告。{wink}', 'any', 'happy', null, 'playful'),
    s('seg.hyy.open.cl3', 'close', '你那頭最近順不順手？我一聽見街上熱鬧，就猜你八成又在忙。{smile}', 'any', 'warm', null, 'gentle'),
    s('seg.hyy.open.cl4', 'close', '桌上茶壺剛響，我一邊等水開一邊琢磨你今天有沒有按時吃飯。{tea}', 'any', 'caring', null, 'gentle'),
  ],
  recent: [
    // cold (4)
    s('seg.hyy.rec.c1', 'cold', '這幾日專心改一架省力水車，暫時沒工夫出門應酬。', 'spring', 'distant', null, 'cold'),
    s('seg.hyy.rec.c2', 'cold', '手頭那批曲尺還沒校完，白天黑夜都待在工坊裡。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.rec.c3', 'cold', '糧行舊帳挺繁瑣，我打算這陣子都靜下心慢慢理完。', 'autumn', 'distant', null, 'cold'),
    s('seg.hyy.rec.c4', 'cold', '天冷正好在屋裡抄工巧雜記，倒也清靜，沒什麼雜事。', 'winter', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.hyy.rec.n1', 'neutral', '前幾天幫木匠鋪校對曲尺，順手畫了張摺疊小凳的圖樣。', 'any', 'calm', null, 'calm'),
    s('seg.hyy.rec.n2', 'neutral', '這季在改一架省力水車，齒輪咬合總算順了，就是滿手松香。', 'spring', 'focused', null, 'calm'),
    s('seg.hyy.rec.n3', 'neutral', '剛抄完半卷工巧雜記，在頁邊補了三條自己試出來的小訣竅。', 'any', 'calm', null, 'calm'),
    s('seg.hyy.rec.n4', 'neutral', '冬天手僵，我改了個帶銅蓋的暖手小炭籠，畫圖時放桌邊剛好。', 'winter', 'warm', null, 'gentle'),
    // friendly (4)
    s('seg.hyy.rec.f1', 'friendly', '夏天天熱，我折騰出個靠水流帶動的小風扇，吹起來還真涼快。', 'summer', 'happy', null, 'playful'),
    s('seg.hyy.rec.f2', 'friendly', '昨天拆開一隻舊木鳥看裡頭的彈簧，結果裝回去多出兩根木釘。', 'any', 'playful', null, 'dry_humor'),
    s('seg.hyy.rec.f3', 'friendly', '我幫糧行試了分欄記帳法，省下一半工夫，改天也教你這招。', 'autumn', 'happy', null, 'calm'),
    s('seg.hyy.rec.f4', 'friendly', '前幾天試做擋風提燈，目前只燒焦了兩張宣紙，算進步很快。{sweat}', 'any', 'playful', null, 'dry_humor'),
    // close (4)
    s('seg.hyy.rec.cl1', 'close', '我照你上次提的點子改了茶壺把手，現在倒茶再也不燙手啦。{smile}', 'any', 'happy', null, 'playful'),
    s('seg.hyy.rec.cl2', 'close', '剛做成一隻會自己點頭的小木鳥，留著等你來院裡坐時給你看。{sparkle}', 'any', 'happy', null, 'playful'),
    s('seg.hyy.rec.cl3', 'close', '今天幫木匠鋪看料時，順手挑了塊好楠木，想替你做個鎮紙。{wink}', 'any', 'warm', null, 'gentle'),
    s('seg.hyy.rec.cl4', 'close', '算盤珠子剛上完油，撥起來清脆得很，你哪天有空來對對帳？{smile}', 'any', 'playful', null, 'dry_humor'),
  ],
  memory: [
    // cold (4)
    s('seg.hyy.mem.c1', 'cold', '聽說你忙完了「{lastWork}」，有事忙總是好的。', 'any', 'distant', 'work', 'cold'),
    s('seg.hyy.mem.c2', 'cold', '「{lastGift}」我收下了，已放進櫃子裡收好，多謝費心。', 'any', 'distant', 'gift', 'cold'),
    s('seg.hyy.mem.c3', 'cold', '算算日子你也挺久沒音訊，各忙各的倒也省事。', 'any', 'distant', 'neglected', 'cold'),
    s('seg.hyy.mem.c4', 'cold', '前幾日那點不愉快就不提了，我這陣子只想專心畫圖。', 'any', 'distant', 'quarrel', 'cold'),
    // neutral (4)
    s('seg.hyy.mem.n1', 'neutral', '聽說你剛忙完「{lastWork}」，手腳挺俐落，難怪掌櫃愛找你。', 'any', 'calm', 'work', 'calm'),
    s('seg.hyy.mem.n2', 'neutral', '你上次送的「{lastGift}」挺實用的，我擺在書案左角。', 'any', 'calm', 'gift', 'gentle'),
    s('seg.hyy.mem.n3', 'neutral', '上回「{lastFestival}」街上燈火很亮，我在廊下看了一會兒。', 'any', 'warm', 'festival', 'gentle'),
    s('seg.hyy.mem.n4', 'neutral', '「{lastBattle}」的消息傳回城裡了，看來你這陣子沒少費心。', 'any', 'calm', 'battle_win', 'calm'),
    // friendly (4)
    s('seg.hyy.mem.f1', 'friendly', '捷報傳回時我正好在磨墨，聽說「{lastBattle}」大勝，真替你高興。', 'any', 'happy', 'battle_win', 'warm'),
    s('seg.hyy.mem.f2', 'friendly', '聽聞「{lastBattle}」不太順手，勝負本是常事，先把身子養好要緊。', 'any', 'caring', 'battle_lose', 'gentle'),
    s('seg.hyy.mem.f3', 'friendly', '上回「{lastWork}」留下的小難題，我順手畫了張簡圖給你參考。', 'any', 'helpful', 'work', 'calm'),
    s('seg.hyy.mem.f4', 'friendly', '你好一陣子沒寫信來，我差點以為你忙到把筆墨放哪都忘了。{sweat}', 'any', 'teasing', 'neglected', 'dry_humor'),
    // close (4)
    s('seg.hyy.mem.cl1', 'close', '你送的「{lastGift}」我天天用得上，你挑東西比我的尺還準。{wink}', 'any', 'happy', 'gift', 'playful'),
    s('seg.hyy.mem.cl2', 'close', '「{lastBattle}」打得辛苦吧？等你回城，我備好熱茶聽你慢慢說。{tea}', 'any', 'caring', 'battle_lose', 'gentle'),
    s('seg.hyy.mem.cl3', 'close', '前幾日拌嘴其實是我太較真，這壺新茶算我賠禮，別生氣啦。{sweat}', 'any', 'sincere', 'quarrel', 'gentle'),
    s('seg.hyy.mem.cl4', 'close', '「{lastFestival}」那天街上真熱鬧，下回咱們早點約好一起逛逛。{smile}', 'any', 'happy', 'festival', 'warm'),
  ],
  replyPrev: [
    // cold (4)
    s('seg.hyy.rep.c1', 'cold', '你上封信的說法我知道了，各有各的看法，不必勉強。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.rep.c2', 'cold', '上回提的事先擱著吧，等我把手邊圖紙畫完再說。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.rep.c3', 'cold', '來信看過了，既然你心裡有數，我就不多嘴給建議了。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.rep.c4', 'cold', '上封信的回法挺客氣，我也照樣回你一句順心便是。', 'any', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.hyy.rep.n1', 'neutral', '你上封信的回法挺務實，我照著試了一遍，少走不少彎路。', 'any', 'calm', null, 'calm'),
    s('seg.hyy.rep.n2', 'neutral', '你上回說得那麼雲淡風輕，害我反倒不好意思繼續發愁了。', 'any', 'calm', null, 'gentle'),
    s('seg.hyy.rep.n3', 'neutral', '我把你上封信提的點子記在本子上了，有空試做個小樣。', 'any', 'focused', null, 'calm'),
    s('seg.hyy.rep.n4', 'neutral', '上回你勸我別熬夜，這兩天我乖乖早睡，眼皮總算不跳了。', 'any', 'warm', null, 'gentle'),
    // friendly (4)
    s('seg.hyy.rep.f1', 'friendly', '看你上回那句玩笑，我差點把剛泡好的茶噴在圖紙上。', 'any', 'playful', null, 'dry_humor'),
    s('seg.hyy.rep.f2', 'friendly', '沒想到你也跟我想的一樣，看來咱們看事情的脾氣挺合拍。', 'any', 'happy', null, 'warm'),
    s('seg.hyy.rep.f3', 'friendly', '你上回那句安慰很管用，比喝三碗苦藥湯還讓人踏實許多。', 'any', 'warm', null, 'gentle'),
    s('seg.hyy.rep.f4', 'friendly', '行吧，上封信算你說贏了，下次我一定先打草稿再跟你爭。{wink}', 'any', 'playful', null, 'dry_humor'),
    // close (4)
    s('seg.hyy.rep.cl1', 'close', '你上封信每句都說到我心坎裡，跟你寫信比算平一本大帳還痛快。{smile}', 'any', 'happy', null, 'warm'),
    s('seg.hyy.rep.cl2', 'close', '看你上回那麼護著我的點子，我連夜把機關又改精細了兩分。{sparkle}', 'any', 'happy', null, 'playful'),
    s('seg.hyy.rep.cl3', 'close', '每次讀完你的回信，我這頭卡住的圖紙好像也跟著通氣了。{smile}', 'any', 'warm', null, 'gentle'),
    s('seg.hyy.rep.cl4', 'close', '你上回那句吐槽我笑了一整晚，改天見面換我考你三道機關題。{wink}', 'any', 'playful', null, 'dry_humor'),
  ],
  question: [
    // cold (4)
    q('seg.hyy.q.c1', 'cold', '手邊圖紙正缺一塊平直木板，你若路過木匠鋪可知道行情？', [
      ['我幫妳去問問看', '不必特意跑一趟，順路的話再說吧。'],
      ['最近木料略貴', '知道了，那我先用舊料頂著。'],
    ]),
    q('seg.hyy.q.c2', 'cold', '你這陣子若沒要緊事，應該不會特意往工坊這邊繞吧？', [
      ['有空還是想找妳聊聊', '工坊裡木屑多，怕弄髒你衣裳。'],
      ['不打擾妳專心畫圖', '多謝體諒，等我忙完再說。'],
    ]),
    q('seg.hyy.q.c3', 'cold', '城裡最近茶葉漲了幾文，你平常有在留心市價嗎？', [
      ['有在記帳，漲幅不大', '嗯，我這邊帳本也是這麼記的。'],
      ['茶葉行情我沒多留心', '各有各的過法，倒也無妨。'],
    ]),
    q('seg.hyy.q.c4', 'cold', '這批舊農具的修法你可有意見，還是照舊就行？', [
      ['照妳的圖紙改最穩妥', '好，那就按我的法子辦。'],
      ['先沿用舊法修補即可', '行，照舊確實最省力。'],
    ]),
    // neutral (4)
    q('seg.hyy.q.n1', 'neutral', '說起來，你平常理帳或辦事，是先列清單還是想到哪做到哪？', [
      ['先列清單才安心', '難怪你做事這麼有條理，改天借我看看。'],
      ['大致有數就先動手', '行動派也不錯，至少不磨蹭。'],
    ]),
    q('seg.hyy.q.n2', 'neutral', '你覺得一件好工具，是耐用最要緊，還是看起來順眼最要緊？', [
      ['耐用最要緊', '果然是懂行人，華而不實最耽誤工夫。'],
      ['耐用又順眼最好', '要求挺高啊，不過我喜歡這標準。'],
    ]),
    q('seg.hyy.q.n3', 'neutral', '如果給你半天完全沒事的空檔，你會窩在家還是出門逛大街？', [
      ['在家喝茶補眠', '跟我一樣，安安靜靜最養精神。'],
      ['去大街買點心', '那記得幫我看看點心鋪出新口味沒。'],
    ]),
    q('seg.hyy.q.n4', 'neutral', '遇到實在算不平的一筆小糊塗帳，你會查到底還是乾脆認了？', [
      ['查到底，差一文都不行', '跟我一模一樣，不查清晚上睡不著。'],
      ['小錢就算了，省心', '你這份灑脫我真該學學。'],
    ]),
    // friendly (4)
    q('seg.hyy.q.f1', 'friendly', '我打算做個能自動提醒倒茶的小木偶，你覺得會太荒唐嗎？{think}', [
      ['一點也不，做好借我看', '一言為定，第一個成品擺你茶桌上試。{smile}'],
      ['會不會把茶倒到桌上', '提醒得很及時，我立刻加防滑木墊。{sweat}'],
    ]),
    q('seg.hyy.q.f2', 'friendly', '這座城裡哪家店的茶點最合你胃口？改天我順路也去買一包。', [
      ['茶館的清甜綠豆糕', '我也愛那個，不膩口，配清茶剛好。'],
      ['茶館的椒鹽芝麻酥', '剛出爐最香，下次我也早起去買。'],
    ]),
    q('seg.hyy.q.f3', 'friendly', '你有沒有哪件舊東西明明用舊了，卻一直捨不得換新的？', [
      ['有一件，用順手了', '順手的東西像老朋友，確實換不掉。'],
      ['壞了就修，不輕易換', '改天有壞掉的東西拿來我幫你修。'],
    ]),
    q('seg.hyy.q.f4', 'friendly', '如果我教你兩招省力打結法，你最想拿去綁糧袋還是綁書卷？{smile}', [
      ['綁糧袋，最實用', '好，下回見面帶根麻繩現場示範。{smile}'],
      ['綁書卷，整齊好看', '那我教你一種一拉就開的活結。{wink}'],
    ]),
    // close (4)
    q('seg.hyy.q.cl1', 'close', '下回咱們去茶館坐半個時辰，你想聽我聊機關還是聊街坊趣聞？{smile}', [
      ['聊機關，聽妳講很有趣', '那我先把圖紙收齊，保證講慢點。{wink}'],
      ['聊街坊趣聞，輕鬆點', '好，我這幾天多聽兩段茶館趣聞存著。{smile}'],
    ]),
    q('seg.hyy.q.cl2', 'close', '我想替你做件順手的小木器，你最近最缺書架、茶盤還是鎮紙？{think}', [
      ['缺個趁手的茶盤', '收到，我挑塊木紋最漂亮的楠木做。{sparkle}'],
      ['妳挑什麼我都喜歡', '少偷懶，那我按自己的眼光做了喔。{wink}'],
    ]),
    q('seg.hyy.q.cl3', 'close', '你說實話，跟我這愛折騰木頭的人當朋友，會不會覺得我太怪？{sweat}', [
      ['一點也不，特別有意思', '聽你這麼說，我又敢畫下一張怪圖了。{sparkle}'],
      ['有點怪，但我就喜歡這點', '哈哈，這算誇獎吧，我照單全收了。{wink}'],
    ]),
    q('seg.hyy.q.cl4', 'close', '如果哪天咱們都忙完手頭大事，你最想先去哪裡喘口氣？{tea}', [
      ['找處安靜山坡吹風喝茶', '那我帶上自己改的擋風茶爐一起去。{smile}'],
      ['逛完大街每一家老店', '行，我負責幫你提點心跟算帳。{wink}'],
    ]),
  ],
  closing: [
    // cold (4)
    s('seg.hyy.cls.c1', 'cold', '工坊裡還有活要趕，就寫到這裡，各自保重。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.cls.c2', 'cold', '墨快乾了，沒什麼要緊事不必急著回信。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.cls.c3', 'cold', '天色晚了，我先收圖紙，就此擱筆。', 'any', 'distant', null, 'cold'),
    s('seg.hyy.cls.c4', 'cold', '話已說完，祝你萬事順遂，不送。', 'any', 'distant', null, 'cold'),
    // neutral (4)
    s('seg.hyy.cls.n1', 'neutral', '信就寫到這兒，忙歸忙，記得按時吃飯別餓著。', 'any', 'caring', null, 'gentle'),
    s('seg.hyy.cls.n2', 'neutral', '墨快乾了，等你得空再回我幾句就行，不急。', 'any', 'calm', null, 'calm'),
    s('seg.hyy.cls.n3', 'neutral', '院裡麻雀又飛來啄米了，我先去轟牠們，回頭見。', 'any', 'playful', null, 'playful'),
    s('seg.hyy.cls.n4', 'neutral', '天涼注意添衣，下回有新圖紙再拿給你瞧瞧。', 'any', 'warm', null, 'gentle'),
    // friendly (4)
    s('seg.hyy.cls.f1', 'friendly', '先去把爐上的水壺提下來，下回見面再慢慢聊。{tea}', 'any', 'warm', null, 'gentle'),
    s('seg.hyy.cls.f2', 'friendly', '早點歇著吧，熬夜這件事有我一個人就夠了。{sweat}', 'any', 'playful', null, 'dry_humor'),
    s('seg.hyy.cls.f3', 'friendly', '這封字寫得稍微急了點，能看懂就行，保重身子。{smile}', 'any', 'warm', null, 'gentle'),
    s('seg.hyy.cls.f4', 'friendly', '回信記得字寫大一點，省得我對著油燈瞇眼睛。{wink}', 'any', 'teasing', null, 'dry_humor'),
    // close (4)
    s('seg.hyy.cls.cl1', 'close', '願你這幾日事事順手，茶永遠是熱的，帳永遠是平的。{sparkle}', 'any', 'happy', null, 'warm'),
    s('seg.hyy.cls.cl2', 'close', '等你回信我再決定下一張圖畫什麼，可別讓我等太久喔。{wink}', 'any', 'playful', null, 'playful'),
    s('seg.hyy.cls.cl3', 'close', '外頭風大，回府記得先喝口熱湯，有空來院裡坐坐。{tea}', 'any', 'caring', null, 'gentle'),
    s('seg.hyy.cls.cl4', 'close', '好啦，不耽誤你正事，等你忙完咱們茶館見！{smile}', 'any', 'happy', null, 'warm'),
  ],
};

hyy.playerHabits = {
  rule: '普通（neutral）以上態度才使用；冷淡（cold）時不提，僅於 rarely_seen 偶爾冷酸一句。',
  habits: {
    work: [
      s('seg.hyy.hab.work.1', 'neutral', '聽說你這陣子常在大街幫工，手腳這麼勤快，帳本肯定很漂亮。', 'any', 'calm', 'habit_work', 'calm'),
      s('seg.hyy.hab.work.2', 'friendly', '老聽掌櫃誇你幹活俐落，你該不會把整條街的零活都包了吧？{smile}', 'any', 'playful', 'habit_work', 'dry_humor'),
      s('seg.hyy.hab.work.3', 'close', '勤快是好事，但別把自己當水車一樣晝夜不停地轉喔。{sweat}', 'any', 'caring', 'habit_work', 'gentle'),
    ],
    battle: [
      s('seg.hyy.hab.bat.1', 'neutral', '這季你常出征在外，行軍器材若有不順手的，隨時寫信告訴我。', 'any', 'focused', 'habit_battle', 'calm'),
      s('seg.hyy.hab.bat.2', 'friendly', '常聽說你帶兵出城，我正琢磨幾件輕便行軍小物，改天給你試試。', 'any', 'helpful', 'habit_battle', 'gentle'),
      s('seg.hyy.hab.bat.3', 'close', '每次聽說你又出征，我都忍不住多點兩盞燈，盼著捷報早點傳回來。', 'any', 'caring', 'habit_battle', 'gentle'),
    ],
    shop: [
      s('seg.hyy.hab.shop.1', 'neutral', '聽說你這陣子常逛大街各店，對城裡物價肯定比我還門兒清。', 'any', 'calm', 'habit_shop', 'calm'),
      s('seg.hyy.hab.shop.2', 'friendly', '你這麼常逛街，下次路過木匠鋪順便幫我瞧瞧有沒有新進好楠木？{wink}', 'any', 'playful', 'habit_shop', 'playful'),
      s('seg.hyy.hab.shop.3', 'close', '街口每家老店你都熟門熟路，下回出門採買乾脆帶我一起當軍師。{smile}', 'any', 'happy', 'habit_shop', 'playful'),
    ],
    gift: [
      s('seg.hyy.hab.gift.1', 'neutral', '你向來念著身邊朋友，常常挑禮物送人，這份心意很難得。', 'any', 'warm', 'habit_gift', 'gentle'),
      s('seg.hyy.hab.gift.2', 'friendly', '老收你的小禮物，我都快不好意思白拿了，得趕緊做件好物回禮。{smile}', 'any', 'happy', 'habit_gift', 'gentle'),
      s('seg.hyy.hab.gift.3', 'close', '你每次挑的東西都合用得很，真好奇你腦子裡是不是藏了本喜好冊。{wink}', 'any', 'playful', 'habit_gift', 'dry_humor'),
    ],
    martial: [
      s('seg.hyy.hab.mar.1', 'neutral', '聽說你近來勤練武藝，身子骨結實了，辦起事來也更有底氣。', 'any', 'calm', 'habit_martial', 'calm'),
      s('seg.hyy.hab.mar.2', 'friendly', '你天天練武不偷懶，我這天天坐著畫圖的看了都有點慚愧啦。{sweat}', 'any', 'playful', 'habit_martial', 'dry_humor'),
      s('seg.hyy.hab.mar.3', 'close', '練武歸練武，手腕護具記得綁緊，別為了省事弄傷筋骨。{smile}', 'any', 'caring', 'habit_martial', 'gentle'),
    ],
    study: [
      s('seg.hyy.hab.stu.1', 'neutral', '聽說你這陣子常去書鋪讀書，若看到好的工巧雜記，記得借我翻翻。', 'any', 'curious', 'habit_study', 'calm'),
      s('seg.hyy.hab.stu.2', 'friendly', '你最近讀書這麼用功，改天咱們可以拿書裡的算學題互相考考。{think}', 'any', 'happy', 'habit_study', 'playful'),
      s('seg.hyy.hab.stu.3', 'close', '看書時油燈別放太遠，我剛改了盞聚光燈罩，改天拿去給你試。{sparkle}', 'any', 'warm', 'habit_study', 'gentle'),
    ],
    patrol: [
      s('seg.hyy.hab.pat.1', 'neutral', '你近來常在城內外巡視，哪段路該修、哪座橋鬆了，你最清楚。', 'any', 'calm', 'habit_patrol', 'calm'),
      s('seg.hyy.hab.pat.2', 'friendly', '聽街坊說常在巷口見到你巡視，大家心裡都踏實了不少呢。{smile}', 'any', 'warm', 'habit_patrol', 'gentle'),
      s('seg.hyy.hab.pat.3', 'close', '常在外面奔波風吹日曬的，水囊裡記得裝點淡茶，別光喝冷水。{tea}', 'any', 'caring', 'habit_patrol', 'gentle'),
    ],
    rarely_seen: [
      s('seg.hyy.hab.rare.1', 'cold', '你近來鮮少露面，看來事務繁忙，我也就不多打擾了。', 'any', 'distant', 'habit_rarely_seen', 'cold'),
      s('seg.hyy.hab.rare.2', 'neutral', '好一陣子沒在街上撞見你了，這季是不是都窩在府裡忙大事？', 'any', 'curious', 'habit_rarely_seen', 'calm'),
      s('seg.hyy.hab.rare.3', 'friendly', '再不出來露個面，茶館掌櫃都要問我你是不是搬去別城了。{sweat}', 'any', 'teasing', 'habit_rarely_seen', 'dry_humor'),
    ],
  },
};

hyy.majorEvents = {
  rule: '依重大事件代號觸發；bereavement（親友過世）嚴禁俏皮語氣與任何表情代號。',
  events: {
    major_win: [
      s('seg.hyy.maj.win.1', 'neutral', '聽聞「{lastBattle}」大獲全勝，滿城都在說這仗打得漂亮，恭喜你。', 'any', 'happy', 'major_win', 'calm'),
      s('seg.hyy.maj.win.2', 'friendly', '「{lastBattle}」大勝的消息一傳開，連木匠鋪師傅都高興得多刨了兩塊好板！{sparkle}', 'any', 'happy', 'major_win', 'playful'),
      s('seg.hyy.maj.win.3', 'close', '打贏這麼硬的一仗真不容易，回城先好好睡一覺，慶功茶我替你溫著。{tea}', 'any', 'warm', 'major_win', 'gentle'),
    ],
    major_lose: [
      s('seg.hyy.maj.lose.1', 'neutral', '聽說「{lastBattle}」失利，眼下先穩住陣腳與傷兵最要緊，不必急躁。', 'any', 'calm', 'major_lose', 'calm'),
      s('seg.hyy.maj.lose.2', 'friendly', '吃一回敗仗不算什麼，就像圖紙畫錯重來，找出卡點下回就順了。', 'any', 'caring', 'major_lose', 'gentle'),
      s('seg.hyy.maj.lose.3', 'close', '別一個人悶在書房裡自責，若需要人幫忙算糧草或改器械，隨時喊我。', 'any', 'caring', 'major_lose', 'gentle'),
    ],
    lose_city: [
      s('seg.hyy.maj.lc.1', 'neutral', '聽聞「{lastCity}」失守，局勢一時吃緊，盼你先顧全人手與退路。', 'any', 'serious', 'lose_city', 'calm'),
      s('seg.hyy.maj.lc.2', 'friendly', '城池一時得失難免，只要人還在、根基還在，總有拿回來的一天。', 'any', 'caring', 'lose_city', 'gentle'),
      s('seg.hyy.maj.lc.3', 'close', '這陣子肯定焦頭爛額吧？別硬撐，能幫上忙的雜務儘管交給我分擔。', 'any', 'caring', 'lose_city', 'gentle'),
    ],
    gain_city: [
      s('seg.hyy.maj.gc.1', 'neutral', '恭喜拿下「{lastCity}」，新地初定百廢待興，帳目與水利可得早點理順。', 'any', 'happy', 'gain_city', 'calm'),
      s('seg.hyy.maj.gc.2', 'friendly', '聽說「{lastCity}」已歸入麾下，真替你高興，以後版圖又更穩當了！{sparkle}', 'any', 'happy', 'gain_city', 'warm'),
      s('seg.hyy.maj.gc.3', 'close', '拿下「{lastCity}」真是大喜事，等安頓好百姓，咱們一定要好好喝壺好茶。{smile}', 'any', 'happy', 'gain_city', 'warm'),
    ],
    marriage: [
      s('seg.hyy.maj.mar.1', 'neutral', '欣聞喜訊，恭喜你成家立業，願日後家中和順、凡事順心。', 'any', 'happy', 'marriage', 'gentle'),
      s('seg.hyy.maj.mar.2', 'friendly', '大喜之日真替你高興！我趕工做了對雕花木茶盤當賀禮，願你們長久和美。{sparkle}', 'any', 'happy', 'marriage', 'warm'),
      s('seg.hyy.maj.mar.3', 'close', '看著你成家真讓人替你開心，以後屋裡永遠有人點燈等你吃飯啦。{smile}', 'any', 'warm', 'marriage', 'gentle'),
    ],
    new_child: [
      s('seg.hyy.maj.nc.1', 'neutral', '聽聞府上添丁，真是天大的喜事，願孩子平平安安長大。', 'any', 'happy', 'new_child', 'gentle'),
      s('seg.hyy.maj.nc.2', 'friendly', '恭喜家中添了小成員！我磨了隻沒有毛刺的小木撥浪鼓，改天送去給他玩。{smile}', 'any', 'happy', 'new_child', 'warm'),
      s('seg.hyy.maj.nc.3', 'close', '府裡這下熱鬧啦，新手照顧孩子肯定忙壞了，有空記得輪流補眠喔。{sparkle}', 'any', 'warm', 'new_child', 'gentle'),
    ],
    child_enroll: [
      s('seg.hyy.maj.ce.1', 'neutral', '聽說孩子進學府讀書了，正是長本事的好年紀，恭喜你。', 'any', 'happy', 'child_enroll', 'calm'),
      s('seg.hyy.maj.ce.2', 'friendly', '孩子轉眼就入學府啦，我替他做了個輕便筆盒，祝他學業順手！{smile}', 'any', 'happy', 'child_enroll', 'warm'),
      s('seg.hyy.maj.ce.3', 'close', '送孩子進學府那天心裡肯定又驕傲又捨不得吧？有空來喝茶散散心。{tea}', 'any', 'warm', 'child_enroll', 'gentle'),
    ],
    child_graduate: [
      s('seg.hyy.maj.cg.1', 'neutral', '聽聞孩子順利從學府結業，這些年你的心血總算開花結果，恭喜。', 'any', 'happy', 'child_graduate', 'calm'),
      s('seg.hyy.maj.cg.2', 'friendly', '孩子學成結業真是大喜事，往後家裡又多了一位能獨當一面的好幫手！{sparkle}', 'any', 'happy', 'child_graduate', 'warm'),
      s('seg.hyy.maj.cg.3', 'close', '一路看著孩子長大到結業，真替你感到驕傲，這份成就值得好好記住。{smile}', 'any', 'warm', 'child_graduate', 'gentle'),
    ],
    bereavement: [
      s('seg.hyy.maj.ber.1', 'neutral', '驚聞府上親友離世，心中甚為沉痛，請你節哀順變，務必保重身子。', 'any', 'solemn', 'bereavement', 'gentle'),
      s('seg.hyy.maj.ber.2', 'friendly', '生老病死難免讓人難受，這幾日不必勉強應酬，好好送故人最後一程。', 'any', 'solemn', 'bereavement', 'gentle'),
      s('seg.hyy.maj.ber.3', 'close', '聽聞噩耗我很掛心，這封信不用急著回，若需要人靜靜陪坐，我隨時在。', 'any', 'solemn', 'bereavement', 'gentle'),
    ],
  },
};

hyy.coldLetters = [
  {
    id: 'letter.hyy.cold.01',
    attitude: 'cold',
    bodyZh: '來信收到了。這幾日工坊裡正趕著修兩架水車，白天盯木料、晚上核尺寸，實在騰不出工夫閒聊。你那頭若有正事再託人捎話，平常瑣事便不必費神寫信了。',
  },
  {
    id: 'letter.hyy.cold.02',
    attitude: 'cold',
    bodyZh: '近來秋雨多，木頭容易受潮變形，我把全副心思都放在晾料與畫圖上。你的近況我大略知道了，既各有各的忙處，便各自安好，這封信不必急著回覆。',
  },
  {
    id: 'letter.hyy.cold.03',
    attitude: 'cold',
    bodyZh: '前陣子城裡幾筆舊帳對得我頭疼，好不容易才理出頭緒。說到底，做事還是靠規矩與實在最省心，空話聽多了反倒誤事。就此擱筆，各自保重。',
  },
  {
    id: 'letter.hyy.cold.04',
    attitude: 'cold',
    bodyZh: '昨日在木匠鋪挑了半日楠木，總算找到一塊紋理筆直的好料。手邊還有三張曲尺圖沒畫完，這陣子都不打算出門走動。你若有事，改日再說吧。',
  },
  {
    id: 'letter.hyy.cold.05',
    attitude: 'cold',
    bodyZh: '天色轉寒，屋裡點著炭盆倒也清靜。我把去年留下的工巧雜記又重新謄了一遍，覺得安靜做點實事比什麼都踏實。信短意盡，祝你一切順遂。',
  },
  {
    id: 'letter.hyy.cold.06',
    attitude: 'cold',
    bodyZh: '收悉來函。我這頭一切照舊，水車與提燈都在按部就班地改。既然咱們近來步調不太一致，便先各忙各的，省得彼此勉強。保重。',
  },
];

hyy.reconcileLetters = [
  {
    id: 'letter.hyy.recn.01',
    trigger: 'after_apology',
    bodyZh: '你這封賠禮的信我仔細讀了兩遍。其實我這人脾氣雖冷，卻不是愛記仇的性子，只是先前覺得你太敷衍，心裡才堵著一口氣。既然你肯把話說開，那這筆舊帳就一筆勾銷吧。下回有空，再來院裡喝杯熱茶。{smile}',
  },
  {
    id: 'letter.hyy.recn.02',
    trigger: 'after_gift',
    bodyZh: '你託人送來的「{lastGift}」我收下了。拆開一看就知道你是真的花了心思挑的，不是隨手打發人。我先前話說得重了些，也跟你道聲歉。東西我已經擺回書案上了，咱們就算和好啦。{tea}',
  },
  {
    id: 'letter.hyy.recn.03',
    trigger: 'after_apology_or_gift',
    bodyZh: '剛泡好茶就收到你的消息，原本繃著的眉頭一下就鬆了。朋友之間偶爾齒輪卡住難免，肯停下來上點油，很快就能轉順。前陣子的事翻頁吧，改天我把新做的小木鳥拿給你看。{wink}',
  },
];

// 確定性驗證黃月英所有增補規格
const errors = [];
const slots = ['opening', 'recent', 'memory', 'replyPrev', 'question', 'closing'];
const attitudes = ['cold', 'neutral', 'friendly', 'close'];

for (const sl of slots) {
  const list = hyy.dailySegments[sl] || [];
  if (list.length < 16) errors.push(`hyy.${sl} total ${list.length} < 16`);
  for (const att of attitudes) {
    const cnt = list.filter(x => x.attitude === att).length;
    if (cnt < 4) errors.push(`hyy.${sl}.${att} count ${cnt} < 4`);
  }
  for (const item of list) {
    if (/\bAI\b|人工智慧|穿越|現代|愛慕|喜歡你/i.test(item.textZh)) errors.push(`forbidden in ${item.id}`);
  }
}

for (const [hk, hlist] of Object.entries(hyy.playerHabits.habits)) {
  if (hlist.length < 3) errors.push(`habit.${hk} count ${hlist.length} < 3`);
}
for (const [mk, mlist] of Object.entries(hyy.majorEvents.events)) {
  if (mlist.length < 3) errors.push(`major.${mk} count ${mlist.length} < 3`);
  if (mk === 'bereavement') {
    for (const item of mlist) {
      if (/\{[a-zA-Z0-9_]+\}/.test(item.textZh)) errors.push(`bereavement must have 0 emoji/token: ${item.id}`);
    }
  }
}
if (hyy.coldLetters.length !== 6) errors.push(`coldLetters ${hyy.coldLetters.length} !== 6`);
if (hyy.reconcileLetters.length !== 3) errors.push(`reconcileLetters ${hyy.reconcileLetters.length} !== 3`);

if (errors.length > 0) {
  console.error('VALIDATION FAILED:\n' + errors.join('\n'));
  process.exit(1);
}

data.schema = 'confidante-letters-hybrid.v2';
fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  character: 'huang_yueying',
  dailySegments: slots.reduce((s, k) => s + hyy.dailySegments[k].length, 0),
  playerHabits: Object.values(hyy.playerHabits.habits).reduce((s, a) => s + a.length, 0),
  majorEvents: Object.values(hyy.majorEvents.events).reduce((s, a) => s + a.length, 0),
  coldLetters: hyy.coldLetters.length,
  reconcileLetters: hyy.reconcileLetters.length,
  validationErrors: 0,
}, null, 2));
