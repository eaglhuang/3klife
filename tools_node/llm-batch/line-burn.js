#!/usr/bin/env node
'use strict';
/**
 * 台詞量產（Sonnet 5.5，Message Batches API 走 llm-batch.js；PROG-2-12015）。
 *
 * 三個類別（cat）：
 *   lobby  既有武將大廳台詞（greet／happy／idle／tired／gift_thanks）每位每情境再加 N 句
 *   npc    泛用 NPC 模板池：職業 × 性格 → 心情 × 場景
 *   child  小孩模板池：年齡段 × 性格 × 父母傳承特質 → 場景（可用 {name}、{parent} 佔位符）
 *
 * 子命令（皆需 --cat、--state <state.json>）：
 *   plan       --out <task.json> [--limit N] [--stride N] [--n 5]   只排還沒完成的格
 *   merge      --task <task.json> --results <res.jsonl>             驗收後進 state
 *   tplan      --out <task.json>                                     排翻譯（簡中／英／日）
 *   tmerge     --task <task.json> --results <res.jsonl>
 *   apply                                                            寫進正式資料檔（四語系）
 *   report
 * 金鑰只讀 SANGUO_ANTHROPIC_API_KEY（由 llm-batch.js 處理）。本檔不碰金鑰。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'assets/resources/data');
const MODEL = 'claude-sonnet-5-5';
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const MIN_LEN = 6;
const MAX_LEN = 30;
const BANNED = /AI|系統|系统|模型|遊戲|玩家|他娘的|他媽的|媽的|王八|混帳|混蛋|去死|鮮血|血淋淋|血腥|流血|屍體|斷頭|殺死|死亡|\bsystem/i;
const CLASSICAL = /(吾|汝|爾|矣|焉|哉)/;
const SIMPLIFIED = /[这个们说来时会过还头爷么吗对没从后见开关员动长门问间题觉经现样]/;
const PH = /\{[a-zA-Z_]+\}/g;

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n', 'utf8'); };
const clen = (s) => [...s].length;
const hash = (s) => crypto.createHash('sha256').update(s).digest().readUInt32BE(0);

/* ---------------- 類別定義 ---------------- */
const LOBBY_CTX = {
  greet: '見到主公時打招呼（主公是主角，剛走進視野）',
  happy: '心情很好時自言自語或對主公說一句',
  idle: '閒著沒事，自言自語或碎碎唸日常小事',
  tired: '累了、想歇口氣時嘀咕一句',
  gift_thanks: '收到主公送的小禮物時道謝（不要指明禮物種類）',
};

const NPC_JOBS = [
  ['street_vendor', '市井小販（叫賣點心、雜貨）'], ['teahouse_keeper', '茶館店家'], ['tavern_owner', '酒肆老闆'],
  ['blacksmith', '鐵匠'], ['herb_shop', '藥鋪掌櫃'], ['student', '學府學子'], ['patrol_soldier', '巡街兵卒'],
  ['gate_guard', '城門衛兵'], ['farmer', '農夫'], ['fisher', '漁夫'], ['weaver', '織布婦人'],
  ['storyteller', '說書人'], ['porter', '腳夫挑夫'], ['elder', '老爺爺老婆婆（百姓長者）'], ['villager', '一般百姓路人'], ['innkeeper', '客棧掌櫃'],
  ['butcher', '肉鋪屠戶'], ['potter', '陶匠'], ['letter_writer', '代書先生（替人寫信寫狀紙）'], ['caravan_merchant', '行商（走遠路販貨的商隊）'],
  ['ferryman', '渡口船夫'], ['temple_keeper', '廟祝（看管小廟的人）'], ['healer', '鄉間大夫／接生婆'], ['stable_hand', '馬廄夥計'],
  ['noodle_cook', '麵攤師傅'], ['fortune_teller', '街邊算命的'],
];
const NPC_PERS = [
  ['cheerful', '爽朗熱情，嗓門大愛招呼人'], ['careful', '謹慎小心，說話留三分'], ['sharp', '嘴上不饒人、愛吐槽但心不壞'],
  ['shy', '害羞內向，話不多、有點結巴感'], ['chatty', '碎嘴愛聊，一開口就停不下來'], ['laidback', '慵懶隨性，凡事不急'],
];
const NPC_MOODS = [['happy', '開心'], ['normal', '平常'], ['tired', '疲倦'], ['worried', '煩惱'] ];
const NPC_SCENES = [['greet', '客人或路人走近時打招呼'], ['idle', '手上忙著、自言自語或閒聊一句'], ['farewell', '對方要離開時的道別'], ['haggle', '客人討價還價或詢問價錢時的回應'], ['rumor', '壓低聲音說一則街坊小道消息（輕鬆好笑，不涉及死亡）']];

const CHILD_STAGES = [['toddler', '幼兒（2～5 歲）：說話短、重複、愛問「為什麼」、用詞天真，常用疊字'], ['kid', '童年（6～11 歲）：好奇愛玩、愛模仿大人、有點得意'], ['teen', '少年（12～17 歲）：開始有自己的主見、愛面子、會鬥嘴也會害羞']];
const CHILD_PERS = [['Brave', '勇猛直率，好強不服輸'], ['Loyal', '忠誠踏實，重情義、黏家人'], ['Wise', '聰慧愛琢磨，愛問原因'], ['Playful', '活潑俏皮，愛開玩笑惡作劇']];
const CHILD_TRAITS = [['str', '武勇：像父母一樣力氣大、愛舞刀弄槍'], ['int', '智謀：像父母一樣腦筋轉得快、愛下棋看書'], ['lea', '統御：愛當孩子王、愛指揮小夥伴'], ['pol', '政務：愛管事、愛整理愛排規矩'], ['cha', '魅力：人緣好、愛撒嬌、會說話討人歡心'], ['luk', '福運：運氣好得離譜、常撿到小東西']];
const CHILD_SCENES = [['greet_parent', '見到父母時打招呼'], ['play', '自己玩耍時的自言自語'], ['proud', '做成一件事、得意時'], ['scolded', '被父母念了一頓之後'], ['sleepy', '想睡覺或肚子餓時'], ['ask', '好奇發問（問父母或問身邊的人事物）'], ['bedtime', '睡前纏著父母講故事或撒嬌'], ['festival', '過節（新年、元宵、端午、中秋）時興奮的樣子'], ['meal', '吃飯時挑食、搶菜或誇好吃'], ['first_lesson', '第一次學一樣本事（刀槍、讀書、騎馬、算數之一）時的反應']];

const BATTLE_GROUPS = [['open', '戰鬥開場，向敵人或我軍喊話、鼓舞士氣'], ['victory', '打贏之後的反應（得意、鬆口氣、收兵都可以）'], ['defeat', '打輸了、被擊退時的反應（懊惱、不服氣、自嘲，不悲壯不悲慘）'], ['retreat', '下令撤退或決定先走一步時的說法']];
const LIFE_SKILLS = [['acupuncture', '針灸'], ['archery', '射箭'], ['carpentry', '木工'], ['chess_art', '棋藝'], ['cooking_brew', '烹飪釀酒'], ['divination', '占卜'], ['farming', '農耕'], ['fishing', '釣魚'], ['herbal', '採藥'], ['horse_care', '養馬'], ['hunting', '狩獵'], ['music_tea', '琴與茶'], ['poetry', '詩詞'], ['smithing', '鍛造'], ['snacks', '做小吃'], ['spear_drill', '槍術操練'], ['storytelling', '說書'], ['sword_dance', '舞劍'], ['trading', '買賣'], ['weaving', '紡織']];
const PAIRS = [
  ['liu-bei', 'guan-yu', '結拜兄弟（桃園結義）'], ['guan-yu', 'liu-bei', '結拜兄弟（桃園結義）'], ['liu-bei', 'zhang-fei', '結拜兄弟（桃園結義）'], ['zhang-fei', 'liu-bei', '結拜兄弟（桃園結義）'],
  ['guan-yu', 'zhang-fei', '結拜兄弟（桃園結義）'], ['zhang-fei', 'guan-yu', '結拜兄弟（桃園結義）'],
  ['sun-ce', 'zhou-yu', '摯友（情同兄弟）'], ['zhou-yu', 'sun-ce', '摯友（情同兄弟）'], ['cao-cao', 'xiahou-dun', '主公與生死之交'], ['xiahou-dun', 'cao-cao', '生死之交與主公'],
  ['zhou-yu', 'zhuge-liang', '互相欣賞又暗中較勁的勁敵'], ['zhuge-liang', 'zhou-yu', '互相欣賞又暗中較勁的勁敵'], ['sima-yi', 'zhuge-liang', '一輩子鬥智的勁敵'], ['zhuge-liang', 'sima-yi', '一輩子鬥智的勁敵'],
  ['cao-cao', 'liu-bei', '煮酒論英雄、彼此忌憚又惺惺相惜的勁敵'], ['liu-bei', 'cao-cao', '煮酒論英雄、彼此忌憚又惺惺相惜的勁敵'], ['guan-yu', 'cao-cao', '敬重彼此的對手'], ['cao-cao', 'guan-yu', '愛才卻留不住的對手'],
  ['gan-ning', 'ling-tong', '打過架又同朝為官的宿敵'], ['ling-tong', 'gan-ning', '打過架又同朝為官的宿敵'], ['zhang-liao', 'guan-yu', '惺惺相惜的老朋友'], ['guan-yu', 'zhang-liao', '惺惺相惜的老朋友'],
  ['liu-bei', 'zhuge-liang', '三顧茅廬的君臣知遇'], ['zhuge-liang', 'liu-bei', '三顧茅廬的君臣知遇'], ['zhuge-liang', 'jiang-wei', '師徒（老師傳授兵法）'], ['jiang-wei', 'zhuge-liang', '師徒（學生敬重老師）'],
  ['lu-meng', 'lu-xun', '前輩與後輩（提攜）'], ['lu-xun', 'lu-meng', '後輩與前輩（受提攜）'], ['sun-jian', 'sun-ce', '父子'], ['sun-ce', 'sun-jian', '父子'],
  ['cao-pi', 'cao-zhi', '兄弟（兄長嚴厲、弟弟才氣高）'], ['cao-zhi', 'cao-pi', '兄弟（兄長嚴厲、弟弟才氣高）'], ['da-qiao', 'xiao-qiao', '親姐妹'], ['xiao-qiao', 'da-qiao', '親姐妹'],
  ['lu-bu', 'diao-chan', '曖昧又被利用的關係（輕鬆處理，不悲劇）'], ['diao-chan', 'lu-bu', '輕巧周旋的關係（輕鬆處理，不悲劇）'], ['zhao-yun', 'liu-bei', '忠心護主的臣子與主公'], ['liu-bei', 'zhao-yun', '信任倚重的主公與臣子'],
  ['ma-chao', 'zhang-fei', '一見面就想比試的猛將'], ['zhang-fei', 'ma-chao', '一見面就想比試的猛將'], ['xiahou-dun', 'xiahou-yuan', '同族兄弟'], ['xiahou-yuan', 'xiahou-dun', '同族兄弟'],
  ['guo-jia', 'cao-cao', '最懂主公心思的軍師'], ['cao-cao', 'guo-jia', '最懂軍師的主公'], ['xu-zhu', 'dian-wei', '同為護衛的搭檔'], ['dian-wei', 'xu-zhu', '同為護衛的搭檔'],
  ['huang-zhong', 'wei-yan', '同隊的老將與猛將'], ['wei-yan', 'huang-zhong', '同隊的猛將與老將'], ['sun-shang-xiang', 'liu-bei', '性格潑辣的夫人與丈夫'], ['liu-bei', 'sun-shang-xiang', '拿夫人沒辦法的丈夫'],
  ['lu-su', 'sun-quan', '穩重的臣子與主公'], ['sun-quan', 'lu-su', '倚重老臣的主公'], ['pang-tong', 'zhuge-liang', '並稱伏龍鳳雛的同輩'], ['zhuge-liang', 'pang-tong', '並稱伏龍鳳雛的同輩'],
];
const PAIR_GROUPS = [['meet', '兩人碰面時打招呼'], ['banter', '互相調侃、鬥嘴或關心'], ['farewell', '分別或出征前的道別']];
const OS_SCENES = ['剛睜眼發現自己穿著古裝', '被人叫「主公」時不知所措', '第一次吃古代的飯', '看到城門口大排長龍', '被迫學騎馬', '看見手機沒訊號想滑手機的習慣動作', '半夜睡不著想念外送', '被武將誇獎時心虛', '看武將打架在心裡配音', '收到禮物不知該不該收', '上朝時想打哈欠', '被問天下大事只能裝懂', '逛市集比價的職業病', '洗澡很不方便', '點名遲到的社畜反射', '看到美人緊張', '被叫去學府看小孩上課', '戰場上腿軟', '打贏之後想自拍', '打輸之後想按重來鍵', '誤把古人當成演員', '想念咖啡', '想念冷氣', '想念沙發', '想念充電器', '被問從哪裡來要編理由', '不小心說溜嘴現代詞又硬拗', '看公文想開 Excel', '被迫寫字用毛筆', '看到諸葛亮覺得是天才', '看到呂布覺得好像動作片主角', '看到曹操覺得是頂級老闆', '半夜聽見遠處笛聲', '下雨天出不了門', '過年想念紅包', '被武將拉著喝酒', '被小孩問問題答不上來', '被叫去審案', '收到一堆待辦事項', '終於習慣古代生活的瞬間'];

const AFF_FILES = ['greet', 'mission_done', 'mission_fail', 'request', 'thanks'];
const AFF_COUNT = { greet: { stranger: 3, acquaint: 3, friend: 3, close: 3 }, mission_done: { stranger: 3, acquaint: 3, friend: 3, close: 3 }, mission_fail: {}, request: {}, thanks: {} };
const AFF_FILE_DESC = { greet: '見面打招呼', mission_done: '主公交辦的任務完成後回報', mission_fail: '任務沒做成，不好意思地回報', request: '請主公幫一個小忙', thanks: '感謝主公' };
const AFF_STAGES = [['stranger', '還很陌生'], ['acquaint', '點頭之交'], ['friend', '已是朋友'], ['close', '非常親近信任']];
const GIFT_TAGS = [['book', '書籍'], ['document', '文書卷宗'], ['horse', '馬匹'], ['meat', '肉食'], ['music', '樂器樂譜'], ['tea', '茶葉茶具'], ['weapon', '兵器'], ['wine', '酒']];
const GIFT_LEVELS = [['loved', '非常喜歡', 2], ['liked', '喜歡', 2], ['neutral', '普通', 2], ['disliked', '不太喜歡（有禮貌地婉拒，不可失禮辱罵）', 2]];
const SEASONS = [['spring', '春天'], ['summer', '夏天'], ['autumn', '秋天'], ['winter', '冬天'], ['new_year', '新年'], ['lantern', '元宵燈節'], ['dragon_boat', '端午'], ['mid_autumn', '中秋'], ['double_ninth', '重陽']];
function skillIds() { return fs.readdirSync(path.join(DATA, 'life-skill-lines/zh-TW')).filter((x) => x.endsWith('.json')).map((x) => x.replace('.json', '')); }
function newGenerals() {
  const have = new Set(Object.keys(readJson(path.join(DATA, 'affinity-lines/zh-TW/greet.json'))));
  return loadGenerals().filter((g) => !have.has(g.id));
}

function generalVoice(g) {
  const out = [];
  for (const c of ['greet', 'idle']) { try { const j = readJson(path.join(DATA, 'lobby-lines/zh-TW', c + '.json')); (j[g.id] || []).slice(0, 3).forEach((x) => out.push(x)); } catch (e) { /* ignore */ } }
  return out;
}
function metaOf(g) { return { name: g.name, gender: g.gender, age: g.age, faction: g.faction, title: g.title, quip: g.historicalQuip || '', anecdote: String(g.historicalAnecdote || '').slice(0, 120) }; }

function loadGenerals() { const g = readJson(path.join(DATA, 'generals.json')); return Array.isArray(g) ? g : g.generals; }

function buildCells(cat, n) {
  const cells = [];
  if (cat === 'lobby') {
    const gens = loadGenerals();
    const files = Object.fromEntries(Object.keys(LOBBY_CTX).map((c) => [c, readJson(path.join(DATA, 'lobby-lines/zh-TW', c + '.json'))]));
    for (const g of gens) {
      const existing = {};
      for (const c of Object.keys(LOBBY_CTX)) existing[c] = files[c][g.id] || [];
      cells.push({
        id: 'lobby__' + g.id,
        meta: metaOf(g),
        groups: Object.keys(LOBBY_CTX).map((c) => ({ key: c, desc: LOBBY_CTX[c], n: existing[c].length ? n : n + 3 })),
        existing,
      });
    }
  } else if (cat === 'npc') {
    for (const [jk, jd] of NPC_JOBS) for (const [pk, pd] of NPC_PERS) {
      cells.push({
        id: `npc__${jk}__${pk}`, meta: { job: jd, personality: pd },
        groups: NPC_MOODS.flatMap(([mk, md]) => NPC_SCENES.map(([sk, sd]) => ({ key: `${mk}.${sk}`, desc: `心情「${md}」；場景：${sd}`, n }))),
        existing: {},
      });
    }
  } else if (cat === 'child') {
    for (const [sk, sd] of CHILD_STAGES) for (const [pk, pd] of CHILD_PERS) for (const [tk, td] of CHILD_TRAITS) {
      cells.push({
        id: `child__${sk}__${pk}__${tk}`, meta: { stage: sd, personality: pd, trait: td },
        groups: CHILD_SCENES.map(([ck, cd]) => ({ key: ck, desc: cd, n })),
        existing: {},
      });
    }
  } else if (cat === 'newgen') {
    const sk = skillIds();
    for (const g of newGenerals()) {
      const parts = [];
      const A = [];
      for (const fl of AFF_FILES) for (const [st, sd] of AFF_STAGES) A.push({ key: 'aff.' + fl + '.' + st, desc: '情境：' + AFF_FILE_DESC[fl] + '；與主公的交情：' + sd, n: 3 });
      for (const [k, d] of SEASONS) A.push({ key: 'season.' + k, desc: '遇到' + d + '時對主公說的應景話', n: 2 });
      parts.push(['a', A]);
      const G = [];
      for (const [tk, td] of GIFT_TAGS) for (const [lk, ld, ln] of GIFT_LEVELS) G.push({ key: 'gift.' + tk + '.' + lk, desc: '主公送了她' + td + '，她對這份禮「' + ld + '」時的回應', n: ln });
      parts.push(['g', G]);
      for (let i = 0; i < sk.length; i += 14) parts.push(['s' + i / 14, sk.slice(i, i + 14).map((k) => ({ key: 'skill.' + k, desc: '生活技能「' + k + '」：依序三句——開始做時（start）、做得好時（good）、失敗或發呆時（fail）', n: 3 }))]);
      for (const [pk, groups] of parts) cells.push({ id: 'newgen__' + g.id + '__' + pk, meta: metaOf(g), voice: [], groups, existing: {} });
    }
  } else if (cat === 'tea') {
    const tf = readJson(path.join(DATA, 'dialogue/lines-1210-teahouse.json')).lines;
    const KINDS = [['teahouse.amei', '茶館的引導官阿米（熱心招呼新來的主角、介紹茶館與招人、打聽消息）'], ['teahouse.patron', '茶客（邊喝茶邊聊街頭見聞、傳聞、天下事）'], ['teahouse.shopkeeper', '茶館店家（招呼客人、介紹茶和點心、順口聊消息）'], ['teahouse.gossip', '茶館裡的八卦傳聞，一則一句：某地某人鬧了個小笑話或小趣事（輕鬆好笑、不涉及死亡與悲劇，不指名真實歷史大事）']];
    for (const [k, d] of KINDS) for (const p of ['Loyal', 'Brave', 'Wise', 'Playful']) {
      const have = ((tf[k] || {})[p] || []).map((o) => o['zh-TW']);
      cells.push({ id: 'tea__' + k.split('.')[1] + '__' + p, meta: { kind: d, pers: p }, groups: [{ key: 'lines', desc: d, n: 10 + (k === 'teahouse.gossip' ? 0 : 0) }], existing: { lines: have } });
    }
  } else if (cat === 'gift') {
    for (const g of loadGenerals()) {
      const existing = {}; const groups = [];
      for (const [tk, td] of GIFT_TAGS) {
        let j; try { j = readJson(path.join(DATA, 'dialogue/gift/zh-TW', 'tag_' + tk + '.json')); } catch (e) { continue; }
        if (!j[g.id]) continue;
        for (const [lk, ld] of GIFT_LEVELS) { const have = j[g.id].lines[lk] || []; existing['gift.' + tk + '.' + lk] = have; if (have.length < 2) groups.push({ key: 'gift.' + tk + '.' + lk, desc: '主公送了他（她）' + td + '，他（她）對這份禮「' + ld + '」時的回應', n: 2 }); }
      }
      if (groups.length) cells.push({ id: 'gift__' + g.id, meta: metaOf(g), voice: generalVoice(g), groups, existing });
    }
  } else if (cat === 'battle') {
    for (const g of loadGenerals()) cells.push({ id: 'battle__' + g.id, meta: metaOf(g), voice: generalVoice(g), groups: BATTLE_GROUPS.map(([k, d]) => ({ key: k, desc: d, n })), existing: {} });
  } else if (cat === 'life') {
    for (const g of loadGenerals()) {
      const existing = {};
      for (const [sk] of LIFE_SKILLS) { try { const j = readJson(path.join(DATA, 'dialogue/life/zh-TW', sk + '.json')); if (j[g.id]) existing[sk] = j[g.id]; } catch (e) { /* ignore */ } }
      cells.push({ id: 'life__' + g.id, meta: metaOf(g), voice: generalVoice(g), groups: LIFE_SKILLS.filter(([sk]) => existing[sk] || !Object.keys(existing).length).map(([k, d]) => ({ key: k, desc: '正在做「' + d + '」這項生活技能時，邊做邊說的一句話（有過程細節）', n: existing[k] ? n : n + 3 })), existing });
    }
  } else if (cat === 'pair') {
    const gens = new Map(loadGenerals().map((g) => [g.id, g]));
    for (const [a, b, rel] of PAIRS) {
      if (!gens.has(a) || !gens.has(b)) continue;
      cells.push({ id: 'pair__' + a + '__' + b, meta: { speaker: metaOf(gens.get(a)), target: gens.get(b).name, relation: rel }, voice: generalVoice(gens.get(a)), groups: PAIR_GROUPS.map(([k, d]) => ({ key: k, desc: d, n })), existing: {} });
    }
  } else if (cat === 'os') {
    OS_SCENES.forEach((sc, i) => cells.push({ id: 'os__' + String(i).padStart(2, '0'), meta: { scene: sc }, groups: [{ key: 'lines', desc: '主角內心 OS：' + sc, n }], existing: {} }));
  } else throw new Error('未知類別 ' + cat);
  return cells;
}

/* ---------------- 提示詞 ---------------- */
const COMMON_RULES = [
  '你是三國題材手機遊戲「史境天下」的台詞撰寫者。這不是嚴謹歷史，語氣輕鬆口語，不寫悲劇、血腥與死亡。',
  `一律繁體中文白話，每句 ${MIN_LEN + 6} 到 ${MAX_LEN - 6} 字（含標點，最多 ${MAX_LEN} 字，超過一律作廢），句末要有標點，不要引號、括號旁白、表情符號，不要文言（吾、汝、爾、矣、哉）。`,
  '絕對不可出現：AI、系統、模型、遊戲、玩家。不可出現現代科技與現代流行語。',
  '每一句都是單句台詞，只講一件事；同一批的句子彼此句式、起頭、用詞都要不同，不要只換幾個字。',
  '只輸出 JSON，結構完全照要求。',
].join('\n');

function systemFor(cat) {
  if (cat === 'lobby') return COMMON_RULES + '\n這批是某位三國武將在大廳（府邸）走動時對主公說的話；要符合該人物的個性、性別、年紀與口吻，並延續「已有句子」的語感，但不可重複它們。主公＝玩家扮演的主角，稱呼只在句中偶爾出現。';
  if (cat === 'tea') return COMMON_RULES + '\n這批是茶館裡的台詞。個性 Loyal=忠厚誠懇、Brave=豪爽直接、Wise=沉穩含蓄、Playful=俏皮愛開玩笑；每句要符合指定個性與指定角色，同一批彼此不同，可含具體茶點與街頭小事，不要和已有句子重複。';
  if (cat === 'gift') return COMMON_RULES + '\n這批是某位三國武將收到主公送的禮物後的回應。依人物個性與口吻，反映禮物種類與喜惡程度；不喜歡時也要有禮貌地婉拒，不可辱罵。每句不同，不要和已有句子重複。';
  if (cat === 'newgen') return COMMON_RULES + '\n這批是某位新加入的三國女性人物（後宮、夫人、公主或族長）的各種日常台詞。依「人物資料」推斷她的個性、身分與口吻，並保持前後一致；語氣自然白話，不寫宮鬥悲劇、不寫死亡。她稱呼玩家扮演的主角為「主公」，稱呼只在句中偶爾出現。同一組的句子彼此不同。技能類每組的三句固定依序是開始、做得好、失敗或發呆，每句都要有該技能的具體細節。';
  if (cat === 'battle') return COMMON_RULES + '\n這批是某位三國武將在戰場上說的話（開場、勝、敗、撤退）；符合其個性與口吻，簡短有力、可有幽默，不寫血腥與死亡，敗了也不悲壯，用「哼」「下次再來」之類的輕鬆收尾。';
  if (cat === 'life') return COMMON_RULES + '\n這批是某位三國武將在做生活技能時邊做邊說的話；要有該技能的具體過程細節（工具、材料、動作、小失誤或小成就），符合其個性口吻，自言自語或對旁邊的人說都可以。';
  if (cat === 'pair') return COMMON_RULES + '\n這批是甲武將對乙武將說的話（兩人有指定的關係）。語氣依關係：結拜兄弟親熱直爽、勁敵互相欣賞又不服輸、師徒有教有敬、父子兄弟自然。直接稱呼對方可用其名字或常用稱呼，句中可含對方名字。不寫生死悲劇。';
  if (cat === 'os') return '你是三國題材手機遊戲的台詞撰寫者。這批是「主角內心 OS」：主角是失憶後穿著古裝偽裝、其實是現代人的人，只在心裡碎碎唸。語氣輕鬆搞笑自嘲，可以大量使用現代梗與現代生活詞（手機、加班、外送、咖啡、冷氣、社畜、截圖、Excel 等），但絕不可出現：AI、系統、模型、遊戲、玩家、遊戲機制詞；也不寫悲劇血腥。每句 ' + (MIN_LEN + 6) + ' 到 ' + (MAX_LEN - 4) + ' 字（含標點，最多 ' + MAX_LEN + ' 字），繁體中文，句末有標點，不加引號括號，句式與開頭彼此不同。只輸出 JSON，結構照要求。';
  if (cat === 'npc') return COMMON_RULES + '\n這批是三國世界裡的普通路人 NPC（職業人士）對主角說的話，主角在街上走動或光顧。稱呼對方只用「客官」「這位」「小哥」「你」等中性說法，不可用姓名；句中不可有任何 {} 佔位符。內容要有職業細節（貨品、工具、行情、天氣、街坊小事），不要只是空泛問候。';
  return COMMON_RULES + '\n這批是遊戲裡出生、長大的小孩對父母或身邊人說的話。可用佔位符：{parent}（對父母的稱呼，程式會代入爹／娘）、{name}（孩子自己的名字，幼兒常用名字自稱）；其他佔位符不可用，也不必每句都用。孩子的用詞要符合年齡段，不可大人腔；不寫打罵、受傷、死亡。';
}

function promptFor(cell, ask) {
  const L = [];
  if (cell.id.startsWith('lobby')) {
    const m = cell.meta;
    L.push(`人物：${m.name}（${m.gender}，${m.age} 歲，陣營 ${m.faction}，稱號 ${m.title}）。形象提示：${m.quip}`);
    const ex = Object.values(cell.existing).flat().slice(0, 12);
    L.push('已有句子（保持口吻、不可重複）：' + JSON.stringify(ex));
  } else if (cell.id.startsWith('newgen')) {
    const m = cell.meta;
    L.push(`人物資料：${m.name}（${m.gender}，${m.age} 歲，陣營 ${m.faction}，稱號 ${m.title}）。形象提示：${m.quip}。事蹟：${m.anecdote}`);
  } else if (cell.id.startsWith('tea')) {
    L.push('角色：' + cell.meta.kind + '；個性：' + cell.meta.pers);
    L.push('已有句子（避免重複、保持口吻）：' + JSON.stringify((cell.existing.lines || []).slice(0, 12)));
  } else if (cell.id.startsWith('battle') || cell.id.startsWith('life') || cell.id.startsWith('gift')) {
    const m = cell.meta;
    L.push(`人物：${m.name}（${m.gender}，${m.age} 歲，陣營 ${m.faction}，稱號 ${m.title}）。形象提示：${m.quip}`);
    L.push('該人物平常的說話口吻範例（保持口吻、不可重複）：' + JSON.stringify(cell.voice || []));
    const ex = Object.entries(cell.existing || {}).map(([k, v]) => k + ':' + v[0]).slice(0, 8);
    if (ex.length) L.push('他在各項生活技能已有的句子（例，避免雷同）：' + JSON.stringify(ex));
  } else if (cell.id.startsWith('pair')) {
    const m = cell.meta;
    L.push(`說話者：${m.speaker.name}（${m.speaker.gender}，${m.speaker.age} 歲，稱號 ${m.speaker.title}）。形象提示：${m.speaker.quip}`);
    L.push(`說話對象：${m.target}。兩人關係：${m.relation}`);
    L.push('說話者平常口吻範例：' + JSON.stringify(cell.voice || []));
  } else if (cell.id.startsWith('os')) {
    L.push('情境：' + cell.meta.scene);
  } else if (cell.id.startsWith('npc')) {
    L.push(`職業：${cell.meta.job}`, `性格：${cell.meta.personality}`);
  } else {
    L.push(`年齡段：${cell.meta.stage}`, `性格：${cell.meta.personality}`, `父母傳承特質：${cell.meta.trait}（只作暗示，不要直接唸出「武勇」「智謀」之類屬性詞）`);
  }
  L.push('請依下列每一組，各寫指定句數（第一組到最後一組，全部都要寫滿）：');
  cell.groups.forEach((g) => L.push(`- ${g.key}（${g.desc}）：${ask(g)} 句`));
  L.push(`輸出 JSON：{"lines":{${cell.groups.map((g) => `"${g.key}":["…"]`).join(',')}}}`);
  return L.join('\n');
}

function schemaFor(cell) {
  const props = {};
  for (const g of cell.groups) props[g.key] = { type: 'array', items: { type: 'string' } };
  return { type: 'object', additionalProperties: false, required: ['lines'], properties: { lines: { type: 'object', additionalProperties: false, properties: props } } };
}

/* ---------------- state ---------------- */
function loadState(f) { return fs.existsSync(f) ? readJson(f) : { version: 1, costUsd: 0, cells: {} }; }
function allTexts(state) { const s = new Set(); for (const c of Object.values(state.cells)) for (const a of Object.values(c.lines || {})) a.forEach((t) => s.add(t)); return s; }

function checkLine(text, cat) {
  const bad = [];
  const l = clen(text);
  if (!text) bad.push('空');
  if (l < MIN_LEN) bad.push('過短');
  if (l > MAX_LEN) bad.push('過長');
  if (BANNED.test(text)) bad.push('禁字');
  if (CLASSICAL.test(text)) bad.push('文言');
  if (SIMPLIFIED.test(text)) bad.push('簡體');
  if (!/[。！？…]$/.test(text)) bad.push('結尾');
  const phs = text.match(PH) || [];
  const allowed = cat === 'child' ? ['{parent}', '{name}'] : [];
  if (phs.some((p) => !allowed.includes(p))) bad.push('佔位符');
  if (/["「」『』（）()]/.test(text)) bad.push('引號括號');
  return bad;
}

/* ---------------- 子命令 ---------------- */
function cmdPlan(o) {
  const n = Number(o.n || 5);
  const state = loadState(o.state);
  let cells = buildCells(o.cat, n);
  const rows = [];
  for (const cell of cells) {
    const have = (state.cells[cell.id] && state.cells[cell.id].lines) || {};
    // 缺的組才排
    cell.groups = cell.groups.map((g) => ({ ...g, cap: g.n, n: Math.max(0, g.n - (have[g.key] || []).length) })).filter((g) => g.n > 0);
    if (!cell.groups.length) continue;
    const ask = (g) => g.n + 2;
    rows.push({ id: cell.id, prompt: promptFor(cell, ask), _cell: cell });
  }
  let sel = rows;
  if (o.stride) sel = sel.filter((_, i) => i % Number(o.stride) === 0);
  if (o.limit) sel = sel.slice(0, Number(o.limit));
  const task = {
    name: `line-burn-${o.cat}`, model: MODEL, maxTokens: Number(o.maxTokens || (o.cat === 'lobby' ? 1500 : o.cat === 'newgen' ? 8000 : 4500)),
    thinking: { type: 'between_tools' }, system: systemFor(o.cat), promptTemplate: '{{prompt}}',
    schema: ['newgen', 'life', 'gift'].includes(o.cat) ? undefined : schemaFor({ groups: [...new Map(buildCells(o.cat, n).flatMap((c) => c.groups).map((g) => [g.key, g])).values()] }),
    rows: sel.map((r) => ({ id: r.id, prompt: r.prompt })), cells: sel.map((r) => r._cell),
  };
  writeJson(o.out, task);
  console.log(`plan ${o.cat}：${task.rows.length} 列 → ${o.out}`);
}

function readJsonl(f) { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }

function cmdMerge(o) {
  const task = readJson(o.task);
  const state = loadState(o.state);
  const texts = allTexts(state);
  for (const c of task.cells) for (const a of Object.values(c.existing || {})) a.forEach((t) => texts.add(t));
  let recv = 0, kept = 0; const rej = {};
  for (const res of readJsonl(o.results)) {
    state.costUsd += res.costUsd || 0;
    if (typeof res.data === 'string') { try { res.data = JSON.parse(res.data.slice(res.data.indexOf('{'), res.data.lastIndexOf('}') + 1)); } catch (e) { res.data = null; } }
    if (!res.ok || !res.data || !res.data.lines) continue;
    const cell = task.cells.find((c) => c.id === res.id);
    if (!cell) continue;
    const entry = state.cells[cell.id] || (state.cells[cell.id] = { lines: {} });
    for (const g of cell.groups) {
      const got = entry.lines[g.key] || (entry.lines[g.key] = []);
      for (const raw of res.data.lines[g.key] || []) {
        recv++;
        const t = String(raw).trim();
        const bad = checkLine(t, o.cat);
        if (texts.has(t)) bad.push('重複');
        if (bad.length) { bad.forEach((b) => (rej[b] = (rej[b] || 0) + 1)); continue; }
        if (got.length >= (g.cap || Number(o.n || 5))) { rej['已滿'] = (rej['已滿'] || 0) + 1; continue; }
        got.push(t); texts.add(t); kept++;
      }
    }
  }
  writeJson(o.state, state);
  console.log(`merge：收到 ${recv}，收下 ${kept}，剔除 ${JSON.stringify(rej)}，累計 $${state.costUsd.toFixed(4)}`);
}

function cmdReport(o) {
  const n = Number(o.n || 5);
  const state = loadState(o.state);
  const cells = buildCells(o.cat, n);
  let total = 0, miss = 0;
  for (const c of cells) for (const g of c.groups) { const k = ((state.cells[c.id] || { lines: {} }).lines[g.key] || []).length; total += k; if (k < n) miss++; }
  console.log(JSON.stringify({ cells: cells.length, lines: total, groupsShort: miss, costUsd: state.costUsd }));
}

/* ---- 翻譯 ---- */
const TSYS_CHILD_EXTRA = '原文若含佔位符 {parent}、{name}，譯文必須原樣保留；原文沒有的佔位符絕不可自己加。';
const TSYS = [
  '你是三國題材手機遊戲的在地化譯者。把給你的繁體中文台詞各翻成簡體中文（zhCN）、英文（en）、日文（ja）。',
  '保留語氣與口吻（輕鬆口語、角色感）；句數與順序完全一致（一句原文對一句譯文，不可拆句合句）；不要加註解。',
  '日文用自然的口語（角色說話），英文要像真人說話而非直譯。不可出現 AI、system 等字樣。只輸出 JSON。',
].join('\n');

function cmdTplan(o) {
  const state = loadState(o.state);
  const rows = []; const cells = [];
  for (const [id, c] of Object.entries(state.cells)) {
    const tr = c.tr || {};
    const need = Object.keys(c.lines).filter((k) => c.lines[k].length && !tr[k]);
    if (!need.length) continue;
    const size = { tea: 4, gift: 6, lobby: 5, npc: 3, child: 3, battle: 4, life: 3, pair: 3, os: 1, newgen: 8 }[o.cat] || 3;
    for (let i = 0; i < need.length; i += size) {
      const part = need.slice(i, i + size);
      const src = {}; part.forEach((k) => (src[k] = c.lines[k]));
      const rid = id + '__c' + (i / size);
      rows.push({ id: rid, prompt: '請翻譯下列各組台詞，輸出 JSON：{"tr":{組名:{"zhCN":[...],"en":[...],"ja":[...]}}}，每組三種語言的陣列長度要與原文相同。\n' + JSON.stringify(src) });
      cells.push({ id: rid, cid: id, keys: part, counts: Object.fromEntries(part.map((k) => [k, c.lines[k].length])) });
    }
  }
  let sel = rows, selc = cells;
  if (o.limit) { sel = rows.slice(0, Number(o.limit)); selc = cells.slice(0, Number(o.limit)); }
  const tp = {};
  for (const g of [...new Map(buildCells(o.cat, 1).flatMap((c) => c.groups).map((g) => [g.key, g])).values()]) tp[g.key] = { type: 'object', additionalProperties: false, required: ['zhCN', 'en', 'ja'], properties: { zhCN: { type: 'array', items: { type: 'string' } }, en: { type: 'array', items: { type: 'string' } }, ja: { type: 'array', items: { type: 'string' } } } };
  const sample = { type: 'object', additionalProperties: false, required: ['tr'], properties: { tr: { type: 'object', additionalProperties: false, properties: tp } } };
  writeJson(o.out, { name: `line-burn-tr-${o.cat}`, model: MODEL, maxTokens: ({ gift: 4000, newgen: 6000, tea: 3000 })[o.cat] || 9000, thinking: { type: 'between_tools' }, system: o.cat === 'child' ? TSYS + '\n' + TSYS_CHILD_EXTRA : TSYS, promptTemplate: '{{prompt}}', schema: ['npc', 'newgen', 'life', 'gift'].includes(o.cat) ? undefined : sample, rows: sel, cells: selc });
  console.log(`tplan：${sel.length} 列`);
}

function cmdTmerge(o) {
  const task = readJson(o.task); const state = loadState(o.state);
  let ok = 0, bad = 0;
  for (const res of readJsonl(o.results)) {
    state.costUsd += res.costUsd || 0;
    if (typeof res.data === 'string') { try { res.data = JSON.parse(res.data.slice(res.data.indexOf('{'), res.data.lastIndexOf('}') + 1)); } catch (e) { res.data = null; } }
    if (!res.ok || !res.data || !res.data.tr) { bad++; continue; }
    const cell = task.cells.find((c) => c.id === res.id); const c = cell && state.cells[cell.cid];
    if (!cell || !c) continue;
    c.tr = c.tr || {};
    for (const k of cell.keys) {
      const t = res.data.tr[k]; const src = c.lines[k];
      const fine = t && ['zhCN', 'en', 'ja'].every((l) => Array.isArray(t[l]) && t[l].length === src.length && t[l].every((s) => typeof s === 'string' && s.trim()))
        && src.every((s, i) => { const need = s.match(PH) || []; const allow = o.cat === 'child' ? ['{parent}', '{name}'] : []; return ['zhCN', 'en', 'ja'].every((l) => { const got = t[l][i].match(PH) || []; return need.every((p) => got.includes(p)) && got.every((p) => allow.includes(p)); }); })
        && ['zhCN', 'en', 'ja'].every((l) => t[l].every((s) => !/\bAI\b|\bsystems?\b|系統|システム|AI/.test(s)));
      if (fine) { c.tr[k] = { 'zh-CN': t.zhCN.map((s) => s.trim()), en: t.en.map((s) => s.trim()), ja: t.ja.map((s) => s.trim()) }; ok++; } else bad++;
    }
  }
  writeJson(o.state, state);
  console.log(`tmerge：組 ok ${ok}，壞 ${bad}，累計 $${state.costUsd.toFixed(4)}`);
}

/* ---- 寫入正式資料檔 ---- */
function cmdApply(o) {
  const state = loadState(o.state);
  const n = Number(o.n || 5);
  let added = 0;
  if (o.cat === 'lobby') {
    for (const c of Object.keys(LOBBY_CTX)) for (const loc of LOCALES) {
      const f = path.join(DATA, 'lobby-lines', loc, c + '.json');
      const j = readJson(f);
      for (const [id, cell] of Object.entries(state.cells)) {
        const gid = id.slice('lobby__'.length);
        const zh = (cell.lines || {})[c]; const tr = (cell.tr || {})[c];
        if (!zh || !zh.length || !tr) continue;
        if (!j[gid]) j[gid] = [];
        const add = loc === 'zh-TW' ? zh : tr[loc];
        if (!add || add.length !== zh.length) continue;
        const have = new Set(j[gid]);
        for (const s of add) if (!have.has(s)) { j[gid].push(s); if (loc === 'zh-TW') added++; }
      }
      writeJson(f, j);
    }
  } else if (o.cat === 'tea') {
    const f = path.join(DATA, 'dialogue/lines-1210-teahouse.json'); const j = readJson(f);
    for (const [id, cell] of Object.entries(state.cells)) {
      const [, who, pers] = id.split('__'); const key = 'teahouse.' + who;
      const zh = (cell.lines || {}).lines; const tr = (cell.tr || {}).lines;
      if (!zh || !tr || !tr['zh-CN'] || !tr.en || !tr.ja) continue;
      j.lines[key] = j.lines[key] || {}; j.lines[key][pers] = j.lines[key][pers] || [];
      const have = new Set(j.lines[key][pers].map((x) => x['zh-TW']));
      zh.forEach((t, i) => { if (have.has(t) || !tr['zh-CN'][i] || !tr.en[i] || !tr.ja[i]) return; j.lines[key][pers].push({ 'zh-TW': t, 'zh-CN': tr['zh-CN'][i], en: tr.en[i], ja: tr.ja[i] }); added++; });
    }
    writeJson(f, j);
  } else if (o.cat === 'gift') {
    for (const loc of LOCALES) for (const [tk] of GIFT_TAGS) {
      const f = path.join(DATA, 'dialogue/gift', loc, 'tag_' + tk + '.json'); if (!fs.existsSync(f)) continue;
      const j = readJson(f);
      for (const [id, cell] of Object.entries(state.cells)) {
        const gid = id.slice('gift__'.length);
        for (const [lk] of GIFT_LEVELS) {
          const key = 'gift.' + tk + '.' + lk; const zh = (cell.lines || {})[key]; const tr = (cell.tr || {})[key];
          if (!zh || !zh.length || !tr || !j[gid]) continue;
          const add = loc === 'zh-TW' ? zh : tr[loc]; if (!add || add.length !== zh.length) continue;
          const arr = j[gid].lines[lk] = j[gid].lines[lk] || [];
          for (const t of add) if (!arr.includes(t)) { arr.push(t); if (loc === 'zh-TW') added++; }
        }
      }
      writeJson(f, j);
    }
  } else if (o.cat === 'newgen') {
    const get = (cell, key, loc) => { const zh = (cell.lines || {})[key]; const tr = (cell.tr || {})[key]; if (!zh || !zh.length) return null; const a = loc === 'zh-TW' ? zh : tr && tr[loc]; if (!(a && a.length === zh.length)) return null; if (['zh-CN', 'en', 'ja'].some((l) => !tr || !tr[l] || tr[l].length !== zh.length)) return null; return a; };
    const byGen = {};
    for (const [id, cell] of Object.entries(state.cells)) { const gid = id.split('__')[1]; (byGen[gid] = byGen[gid] || []).push(cell); }
    const upd = (file, fn) => { const f = path.join(DATA, file); if (!fs.existsSync(f)) return; const j = readJson(f); fn(j); writeJson(f, j); };
    for (const loc of LOCALES) {
      for (const fl of AFF_FILES) upd('affinity-lines/' + loc + '/' + fl + '.json', (j) => {
        for (const [gid, cells] of Object.entries(byGen)) {
          const obj = {}; let ok = true;
          for (const [st] of AFF_STAGES) { let a = null; for (const c of cells) a = a || get(c, 'aff.' + fl + '.' + st, loc); if (!a) ok = false; else a = a.slice(0, AFF_COUNT[fl][st] || 2); obj[st] = a; }
          if (ok) { j[gid] = fl.startsWith('mission') ? [obj.stranger[0], obj.acquaint[0], obj.friend[0], obj.close[0]].slice(0, fl === 'mission_done' ? 3 : 2) : obj; if (loc === 'zh-TW') added += 8; }
        }
      });
      for (const [sn] of SEASONS) upd('dialogue/season/' + loc + '/' + sn + '.json', (j) => {
        for (const [gid, cells] of Object.entries(byGen)) { let a = null; for (const c of cells) a = a || get(c, 'season.' + sn, loc); if (a) { j[gid] = a; if (loc === 'zh-TW') added += a.length; } }
      });
      for (const [tk] of GIFT_TAGS) upd('dialogue/gift/' + loc + '/tag_' + tk + '.json', (j) => {
        for (const [gid, cells] of Object.entries(byGen)) {
          const lines = {}; let ok = true;
          for (const [lk] of GIFT_LEVELS) { let a = null; for (const c of cells) a = a || get(c, 'gift.' + tk + '.' + lk, loc); if (!a) ok = false; lines[lk] = a; }
          if (ok) { const pf = (readJson(path.join(DATA, 'general-prefs.json')).generals || {})[gid] || {}; const rel = (pf.likes || []).includes('tag_' + tk) ? 'liked' : (pf.dislikes || []).includes('tag_' + tk) ? 'disliked' : 'neutral'; j[gid] = { relation: rel, lines }; if (loc === 'zh-TW') added += 8; }
        }
      });
      for (const sk of skillIds()) upd('life-skill-lines/' + loc + '/' + sk + '.json', (j) => {
        for (const [gid, cells] of Object.entries(byGen)) {
          let a = null; for (const c of cells) a = a || get(c, 'skill.' + sk, loc);
          if (a && a.length === 3) { j[gid] = { start: a[0], good: a[1], fail_or_idle: a[2] }; if (loc === 'zh-TW') added += 3; }
        }
      });
    }
  } else if (o.cat === 'life') {
    for (const [sk] of LIFE_SKILLS) for (const loc of LOCALES) {
      const f = path.join(DATA, 'dialogue/life', loc, sk + '.json');
      if (!fs.existsSync(f)) continue;
      const j = readJson(f);
      for (const [id, cell] of Object.entries(state.cells)) {
        const gid = id.slice('life__'.length);
        const zh = (cell.lines || {})[sk]; const tr = (cell.tr || {})[sk];
        if (!zh || !zh.length || !tr) continue;
        if (!Array.isArray(j[gid])) j[gid] = [];
        const add = loc === 'zh-TW' ? zh : tr[loc];
        if (!add || add.length !== zh.length) continue;
        const have = new Set(j[gid]);
        for (const s of add) if (!have.has(s)) { j[gid].push(s); if (loc === 'zh-TW') added++; }
      }
      writeJson(f, j);
    }
  } else {
    const out = { schema: o.cat + '-line-pool.v1', pool: {} };
    const dir = path.join(DATA, 'dialogue', { npc: 'npc-pool', child: 'child-pool', battle: 'battle-lines', pair: 'pair-lines', os: 'protagonist-os' }[o.cat]);
    for (const loc of LOCALES) {
      const pool = {};
      for (const [id, cell] of Object.entries(state.cells)) {
        const parts = id.split('__').slice(1);
        for (const [gk, zh] of Object.entries(cell.lines || {})) {
          const tr = (cell.tr || {})[gk];
          const arr = loc === 'zh-TW' ? zh : tr && tr[loc];
          if (!arr || arr.length !== zh.length) continue;
          if (!tr || ['zh-CN', 'en', 'ja'].some((l) => !tr[l] || tr[l].length !== zh.length)) continue;
          const path2 = o.cat === 'npc' ? [parts[0], parts[1], ...gk.split('.')] : o.cat === 'os' ? [parts[0]] : [...parts, gk];
          let cur = pool; path2.slice(0, -1).forEach((k) => (cur = cur[k] = cur[k] || {}));
          cur[path2[path2.length - 1]] = arr; if (loc === 'zh-TW') added += arr.length;
        }
      }
      // 路人台詞依職業拆檔，大街按需載入
      if (o.cat === 'npc') for (const job of Object.keys(pool)) writeJson(path.join(dir, loc, job + '.json'), pool[job]);
      else writeJson(path.join(dir, loc + '.json'), { ...out, pool });
    }
  }
  console.log(`apply ${o.cat}：新增 zh-TW ${added} 句`);
}

/* ---------------- main ---------------- */
function parseArgs(argv) { const o = { _: [] }; for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i]; else o._.push(argv[i]); } return o; }
if (require.main === module) {
  const o = parseArgs(process.argv.slice(2)); const cmd = o._[0];
  const fns = { plan: cmdPlan, merge: cmdMerge, tplan: cmdTplan, tmerge: cmdTmerge, apply: cmdApply, report: cmdReport };
  if (!fns[cmd] || !o.cat) { console.error('用法：line-burn.js <plan|merge|tplan|tmerge|apply|report> --cat <lobby|npc|child> --state <f> ...'); process.exit(2); }
  fns[cmd](o);
}
module.exports = { checkLine, buildCells, NPC_JOBS, CHILD_STAGES, LOBBY_CTX };
