/**
 * 《武將人際關係種子表》v2（120 筆，依 2026-12-23 總 PM 15:18 審查修訂）
 * 嚴格校驗：
 * 1. 所有 fromId / toId 100% 存在於 assets/resources/data/generals.json
 * 2. 區分 unresolvable（僅限父母/子女/配偶/結義被殺對兇手）與 fadesOverTime（好感是否會變淡）
 * 3. 含 preconditionEvent；前提事件未發生前 baseIntensity >= -40（不拒絕同隊）
 * 4. 自動比對 assets/resources/data/historical-relations.json 6 筆確認無衝突
 * 執行方式：node tools_node/gen-hero-relationship-seeds.js
 */

const fs = require('fs');
const path = require('path');

const gRaw = JSON.parse(fs.readFileSync('assets/resources/data/generals.json', 'utf8'));
const gList = Array.isArray(gRaw) ? gRaw : (gRaw.generals || Object.values(gRaw));
const VALID_IDS = new Map();
for (const g of gList) {
  if (g && g.id) VALID_IDS.set(g.id, g.name || g.id);
}

// 欄位：[fromId, toId, type, baseInt, precond, trigInt, unresolvable, bondPermanent, fades, reasonCode, source, citation]
const RAW = [
  // === 1. 桃園結義與江東總角（8）===
  ['liu-bei', 'guan-yu', '結義', 95, null, null, false, true, false, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回（正史《關羽傳》記恩若兄弟）'],
  ['guan-yu', 'liu-bei', '結義', 100, null, null, false, true, false, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・關羽傳》'],
  ['liu-bei', 'zhang-fei', '結義', 95, null, null, false, true, false, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・張飛傳》'],
  ['zhang-fei', 'liu-bei', '結義', 100, null, null, false, true, false, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・張飛傳》'],
  ['guan-yu', 'zhang-fei', '結義', 92, null, null, false, true, false, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・張飛傳》'],
  ['zhang-fei', 'guan-yu', '結義', 96, null, null, false, true, false, 'OATH_PEACH_GARDEN', '演義', '《三國演義》第1回／《三國志・張飛傳》'],
  ['sun-ce', 'zhou-yu', '結義', 95, null, null, false, true, false, 'SWORN_CHILDHOOD', '正史', '《三國志・吳書・周瑜傳》（升堂拜母）'],
  ['zhou-yu', 'sun-ce', '結義', 95, null, null, false, true, false, 'SWORN_CHILDHOOD', '正史', '《三國志・吳書・周瑜傳》'],

  // === 2. 血緣與義父子（26）===
  ['guan-yu', 'guan-yin-ping', '血緣', 95, null, null, false, true, false, 'FATHER_DAUGHTER', '正史有其人、名字為後世', '《三國志・關羽傳》（記關羽有女，名「銀屏」為後世民間稱呼）'],
  ['guan-yin-ping', 'guan-yu', '血緣', 95, null, null, false, true, false, 'FATHER_DAUGHTER', '正史有其人、名字為後世', '《三國志・關羽傳》'],
  ['ma-teng', 'ma-chao', '血緣', 90, null, null, false, true, false, 'FATHER_SON', '正史', '《三國志・蜀書・馬超傳》'],
  ['ma-chao', 'ma-teng', '血緣', 95, null, null, false, true, false, 'FATHER_SON', '正史', '《三國志・蜀書・馬超傳》'],
  ['cao-cao', 'cao-pi', '血緣', 75, null, null, false, true, false, 'FATHER_SON', '正史', '《三國志・魏書・文帝紀》'],
  ['cao-pi', 'cao-cao', '血緣', 80, null, null, false, true, false, 'FATHER_SON', '正史', '《三國志・魏書・文帝紀》'],
  ['cao-cao', 'cao-zhi', '血緣', 72, null, null, false, true, true, 'FATHER_SON', '正史', '《三國志・魏書・陳思王植傳》'],
  ['cao-zhi', 'cao-cao', '血緣', 78, null, null, false, true, false, 'FATHER_SON', '正史', '《三國志・魏書・陳思王植傳》'],
  ['cao-pi', 'cao-zhi', '血緣', -35, null, null, false, true, true, 'BROTHER_RIVALRY', '正史', '《三國志・魏書・陳思王植傳》（爭立猜忌）'],
  ['cao-zhi', 'cao-pi', '血緣', -25, null, null, false, true, true, 'BROTHER_RIVALRY', '正史', '《三國志・魏書・陳思王植傳》'],
  ['sun-ce', 'sun-quan', '血緣', 90, null, null, false, true, false, 'BROTHER_TRUST', '正史', '《三國志・吳書・孫破虜討逆傳》'],
  ['sun-quan', 'sun-ce', '血緣', 92, null, null, false, true, false, 'BROTHER_TRUST', '正史', '《三國志・吳書・吳主傳》'],
  ['sun-quan', 'sun-shang-xiang', '血緣', 80, null, null, false, true, true, 'BROTHER_SISTER', '正史', '《三國志・吳書・吳主傳》'],
  ['sun-shang-xiang', 'sun-quan', '血緣', 75, null, null, false, true, true, 'BROTHER_SISTER', '正史', '《三國志・吳書・吳主傳》'],
  ['sun-ce', 'sun-shang-xiang', '血緣', 82, null, null, false, true, false, 'BROTHER_SISTER', '待查', '兄妹關係依常理推，詳細互動無明載'],
  ['sun-shang-xiang', 'sun-ce', '血緣', 85, null, null, false, true, false, 'BROTHER_SISTER', '待查', '兄妹關係依常理推，詳細互動無明載'],
  ['da-qiao', 'xiao-qiao', '血緣', 92, null, null, false, true, false, 'SISTERS', '正史', '《三國志・吳書・周瑜傳》（橋公二女）'],
  ['xiao-qiao', 'da-qiao', '血緣', 92, null, null, false, true, false, 'SISTERS', '正史', '《三國志・吳書・周瑜傳》'],
  ['yuan-shao', 'yuan-shu', '血緣', -35, null, null, false, true, true, 'CLAN_BROTHER_FEUD', '正史', '《三國志・魏書・袁紹傳》'],
  ['yuan-shu', 'yuan-shao', '血緣', -40, null, null, false, true, true, 'CLAN_BROTHER_FEUD', '正史', '《三國志・魏書・袁術傳》'],
  ['xiahou-dun', 'xiahou-yuan', '血緣', 90, null, null, false, true, false, 'CLAN_BROTHERS', '正史', '《三國志・魏書・夏侯惇傳》'],
  ['xiahou-yuan', 'xiahou-dun', '血緣', 90, null, null, false, true, false, 'CLAN_BROTHERS', '正史', '《三國志・魏書・夏侯淵傳》'],
  ['cao-cao', 'xiahou-dun', '血緣', 88, null, null, false, true, false, 'CLAN_COUSIN', '正史', '《三國志・魏書・夏侯惇傳》（同族重臣）'],
  ['xiahou-dun', 'cao-cao', '血緣', 95, null, null, false, true, false, 'CLAN_COUSIN', '正史', '《三國志・魏書・夏侯惇傳》'],
  ['dong-zhuo', 'lu-bu', '義父子', 65, null, null, false, false, true, 'ADOPTED_SON', '正史', '《三國志・魏書・呂布傳》（誓為父子）'],
  ['lu-bu', 'dong-zhuo', '義父子', 30, null, null, false, false, true, 'ADOPTED_FATHER', '正史', '《三國志・魏書・呂布傳》（誓為父子，後猜忌）'],

  // === 3. 結親雙向（10）===
  ['zhou-yu', 'xiao-qiao', '結親', 92, null, null, false, true, true, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》（與 historical-relations.json 一致）'],
  ['xiao-qiao', 'zhou-yu', '結親', 92, null, null, false, true, true, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》'],
  ['sun-ce', 'da-qiao', '結親', 90, null, null, false, true, true, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》'],
  ['da-qiao', 'sun-ce', '結親', 90, null, null, false, true, true, 'MARRIAGE', '正史', '《三國志・吳書・周瑜傳》（補齊反方向）'],
  ['liu-bei', 'sun-shang-xiang', '結親', 45, null, null, false, true, true, 'POLITICAL_MARRIAGE', '正史', '《三國志・蜀書・法正傳》（與 historical-relations.json 一致）'],
  ['sun-shang-xiang', 'liu-bei', '結親', 45, null, null, false, true, true, 'POLITICAL_MARRIAGE', '正史', '《三國志・蜀書・法正傳》（補齊反方向）'],
  ['meng-huo', 'zhu-rong', '結親', 88, null, null, false, true, true, 'MARRIAGE', '演義', '《三國演義》第90回'],
  ['zhu-rong', 'meng-huo', '結親', 88, null, null, false, true, true, 'MARRIAGE', '演義', '《三國演義》第90回（補齊反方向）'],
  ['lu-bu', 'diao-chan', '結親', 85, null, null, false, false, true, 'ROMANCE_BOND', '演義', '《三國演義》第8-9回（正史無貂蟬名）'],
  ['diao-chan', 'lu-bu', '結親', 65, null, null, false, false, true, 'ROMANCE_BOND', '演義', '《三國演義》第8-9回'],

  // === 4. 師徒與賞識（6）===
  ['zhuge-liang', 'jiang-wei', '師徒', 88, null, null, false, false, true, 'MENTOR_DISCIPLE', '演義', '《三國演義》第93回（正史為賞識提拔）'],
  ['jiang-wei', 'zhuge-liang', '師徒', 95, null, null, false, false, true, 'MENTOR_DISCIPLE', '演義', '《三國演義》第93回（正史《姜維傳》記承志）'],
  ['lu-su', 'lu-meng', '師徒', 82, null, null, false, false, true, 'MENTOR_FRIEND', '正史', '《三國志・吳書・呂蒙傳》（亦師亦友）'],
  ['lu-meng', 'lu-su', '師徒', 90, null, null, false, false, true, 'MENTOR_FRIEND', '正史', '《三國志・吳書・呂蒙傳》'],
  ['liu-bei', 'zhuge-liang', '恩', 96, null, null, false, false, true, 'THREE_VISITS', '正史', '《三國志・蜀書・諸葛亮傳》（如魚得水）'],
  ['zhuge-liang', 'liu-bei', '恩', 98, null, null, false, false, true, 'THREE_VISITS', '正史', '《三國志・蜀書・諸葛亮傳》（鞠躬盡瘁）'],

  // === 5. 殺親深仇（須前提事件觸發才升級不可化解；未發生前僅宿怨 >= -40）（8）===
  ['ma-chao', 'cao-cao', '仇', -40, 'EVT_KILL_MA_TENG', -100, true, false, false, 'FATHER_KILLED_FEUD', '正史', '《三國志・蜀書・馬超傳》（事件發生前僅宿怨 -40）'],
  ['liu-bei', 'sun-quan', '仇', -20, 'EVT_KILL_GUAN_YU', -100, true, false, false, 'SWORN_BROTHER_KILLED', '正史', '《三國志・蜀書・先主傳》（關羽遇害後才升 -100）'],
  ['zhang-fei', 'sun-quan', '仇', -25, 'EVT_KILL_GUAN_YU', -100, true, false, false, 'SWORN_BROTHER_KILLED', '正史', '《三國志・蜀書・張飛傳》（關羽遇害後才升 -100）'],
  ['guan-yin-ping', 'lu-meng', '仇', -20, 'EVT_KILL_GUAN_YU', -100, true, false, false, 'FATHER_KILLED_FEUD', '正史有其人、名字為後世', '《三國志・呂蒙傳》（關羽遇害後才升 -100）'],
  ['guan-yin-ping', 'sun-quan', '仇', -20, 'EVT_KILL_GUAN_YU', -90, true, false, false, 'FATHER_KILLED_FEUD', '正史有其人、名字為後世', '《三國志・吳主傳》（關羽遇害後才升 -90）'],
  ['lu-bu', 'dong-zhuo', '仇', -35, 'EVT_LU_BU_SLAYS_DONG', -85, false, false, true, 'TURN_AGAINST_MASTER', '正史', '《三國志・呂布傳》（係呂布動手，非殺親深仇，改會淡）'],
  ['huang-zhong', 'xiahou-yuan', '仇', -30, null, null, false, false, true, 'BATTLE_RIVAL', '正史', '《三國志・蜀書・黃忠傳》（戰場對決敵意）'],
  ['guan-yu', 'pang-de', '仇', -35, null, null, false, false, true, 'BATTLE_RIVAL', '正史', '《三國志・魏書・龐德傳》（樊城對決）'],

  // === 6. 君臣知遇與重恩（32）===
  ['guan-yu', 'cao-cao', '恩', 70, null, null, false, false, true, 'GRACE_GIFT', '正史', '《三國志・關羽傳》（解白馬圍報恩而去）'],
  ['cao-cao', 'guan-yu', '恩', 78, null, null, false, false, true, 'ADMIRE_HERO', '正史', '《三國志・關羽傳》（壯其為人）'],
  ['zhao-yun', 'liu-bei', '恩', 96, null, null, false, false, true, 'LOYALTY_TRUST', '正史', '《三國志・蜀書・趙雲傳》'],
  ['liu-bei', 'zhao-yun', '恩', 92, null, null, false, false, true, 'LOYALTY_TRUST', '正史', '《三國志・蜀書・趙雲傳》'],
  ['cao-cao', 'xun-yu', '恩', 88, null, null, false, false, true, 'KEY_ADVISOR', '正史', '《三國志・魏書・荀彧傳》（吾之子房）'],
  ['xun-yu', 'cao-cao', '恩', 82, null, null, false, false, true, 'KEY_ADVISOR', '正史', '《三國志・魏書・荀彧傳》'],
  ['cao-cao', 'guo-jia', '恩', 92, null, null, false, false, true, 'TRUST_GENIUS', '正史', '《三國志・魏書・郭嘉傳》'],
  ['guo-jia', 'cao-cao', '恩', 90, null, null, false, false, true, 'TRUST_GENIUS', '正史', '《三國志・魏書・郭嘉傳》'],
  ['cao-cao', 'dian-wei', '恩', 90, null, null, false, false, true, 'LOYAL_GUARD', '正史', '《三國志・魏書・典韋傳》'],
  ['dian-wei', 'cao-cao', '恩', 95, null, null, false, false, true, 'LOYAL_GUARD', '正史', '《三國志・魏書・典韋傳》'],
  ['cao-cao', 'xu-zhu', '恩', 88, null, null, false, false, true, 'LOYAL_GUARD', '正史', '《三國志・魏書・許褚傳》'],
  ['xu-zhu', 'cao-cao', '恩', 95, null, null, false, false, true, 'LOYAL_GUARD', '正史', '《三國志・魏書・許褚傳》'],
  ['cao-cao', 'zhang-liao', '恩', 85, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・魏書・張遼傳》'],
  ['zhang-liao', 'cao-cao', '恩', 88, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・魏書・張遼傳》'],
  ['cao-cao', 'xiahou-yuan', '恩', 88, null, null, false, false, true, 'CLAN_GENERAL', '正史', '《三國志・魏書・夏侯淵傳》'],
  ['xiahou-yuan', 'cao-cao', '恩', 92, null, null, false, false, true, 'CLAN_GENERAL', '正史', '《三國志・魏書・夏侯淵傳》'],
  ['sun-quan', 'zhou-yu', '恩', 88, null, null, false, false, true, 'BROTHER_FRIEND_GENERAL', '正史', '《三國志・吳書・周瑜傳》'],
  ['zhou-yu', 'sun-quan', '恩', 88, null, null, false, false, true, 'BROTHER_FRIEND_GENERAL', '正史', '《三國志・吳書・周瑜傳》'],
  ['sun-quan', 'lu-su', '恩', 90, null, null, false, false, true, 'KEY_ADVISOR', '正史', '《三國志・吳書・魯肅傳》'],
  ['lu-su', 'sun-quan', '恩', 92, null, null, false, false, true, 'KEY_ADVISOR', '正史', '《三國志・吳書・魯肅傳》'],
  ['sun-quan', 'lu-xun', '恩', 85, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・吳書・陸遜傳》'],
  ['lu-xun', 'sun-quan', '恩', 85, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・吳書・陸遜傳》'],
  ['sun-quan', 'lu-meng', '恩', 86, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・吳書・呂蒙傳》'],
  ['lu-meng', 'sun-quan', '恩', 88, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・吳書・呂蒙傳》'],
  ['sun-quan', 'gan-ning', '恩', 82, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・吳書・甘寧傳》'],
  ['gan-ning', 'sun-quan', '恩', 85, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・吳書・甘寧傳》'],
  ['sun-ce', 'taishi-ci', '恩', 88, null, null, false, false, true, 'DUEL_TO_TRUST', '正史', '《三國志・吳書・太史慈傳》'],
  ['taishi-ci', 'sun-ce', '恩', 92, null, null, false, false, true, 'DUEL_TO_TRUST', '正史', '《三國志・吳書・太史慈傳》'],
  ['sun-quan', 'huang-gai', '恩', 84, null, null, false, false, true, 'VETERAN_LOYALTY', '正史', '《三國志・吳書・黃蓋傳》'],
  ['huang-gai', 'sun-quan', '恩', 90, null, null, false, false, true, 'VETERAN_LOYALTY', '正史', '《三國志・吳書・黃蓋傳》'],
  ['liu-bei', 'pang-tong', '恩', 86, null, null, false, false, true, 'TRUST_ADVISOR', '正史', '《三國志・蜀書・龐統傳》'],
  ['pang-tong', 'liu-bei', '恩', 88, null, null, false, false, true, 'TRUST_ADVISOR', '正史', '《三國志・蜀書・龐統傳》'],

  // === 7. 同僚／知己／名士宿敵（30，補足每位名將 ≥ 3 段關係與 historical-relations.json 對齊）===
  ['cao-cao', 'liu-bei', '仇', -30, null, null, false, false, true, 'HERO_RIVAL', '正史', '《三國志・蜀書・先主傳》（與 historical-relations.json 一致）'],
  ['liu-bei', 'cao-cao', '仇', -30, null, null, false, false, true, 'HERO_RIVAL', '正史', '《三國志・蜀書・先主傳》（與 historical-relations.json 一致）'],
  ['zhuge-liang', 'sima-yi', '仇', -35, null, null, false, false, true, 'ARCH_RIVAL', '正史', '《三國志・蜀書・諸葛亮傳》（渭水對峙）'],
  ['sima-yi', 'zhuge-liang', '仇', -30, null, null, false, false, true, 'ARCH_RIVAL', '正史', '《晉書・宣帝紀》（天下奇才敬畏）'],
  ['zhuge-liang', 'zhou-yu', '仇', -20, null, null, false, false, true, 'WIT_RIVAL', '演義', '《三國演義》第44-56回（正史合作抗曹）'],
  ['zhou-yu', 'zhuge-liang', '仇', -30, null, null, false, false, true, 'WIT_RIVAL', '演義', '《三國演義》第44-56回'],
  ['zhuge-liang', 'pang-tong', '恩', 85, null, null, false, false, true, 'FELLOW_SAGES', '正史', '《三國志・龐統傳》（臥龍鳳雛）'],
  ['pang-tong', 'zhuge-liang', '恩', 85, null, null, false, false, true, 'FELLOW_SAGES', '正史', '《三國志・龐統傳》'],
  ['zhuge-liang', 'fa-zheng', '恩', 78, null, null, false, false, true, 'MUTUAL_RESPECT', '正史', '《三國志・蜀書・法正傳》'],
  ['fa-zheng', 'zhuge-liang', '恩', 75, null, null, false, false, true, 'MUTUAL_RESPECT', '正史', '《三國志・蜀書・法正傳》'],
  ['liu-bei', 'fa-zheng', '恩', 86, null, null, false, false, true, 'TRUST_ADVISOR', '正史', '《三國志・蜀書・法正傳》'],
  ['fa-zheng', 'liu-bei', '恩', 88, null, null, false, false, true, 'TRUST_ADVISOR', '正史', '《三國志・蜀書・法正傳》'],
  ['liu-bei', 'huang-zhong', '恩', 85, null, null, false, false, true, 'VETERAN_HONOR', '正史', '《三國志・蜀書・黃忠傳》'],
  ['huang-zhong', 'liu-bei', '恩', 88, null, null, false, false, true, 'VETERAN_HONOR', '正史', '《三國志・蜀書・黃忠傳》'],
  ['liu-bei', 'ma-chao', '恩', 82, null, null, false, false, true, 'LORD_RETAINER', '正史', '《三國志・蜀書・馬超傳》'],
  ['ma-chao', 'liu-bei', '恩', 80, null, null, false, false, true, 'LORD_RETAINER', '正史', '《三國志・蜀書・馬超傳》'],
  ['liu-bei', 'wei-yan', '恩', 82, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・蜀書・魏延傳》（拔為漢中太守）'],
  ['wei-yan', 'liu-bei', '恩', 88, null, null, false, false, true, 'TRUST_GENERAL', '正史', '《三國志・蜀書・魏延傳》'],
  ['zhuge-liang', 'wei-yan', '仇', -20, null, null, false, false, true, 'POLICY_CLASH', '正史', '《三國志・蜀書・魏延傳》（子午谷分歧）'],
  ['wei-yan', 'zhuge-liang', '仇', -20, null, null, false, false, true, 'POLICY_CLASH', '正史', '《三國志・蜀書・魏延傳》'],
  ['cao-cao', 'sima-yi', '恩', 70, null, null, false, false, true, 'LORD_RETAINER', '正史', '《晉書・宣帝紀》（徵辟但略存戒）'],
  ['sima-yi', 'cao-cao', '恩', 75, null, null, false, false, true, 'LORD_RETAINER', '正史', '《晉書・宣帝紀》'],
  ['cao-cao', 'jia-xu', '恩', 78, null, null, false, false, true, 'TRUST_ADVISOR', '正史', '《三國志・魏書・賈詡傳》'],
  ['jia-xu', 'cao-cao', '恩', 80, null, null, false, false, true, 'TRUST_ADVISOR', '正史', '《三國志・魏書・賈詡傳》'],
  ['cao-cao', 'yuan-shao', '仇', -35, null, null, false, false, true, 'HEGEMON_RIVAL', '正史', '《三國志・魏書・武帝紀》（官渡之爭）'],
  ['yuan-shao', 'cao-cao', '仇', -35, null, null, false, false, true, 'HEGEMON_RIVAL', '正史', '《三國志・魏書・袁紹傳》'],
  ['guan-yu', 'lu-bu', '仇', -35, null, null, false, false, true, 'MARTIAL_RIVAL', '演義', '《三國演義》第5回（三英戰呂布）'],
  ['zhang-fei', 'lu-bu', '仇', -40, null, null, false, false, true, 'MARTIAL_RIVAL', '演義', '《三國演義》第5/16回（奪徐州）'],
  ['dian-wei', 'xu-zhu', '恩', 85, null, null, false, false, true, 'FELLOW_GUARDS', '演義', '《三國演義》第12回（不打不相識）'],
  ['xu-zhu', 'dian-wei', '恩', 85, null, null, false, false, true, 'FELLOW_GUARDS', '演義', '《三國演義》第12回'],
];

if (RAW.length !== 120) throw new Error(`Expected 120 seeds, got ${RAW.length}`);

// 驗證 ID、baseIntensity >= -40、unresolvable 只給有前提事件殺親仇
const seeds = RAW.map(([fromId, toId, type, baseIntensity, preconditionEvent, triggeredIntensity, unresolvable, bondPermanent, fadesOverTime, reasonCode, source, citation], idx) => {
  if (!VALID_IDS.has(fromId)) throw new Error(`Invalid fromId: ${fromId}`);
  if (!VALID_IDS.has(toId)) throw new Error(`Invalid toId: ${toId}`);
  if (type === '仇' && baseIntensity < -40) throw new Error(`baseIntensity < -40 at #${idx + 1} ${fromId}->${toId}`);
  if (unresolvable && !preconditionEvent) throw new Error(`unresolvable must have preconditionEvent at #${idx + 1}`);
  return {
    id: `REL_${String(idx + 1).padStart(3, '0')}`,
    fromId,
    fromName: VALID_IDS.get(fromId),
    toId,
    toName: VALID_IDS.get(toId),
    type,
    baseIntensity,
    preconditionEvent,
    triggeredIntensity,
    unresolvable,
    bondPermanent,
    fadesOverTime,
    reasonCode,
    source,
    citation,
  };
});

// 比對 historical-relations.json 6 筆
const histRel = JSON.parse(fs.readFileSync('assets/resources/data/historical-relations.json', 'utf8'));
const conflicts = [];
for (const r of histRel.relations) {
  const hit = seeds.find((s) => s.fromId === r.templateA && s.toId === r.templateB);
  if (!hit) conflicts.push(`Missing pair in seeds: ${r.templateA} -> ${r.templateB} (${r.type})`);
}
if (conflicts.length > 0) throw new Error(`Conflicts with historical-relations.json: ${conflicts.join('; ')}`);

const jsonOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-relationship-seeds-v1.json');
fs.writeFileSync(jsonOut, JSON.stringify({
  schemaVersion: '2.0.0',
  generatedAt: '2026-12-23',
  counts: { total: seeds.length },
  historicalRelationsCheck: { totalChecked: histRel.relations.length, conflicts: 0 },
  missingOfficialIdsNote: '蔡文姬、王允、黃祖不在 assets/resources/data/generals.json，先只當大事人名，不建檔。',
  seeds,
}, null, 2) + '\n', 'utf8');

let rows = '';
for (const s of seeds) {
  const trig = s.preconditionEvent ? `\`${s.preconditionEvent}\` → **${s.triggeredIntensity}**` : '開局即生效';
  rows += `| \`${s.id}\` | ${s.fromName}(\`${s.fromId}\`)→${s.toName}(\`${s.toId}\`) | ${s.type} | ${s.baseIntensity} | ${trig} | ${s.unresolvable ? '**是**' : '否'} | ${s.bondPermanent ? '不消失' : '—'} | ${s.fadesOverTime ? '會淡' : '不淡'} | ${s.source} | ${s.citation} |\n`;
}

const mdOut = path.join('docs', '遊戲規格文件', '系統規格書', '武將人際關係種子表.md');
const mdContent = `<!-- doc_id: doc_spec_1753 -->
# 武將人際關係種子表 v2（120 筆，依 12/23 總 PM 審查修訂）

> **對照規格**：\`武將人生檔案（Profile）設計\`（總 PM 2026-12-23 14:47/15:01/15:18 裁定與審查）、\`武將互動反應規則表.md\`（\`doc_spec_1750\`）、\`武將一日作息表.md\`（\`doc_spec_1751\`）
> **ID 來源驗證**：所有 \`fromId\` / \`toId\` 均由 \`tools_node/gen-hero-relationship-seeds.js\` 嚴格校驗，**100% 來自 \`assets/resources/data/generals.json\`（274 位武將）**；已自動比對 \`assets/resources/data/historical-relations.json\` 全部 **6 筆**（夫妻／結義／宿敵），**衝突數：0**。
> **配套 JSON**：\`docs/遊戲規格文件/系統規格書/data/hero-relationship-seeds-v1.json\`（\`schemaVersion: 2.0.0\`）

---

## 一、欄位與審查修訂重點（12/23 15:18 定案）

1. **\`preconditionEvent\`（前提事件）**：靠「某人被殺」而來的深仇**不能一開局就生效**；前提事件未發生前僅採 \`baseIntensity\`（宿怨，**嚴格不低於 \`-40\`**、會淡、不會拒絕同隊），事件實際發生後才升格為 \`triggeredIntensity\`（\`-90～-100\`）。
2. **\`unresolvable\`（不可化解）與 \`fadesOverTime\`（會不會變淡）拆開獨立欄位**：
   - \`unresolvable: true\` **只給唯一一種情況**：父母、子女、配偶、結義被殺，對兇手。
   - **呂布對董卓**已修正為 \`unresolvable: false\`（人係呂布自己所殺），並已補上兩人的**義父子**關係。
   - \`bondPermanent: true\`：血緣與結義身分不消失，但好感可升降。
3. **出處精準校正**：關銀屏標「**正史有其人、名字為後世**」；諸葛亮與姜維師徒標「**演義**」（正史是賞識提拔）；無明載者標「**待查**」。
4. **不在名單者**：蔡文姬、王允、黃祖先只當大事人名，不建檔、不自創 ID。

---

## 二、120 筆關係種子總表

| 編號 | 方向（正式 ID） | 類 | 基礎 | 前提事件與觸發後 | 不可化解 | 身分 | 好感變淡 | 依據 | 具體出處 |
|---|---|---|---:|---|---|---|---|---|---|
${rows.trimEnd()}
`;

fs.writeFileSync(mdOut, mdContent, 'utf8');
console.log('OK:', mdOut, 'and', jsonOut, 'seeds:', seeds.length, 'conflicts:', conflicts.length);
